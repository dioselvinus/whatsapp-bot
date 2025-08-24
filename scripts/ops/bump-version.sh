#!/usr/bin/env bash
set -euo pipefail

# bump-version.sh
# Usage: ./scripts/ops/bump-version.sh <new-version|major|minor|patch> [--no-git] [--dry-run|-n] [--source <file>] [--no-auto-sync] [--no-dates] [--add-missing]
# Updates: package.json, Dockerfile LABEL version entries, .env.example VERSION line

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$PROJECT_DIR"

# Ensure we're at the repository root where package.json lives; fail fast with a helpful message
if [ ! -f "$PROJECT_DIR/package.json" ]; then
  echo "Error: package.json not found in project root ($PROJECT_DIR). Are you running the script from the repository?"
  echo "Current working directory: $(pwd)"
  exit 1
fi

usage() {
  echo "Usage: $0 <new-version|major|minor|patch> [--no-git] [--dry-run|-n] [--source <file>] [--no-auto-sync] [--no-dates] [--add-missing]"
  exit 1
}

if [ $# -lt 1 ]; then
  usage
fi

ARG="$1"
NO_GIT=false
SOURCE_FILE=""
AUTO_SYNC=true
if [ "${2:-}" = "--no-git" ]; then
  NO_GIT=true
fi

# Dry-run support: pass --dry-run or -n anywhere to preview changes without applying them
DRY_RUN=false
for _arg in "$@"; do
  case "$_arg" in
    --dry-run|-n)
      DRY_RUN=true
      ;;
    --source)
      # next arg is source file; handled below
      ;;
    --no-auto-sync)
      AUTO_SYNC=false
      ;;
  esac
done

# Capture --source <file> if provided
# Use bash indirect expansion to safely read positional parameters
# This avoids word-splitting issues and works correctly under bash
if [ -n "${BASH_VERSION:-}" ]; then
 for ((i=1; i<=${#@}; i++)); do
   p="${!i}"
   if [ "$p" = "--source" ]; then
     j=$((i+1))
     SOURCE_FILE="${!j}"
     break
   fi
 done
else
 # Fallback for POSIX shells (word-splitting version)
 idx=1
 for p in "$@"; do
   if [ "$p" = "--source" ]; then
     # next positional parameter is the source file (if present)
     shift $idx || true
     SOURCE_FILE="$1" || true
     break
   fi
   idx=$((idx+1))
 done
fi

export DRY_RUN

# Helper to run a command or echo it when in dry-run mode
run_or_echo() {
  # If DRY_RUN is true, just print the command
  if [ "${DRY_RUN:-false}" = "true" ]; then
    echo "DRY-RUN: $*"
    return 0
  fi

  # Print the command for visibility
  echo "+ $*"

  # If a single string arg is passed, run via sh -c to preserve quoting
  if [ "$#" -eq 1 ]; then
    sh -c "$1"
  else
    # Otherwise execute the command directly
    "$@"
  fi
}

# Get current version from package.json (initial source of truth)
PACKAGE_JSON_VERSION=$(node -e "console.log(require('./package.json').version)")
if [ -z "$PACKAGE_JSON_VERSION" ]; then
  echo "Failed to determine current version from package.json"
  exit 1
fi

# Auto-sync: detect most common semver across repository or read from --source file
if [ "$AUTO_SYNC" = "true" ]; then
  echo "Auto-sync enabled: scanning repository for version tokens..."

  # If a source file is provided, prefer that
  if [ -n "$SOURCE_FILE" ] && [ -f "$SOURCE_FILE" ]; then
    echo "Reading current version from source file: $SOURCE_FILE"
    # extract first semver-like token from the file
    DETECTED_VERSION=$(grep -Eo "[0-9]+\.[0-9]+\.[0-9]+" "$SOURCE_FILE" | head -n1 || true)
  else
    # Search candidate files for semver occurrences (skip heavy dirs)
    DETECTED_VERSION=$(grep -Rho --exclude-dir="node_modules" --exclude-dir=".git" --exclude-dir="dist" --exclude-dir="backups" -E "[0-9]+\.[0-9]+\.[0-9]+" . 2>/dev/null | sort | uniq -c | sort -rn | awk 'NR==1{print $2}' || true)
  fi

  if [ -n "${DETECTED_VERSION:-}" ]; then
    echo "Detected most common version in repo: $DETECTED_VERSION"
    # Use detected version as current if it differs from package.json
    if [ "$DETECTED_VERSION" != "$PACKAGE_JSON_VERSION" ]; then
      echo "Repository version ($DETECTED_VERSION) differs from package.json ($PACKAGE_JSON_VERSION)."
      echo "Using detected repository version as CURRENT_VERSION for bump operations."
      CURRENT_VERSION="$DETECTED_VERSION"
    else
      CURRENT_VERSION="$PACKAGE_JSON_VERSION"
    fi
  else
    echo "No repository-wide version detected; falling back to package.json version: $PACKAGE_JSON_VERSION"
    CURRENT_VERSION="$PACKAGE_JSON_VERSION"
  fi
else
  CURRENT_VERSION="$PACKAGE_JSON_VERSION"
fi

# Validate we have a semver
is_semver() {
  printf "%s" "$1" | grep -Eq "^[0-9]+\.[0-9]+\.[0-9]+([+-].*)?$"
}

if ! is_semver "$CURRENT_VERSION"; then
  echo "Determined current version is not a valid semver: $CURRENT_VERSION"
  exit 1
fi

if [ "$ARG" = "major" ] || [ "$ARG" = "minor" ] || [ "$ARG" = "patch" ]; then
  NEW_VERSION=$(node -e "
const v = process.argv[1].split('.').map(n=>parseInt(n));
const idx = {'major':0,'minor':1,'patch':2}[process.argv[2]];
if(isNaN(v[0])||isNaN(v[1])||isNaN(v[2])){console.error('invalid current'); process.exit(1)}
v[idx]++;
for(let i=idx+1;i<3;i++) v[i]=0;
console.log(v.join('.'));
" "$CURRENT_VERSION" "$ARG")
else
  NEW_VERSION="$ARG"
fi

if ! is_semver "$NEW_VERSION"; then
  echo "Invalid semantic version: $NEW_VERSION"
  exit 1
fi

echo "Bumping version: $CURRENT_VERSION -> $NEW_VERSION"

# Update package.json using Node to preserve formatting
run_or_echo node -e "const fs=require('fs');const p='./package.json';const obj=JSON.parse(fs.readFileSync(p,'utf8'));obj.version=process.argv[1];fs.writeFileSync(p, JSON.stringify(obj,null,2)+String.fromCharCode(10));" "$NEW_VERSION"

echo "Updated package.json"

# Allow override of lockfile update behavior via flags or env
# Default: UPDATE_LOCKFILE=auto (true) unless --no-lockfile is passed
UPDATE_LOCKFILE="${UPDATE_LOCKFILE:-auto}"
FORCE_NODE_MODULES="${FORCE_NODE_MODULES:-false}"
for a in "$@"; do
  case "$a" in
    --no-lockfile)
      UPDATE_LOCKFILE=false
      ;;
    --update-lockfile)
      UPDATE_LOCKFILE=true
      ;;
    --force-node-modules)
      FORCE_NODE_MODULES=true
      ;;
    --no-force-node-modules)
      FORCE_NODE_MODULES=false
      ;;
  esac
done

# Determine target (development|production). Allow override via DEPLOY_TARGET or TARGET env.
TARGET="${DEPLOY_TARGET:-${TARGET:-development}}"
BUMP_IN_COMPOSE="${BUMP_IN_COMPOSE:-false}"
COMPOSE_SERVICE="${COMPOSE_SERVICE:-whatsapp-service}"

# Determine compose command
COMPOSE_CMD=""
if command -v docker-compose >/dev/null 2>&1; then
  COMPOSE_CMD="docker-compose"
elif command -v docker >/dev/null 2>&1 && docker compose version >/dev/null 2>&1; then
  COMPOSE_CMD="docker compose"
fi

# Build compose args (respect COMPOSE_FILE env or detect common compose files) and project name
COMPOSE_ARGS=""
if [ -n "${COMPOSE_FILE:-}" ]; then
  OLDIFS="$IFS"
  IFS=':'
  for f in ${COMPOSE_FILE}; do
    if [ -f "$f" ]; then
      COMPOSE_ARGS="$COMPOSE_ARGS -f $f"
    fi
  done
  IFS="$OLDIFS"
else
  for f in docker-compose.yml docker-compose.yaml docker-compose.override.yml docker-compose.override.yaml docker-compose.production.yml docker-compose.production.yaml docker-compose.dev.yml; do
    if [ -f "$f" ]; then
      COMPOSE_ARGS="$COMPOSE_ARGS -f $f"
    fi
  done
fi
if [ -n "${COMPOSE_PROJECT_NAME:-}" ]; then
  COMPOSE_ARGS="$COMPOSE_ARGS -p ${COMPOSE_PROJECT_NAME}"
fi

# Detect if service container is already running - prefer exec in that case
SERVICE_RUNNING=false
if [ -n "$COMPOSE_CMD" ]; then
  # Try to query the service; silence errors
  container_id=$(eval "$COMPOSE_CMD $COMPOSE_ARGS ps -q ${COMPOSE_SERVICE} 2>/dev/null" || true)
  if [ -n "$container_id" ]; then
    SERVICE_RUNNING=true
  fi
fi

echo "Compose command: ${COMPOSE_CMD} ${COMPOSE_ARGS} (service=${COMPOSE_SERVICE})"
echo "Service running: ${SERVICE_RUNNING}"

# Utility: check for node_modules presence either locally or inside compose service
NODE_MODULES_PRESENT="unknown"
check_node_modules_local() {
  if [ -d "${PROJECT_DIR}/node_modules" ]; then
    NODE_MODULES_PRESENT=true
  else
    NODE_MODULES_PRESENT=false
  fi
}
check_node_modules_in_compose() {
  # Try to run a shell test in the service to detect node_modules
  if [ -n "$COMPOSE_CMD" ]; then
    if ${COMPOSE_CMD} run --rm ${COMPOSE_SERVICE} sh -lc '[ -d node_modules ] && echo present || echo missing' >/tmp/.bump_node_modules_check 2>/dev/null; then
      out=$(cat /tmp/.bump_node_modules_check 2>/dev/null || true)
      if [ "$out" = "present" ]; then
        NODE_MODULES_PRESENT=true
      else
        NODE_MODULES_PRESENT=false
      fi
      rm -f /tmp/.bump_node_modules_check || true
    else
      NODE_MODULES_PRESENT=unknown
    fi
  else
    NODE_MODULES_PRESENT=unknown
  fi
}

if [ "${BUMP_IN_COMPOSE}" = "true" ] && [ -n "$COMPOSE_CMD" ]; then
  echo "BUMP_IN_COMPOSE=true; checking node_modules inside compose service ${COMPOSE_SERVICE}"
  check_node_modules_in_compose
else
  echo "Checking local node_modules presence"
  check_node_modules_local
fi

echo "node_modules present: ${NODE_MODULES_PRESENT}"

# When warning about node_modules absence, allow forcing behavior
if [ "$NODE_MODULES_PRESENT" = false ]; then
  if [ "$FORCE_NODE_MODULES" = "true" ]; then
    echo "--force-node-modules set: proceeding despite missing node_modules"
    # Treat as present to avoid extra warnings and allow npm actions
    NODE_MODULES_PRESENT=true
  else
    echo "Warning: node_modules not present in target context. 'npm install --package-lock-only' will update lockfile but may not reflect installed modules."
  fi
fi

# Ensure package-lock.json stays in sync with package.json (if present)
LOCK_FILE="$PROJECT_DIR/package-lock.json"
if [ -f "$LOCK_FILE" ]; then
  LOCK_VERSION="$(node -e "try{console.log(require('./package-lock.json').version||'')}catch(e){process.exit(0)}")"
  if [ "${LOCK_VERSION:-}" != "${NEW_VERSION}" ]; then
    echo "package-lock.json version (${LOCK_VERSION:-unset}) differs from ${NEW_VERSION};"

    if [ "${UPDATE_LOCKFILE}" = "false" ]; then
      echo "--no-lockfile provided or UPDATE_LOCKFILE=false; skipping npm lockfile regeneration. Performing minimal version patch if possible."
      # Best-effort: patch version field to keep semver consistent
      run_or_echo node -e "const fs=require('fs');const p='./package-lock.json';let o=JSON.parse(fs.readFileSync(p));o.version=process.argv[1];fs.writeFileSync(p, JSON.stringify(o,null,2)+String.fromCharCode(10));" "$NEW_VERSION"
      if command -v git >/dev/null 2>&1 && [ -d .git ]; then
        run_or_echo git add package-lock.json || true
      fi
    else
      echo "Updating lockfile according to target=${TARGET}"

      # Helper to run npm commands either inside the compose service or locally
      run_npm_in_context() {
        local npm_cmd="$1"
        if [ "${BUMP_IN_COMPOSE}" = "true" ] && [ -n "$COMPOSE_CMD" ]; then
          if [ "${SERVICE_RUNNING}" = "true" ] && [ "${FORCE_RUN}" != "true" ]; then
            # Before exec, confirm with the user to avoid accidental live-container changes
            if ! confirm_exec; then
              echo "Skipping exec into running container. To force run inside even when running, use --force-run. To skip prompts, pass --yes."
              return 2
            fi
            # Prefer exec when the service is running (and not forced to use run)
            echo "Running in compose service (exec): $COMPOSE_CMD $COMPOSE_ARGS exec ${COMPOSE_SERVICE} sh -lc '$npm_cmd'"
            run_or_echo $COMPOSE_CMD $COMPOSE_ARGS exec ${COMPOSE_SERVICE} sh -lc "$npm_cmd"
          else
            # Use run when service is not running or when FORCE_RUN=true
            echo "Running in compose service (run): $COMPOSE_CMD $COMPOSE_ARGS run --rm ${COMPOSE_SERVICE} sh -lc '$npm_cmd'"
            run_or_echo $COMPOSE_CMD $COMPOSE_ARGS run --rm ${COMPOSE_SERVICE} sh -lc "$npm_cmd"
          fi
        else
          if command -v npm >/dev/null 2>&1; then
            echo "Running locally: npm $npm_cmd"
            run_or_echo sh -c "npm $npm_cmd"
          else
            echo "npm not available locally and compose not usable; cannot run npm"
            return 1
          fi
        fi
      }

      if [ "${TARGET}" = "production" ]; then
        echo "Production target: will run 'npm ci' in context. node_modules present=${NODE_MODULES_PRESENT}"
        if run_npm_in_context "ci"; then
          echo "npm ci completed"
          if command -v git >/dev/null 2>&1 && [ -d .git ]; then
            # ensure package-lock.json is added in case it was touched
            run_or_echo git add package-lock.json || true
          fi
        else
          echo "npm ci failed; please ensure the container image has npm and node installed or run locally"
        fi
      else
        echo "Development target: will run 'npm install --package-lock-only' in context. node_modules present=${NODE_MODULES_PRESENT}"
        if [ "$NODE_MODULES_PRESENT" = false ]; then
          echo "Warning: node_modules not present in target context. 'npm install --package-lock-only' will update lockfile but may not reflect installed modules."
        fi
        if run_npm_in_context "install --package-lock-only"; then
          echo "Updated package-lock.json via npm in context"
          if command -v git >/dev/null 2>&1 && [ -d .git ]; then
            run_or_echo git add package-lock.json || true
          fi
        else
          echo "Failed to update package-lock.json via npm in context; attempting best-effort patch"
          run_or_echo node -e "const fs=require('fs');const p='./package-lock.json';let o=JSON.parse(fs.readFileSync(p));o.version=process.argv[1];fs.writeFileSync(p, JSON.stringify(o,null,2)+String.fromCharCode(10));" "$NEW_VERSION"
          echo "Patched package-lock.json version field"
          if command -v git >/dev/null 2>&1 && [ -d .git ]; then
            run_or_echo git add package-lock.json || true
          fi
        fi
      fi
    fi
  else
    echo "package-lock.json already up-to-date"
  fi
fi

# Update Dockerfile labels (version and org.opencontainers.image.version)
DOCKERFILE="$PROJECT_DIR/Dockerfile"
if [ -f "$DOCKERFILE" ]; then
  # Replace version="..." occurrences on LABEL lines
  run_or_echo sed -i.bak -E "s/(version=\")([^\"]+)(\")/\1${NEW_VERSION}\3/g" "$DOCKERFILE" || true
  run_or_echo sed -i.bak -E "s/(org.opencontainers.image.version=\")([^\"]+)(\")/\1${NEW_VERSION}\3/g" "$DOCKERFILE" || true
  run_or_echo rm -f "$DOCKERFILE.bak" || true
  echo "Updated Dockerfile labels"
fi

# Update .env.example VERSION line if present
ENV_EXAMPLE="$PROJECT_DIR/.env.example"
if [ -f "$ENV_EXAMPLE" ]; then
  if grep -q "^VERSION=" "$ENV_EXAMPLE"; then
    run_or_echo sed -i.bak -E "s/^VERSION=.*/VERSION=${NEW_VERSION}/" "$ENV_EXAMPLE" || true
    run_or_echo rm -f "$ENV_EXAMPLE.bak" || true
    echo "Updated .env.example VERSION"
  fi
fi

# Optionally update last-updated timestamps in docs/ and README.md
UPDATE_DATES=true
if [ "${3:-}" = "--no-dates" ] || [ "${2:-}" = "--no-dates" ]; then
  UPDATE_DATES=false
fi

update_timestamps() {
  if [ "$UPDATE_DATES" != "true" ]; then
    echo "Skipping timestamp updates (--no-dates)"
    return 0
  fi

  TODAY=$(date +%Y-%m-%d)
  echo "Updating timestamps in documentation to $TODAY"

  # Determine whether to add missing date entries
  ADD_MISSING="${ADD_MISSING:-false}"
  if [ "${3:-}" = "--add-missing" ] || [ "${2:-}" = "--add-missing" ]; then
    ADD_MISSING=true
  fi

  # Determine target files. If in a git repo prefer staged files, else modified files.
  TARGET_FILES=()
  if command -v git >/dev/null 2>&1 && [ -d .git ]; then
    # Prefer staged files (files in the index)
    STAGED=$(git diff --cached --name-only --no-renames || true)
    if [ -n "$STAGED" ]; then
      FILE_LIST="$STAGED"
    else
      # Fall back to modified (unstaged) files
      FILE_LIST=$(git ls-files -m || true)
    fi

    # If ADD_MISSING is true and no staged/modified files, search all tracked docs
    if [ "$ADD_MISSING" = "true" ] && [ -z "$FILE_LIST" ]; then
      FILE_LIST=$(git ls-files | grep -E "(README|\.md$|\.rst$|\.adoc$|docs/|\.html$|\.yml$|\.yaml$|\.toml$|\.json$)" || true)
    fi

    # Filter file list for documentation-like files
    while IFS= read -r f; do
      case "$f" in
        README*|*.md|*.rst|*.adoc|docs/*|*.html|*.yml|*.yaml|*.toml|*.json)
          if [ -f "$f" ]; then TARGET_FILES+=("$f"); fi
          ;;
      esac
    done <<<"$FILE_LIST"
  else
    # Not a git repo: search the tree (limited depth)
    TMP_DOCS_FILE="/tmp/.bump_docs_$$"
    eval "find . -maxdepth 3 -type f \( -iname \"README*\" -o -iname \"*.md\" -o -iname \"*.rst\" -o -iname \"*.adoc\" -o -iname \"*.html\" -o -iname \"*.yml\" -o -iname \"*.yaml\" -o -iname \"*.toml\" -o -iname \"*.json\" \) -path \"./node_modules\" -prune -false -o -print" 2>/dev/null > "$TMP_DOCS_FILE" || true
    TARGET_FILES=()
    while IFS= read -r _f; do
      TARGET_FILES+=("$_f")
    done < "$TMP_DOCS_FILE"
    rm -f "$TMP_DOCS_FILE" || true
  fi

  if [ ${#TARGET_FILES[@]} -eq 0 ]; then
    echo "No documentation files to update"
    return 0
  fi

  for f in "${TARGET_FILES[@]}"; do
    # Skip binary files (use simple extension check if file command not available)
    if command -v file >/dev/null 2>&1; then
      if file --brief --mime-type "$f" | grep -qv "text/"; then
        continue
      fi
    else
      # Fallback: skip files with common binary extensions
      case "${f##*.}" in
        jpg|jpeg|png|gif|bmp|ico|pdf|zip|tar|gz|bz2|xz|exe|dll|so|a|o|bin|img)
          continue
          ;;
      esac
    fi

    changed=false

    # 1) Replace a placeholder token: {{LAST_UPDATED}}
    if grep -q "{{LAST_UPDATED}}" "$f" 2>/dev/null; then
      sed -i.bak -E "s/\{\{LAST_UPDATED\}\}/$TODAY/g" "$f" || true
      run_or_echo rm -f "$f.bak" || true
      echo "Patched placeholder in $f"
      changed=true
    fi

    # 2) Replace HTML comment token: <!-- LAST_UPDATED: YYYY-MM-DD -->
    if grep -qi "LAST_UPDATED" "$f" 2>/dev/null; then
      sed -i.bak -E "s/(<!--\s*LAST_UPDATED:\s*)[0-9]{4}-[0-9]{2}-[0-9]{2}(\s*-->)/\1$TODAY\2/I" "$f" || true
      run_or_echo rm -f "$f.bak" || true
      echo "Patched HTML comment token in $f"
      changed=true
    fi

    # 3) Replace common inline lines like 'Last updated: ...' or 'Updated: ...'
    if grep -qiE "Last updated:|Updated on|Updated:|Last modified:|Last modified on" "$f" 2>/dev/null; then
      sed -i.bak -E "s/(Last updated:)[[:space:]]*.*$/\1 $TODAY/I" "$f" || true
      sed -i.bak -E "s/(Updated on)[[:space:]]*.*$/\1 $TODAY/I" "$f" || true
      sed -i.bak -E "s/(Updated:)[[:space:]]*.*$/\1 $TODAY/I" "$f" || true
      sed -i.bak -E "s/(Last modified:)[[:space:]]*.*$/\1 $TODAY/I" "$f" || true
      sed -i.bak -E "s/(Last modified on)[[:space:]]*.*$/\1 $TODAY/I" "$f" || true
      run_or_echo rm -f "$f.bak" || true
      echo "Updated common date lines in $f"
      changed=true
    fi

    # 4) YAML front matter (--- ... ---) update for keys: last_updated, updated, date
    if awk 'NR==1{print $0}' "$f" 2>/dev/null | grep -q "^---"; then
      if grep -qiE "(^|\n)last_updated:\s*|(^|\n)updated:\s*|(^|\n)updated_at:\s*|(^|\n)date:\s*" "$f" 2>/dev/null; then
        sed -i.bak -E "/^---$/,/^---$/ { s/(last_updated:\s*).*/\1$TODAY/I; s/(updated:\s*).*/\1$TODAY/I; s/(updated_at:\s*).*/\1$TODAY/I; s/(date:\s*).*/\1$TODAY/I }" "$f" || true
        run_or_echo rm -f "$f.bak" || true
        echo "Updated YAML front matter dates in $f"
        changed=true
      fi
    fi

    # 5) TOML or inline key replacements (last_updated = "..." or date = "...")
    if grep -qiE "last_updated\s*=|\bdate\s*=" "$f" 2>/dev/null; then
      sed -i.bak -E "s/(last_updated\s*=\s*\")[^\"]*(\"\s*)/\1$TODAY\2/I" "$f" || true
      sed -i.bak -E "s/(date\s*=\s*\")[^\"]*(\"\s*)/\1$TODAY\2/I" "$f" || true
      run_or_echo rm -f "$f.bak" || true
      echo "Updated TOML/inline date keys in $f"
      changed=true
    fi

    # 6) JSON key replacements: "last_updated": "..." or "updated": "..."
    if grep -qiE '"last_updated"\s*:|"updated"\s*:' "$f" 2>/dev/null; then
      sed -i.bak -E "s/(\"last_updated\"\s*:\s*\")[^\"]*(\")/ \1$TODAY\2/I" "$f" || true
      sed -i.bak -E "s/(\"updated\"\s*:\s*\")[^\"]*(\")/ \1$TODAY\2/I" "$f" || true
      run_or_echo rm -f "$f.bak" || true
      echo "Updated JSON date keys in $f"
      changed=true
    fi

    # 7) AsciiDoc revdate: :revdate: 2020-01-01
    if grep -qi ":revdate:" "$f" 2>/dev/null; then
      sed -i.bak -E "s/(:revdate:\s*)[0-9]{4}-[0-9]{2}-[0-9]{2}/\1$TODAY/I" "$f" || true
      run_or_echo rm -f "$f.bak" || true
      echo "Updated AsciiDoc revdate in $f"
      changed=true
    fi

    # 8) HTML meta tag: <meta name="last-updated" content="...">
    if grep -qi "meta name=\"last-updated\"" "$f" 2>/dev/null; then
      sed -i.bak -E "s/(<meta[^>]*name=\"last-updated\"[^>]*content=\")[^\"]*(\"|[^>]*>)/\1$TODAY\2/I" "$f" || true
      run_or_echo rm -f "$f.bak" || true
      echo "Updated HTML meta in $f"
      changed=true
    fi

    # If ADD_MISSING enabled, insert date entries where missing for common file types
    if [ "$ADD_MISSING" = "true" ]; then
      # Determine date to insert: prefer file's git commit date if available
      DATE_SOURCE="${DATE_SOURCE:-author}"   # author or committer
      DATE_FORMAT="${DATE_FORMAT:-short}"    # short (YYYY-MM-DD) or iso (ISO 8601)

      # Determine if file already contains any recognizable date
      if ! grep -qiE "{{LAST_UPDATED}}|Last updated:|Updated on|Updated:|Last modified:|last_updated:|updated_at:|date:|:revdate:|meta name=\"last-updated\"|\"last_updated\"" "$f" 2>/dev/null; then
        # Resolve date from git if possible
        DATE_TO_INSERT="$TODAY"
        if command -v git >/dev/null 2>&1 && [ -d .git ]; then
          if git ls-files --error-unmatch -- "$f" >/dev/null 2>&1; then
            case "${DATE_FORMAT}" in
              iso)
                if [ "${DATE_SOURCE}" = "committer" ]; then
                  DATE_FROM_GIT=$(git log -1 --format='%cI' -- "$f" 2>/dev/null || true)
                else
                  DATE_FROM_GIT=$(git log -1 --format='%aI' -- "$f" 2>/dev/null || true)
                fi
                ;;
              short|*)
                if [ "${DATE_SOURCE}" = "committer" ]; then
                  DATE_FROM_GIT=$(git log -1 --format='%cd' --date=short -- "$f" 2>/dev/null || true)
                else
                  DATE_FROM_GIT=$(git log -1 --format='%ad' --date=short -- "$f" 2>/dev/null || true)
                fi
                ;;
            esac

            if [ -n "${DATE_FROM_GIT:-}" ]; then
              DATE_TO_INSERT="$DATE_FROM_GIT"
            fi
          fi
        fi

        ext="${f##*.}"
        case "$ext" in
          md|MD)
            # Insert after first top-level heading (# ) or at top
            if grep -qE "^#\s+" "$f" 2>/dev/null; then
              awk -v d="$DATE_TO_INSERT" 'BEGIN{p=0} /^#\s+/{print; if(p==0){print "\nLast updated: " d "\n"; p=1; next}} {print}' "$f" > "$f.tmp" && mv "$f.tmp" "$f"
            else
              # Prepend at top
              sed -i.bak -E "1iLast updated: $DATE_TO_INSERT\n" "$f" || true
            fi
            echo "Inserted Last updated in $f"
            changed=true
            ;;
          adoc)
            # Prepend revdate if missing
            sed -i.bak -E "1i:revdate: $DATE_TO_INSERT\n" "$f" || true
            echo "Inserted revdate in $f"
            changed=true
            ;;
          html)
            # Insert meta tag into <head> if present, else prepend
            if grep -qi "<head" "$f" 2>/dev/null; then
              sed -i.bak -E "0,/<head[^>]*>/s//&\n<meta name=\"last-updated\" content=\"$DATE_TO_INSERT\">/I" "$f" || true
            else
              sed -i.bak -E "1i<meta name=\"last-updated\" content=\"$DATE_TO_INSERT\">\n" "$f" || true
            fi
            echo "Inserted HTML meta in $f"
            changed=true
            ;;
          yml|yaml|toml)
            # Add simple YAML front matter if missing (for markdown-like files) or insert key
            if awk 'NR==1{print $0}' "$f" 2>/dev/null | grep -q "^---"; then
              # Add key inside front matter if missing
              if ! grep -qi "last_updated:\s*" "$f" 2>/dev/null; then
                sed -i.bak -E "/^---$/,/^---$/ { /last_updated:/! s/^---$/&\nlast_updated: $DATE_TO_INSERT/; }" "$f" || true
              fi
            else
              # Prepend a small front matter
              sed -i.bak -E "1i---\nlast_updated: $DATE_TO_INSERT\n---\n" "$f" || true
            fi
            echo "Inserted YAML/TOML date in $f"
            changed=true
            ;;
          json)
            # Insert a top-level last_updated key only if the file is a JSON object
            if grep -q "^{" "$f" 2>/dev/null; then
              # naive insertion after opening brace
              sed -i.bak -E "0,/\{/s//{\n  \"last_updated\": \"$DATE_TO_INSERT\",/" "$f" || true
              echo "Inserted JSON last_updated in $f"
              changed=true
            fi
            ;;
        esac
      fi
    fi

    # If changes were made, stage file in git
    if [ "$changed" = true ] && command -v git >/dev/null 2>&1 && [ -d .git ]; then
      git add -- "$f" 2>/dev/null || true
      echo "Staged updated $f"
    fi
  done

  # Summary
  echo "Completed timestamp updates"
}

# Call update_timestamps before committing
update_timestamps

# Also synchronize the version string across common project files
synchronize_version_across_files() {
  echo "Searching and replacing occurrences of $CURRENT_VERSION -> $NEW_VERSION in common files..."

  # Build a find expression for files we want to consider
  # Exclude heavy directories
  EXCLUDE='-path ./node_modules -prune -o -path ./.git -prune -o -path ./dist -prune -o -path ./backups -prune -o'

  # File patterns to scan (portable: write find output to a temp file then read it)
  TMP_CANDIDATES_FILE="/tmp/.bump_candidates_$$"
  eval "find . $EXCLUDE -type f \( -name 'Dockerfile' -o -name 'docker-compose*.yml' -o -name 'package-lock.json' -o -iname '*.md' -o -iname '*.markdown' -o -iname '*.yml' -o -iname '*.yaml' -o -iname '*.json' -o -path './.github/*' -o -path './docs/*' -o -path './charts/*' -o -path './helm/*' -o -path './scripts/*' -o -name '.env*' \) -print" 2>/dev/null > "$TMP_CANDIDATES_FILE" || true
  CANDIDATES=()
  while IFS= read -r _f; do
    CANDIDATES+=("$_f")
  done < "$TMP_CANDIDATES_FILE"
  rm -f "$TMP_CANDIDATES_FILE" || true

  if [ ${#CANDIDATES[@]} -eq 0 ]; then
    echo "No candidate files found to update"
    return 0
  fi

  local replaced=0
  for f in "${CANDIDATES[@]}"; do
    # Skip binary files (use simple extension check if file command not available)
    if command -v file >/dev/null 2>&1; then
      if file --brief --mime-type "$f" | grep -qv "text/"; then
        continue
      fi
    else
      # Fallback: skip files with common binary extensions
      case "${f##*.}" in
        jpg|jpeg|png|gif|bmp|ico|pdf|zip|tar|gz|bz2|xz|exe|dll|so|a|o|bin|img)
          continue
          ;;
      esac
    fi

    # Only replace exact semver occurrences to avoid accidental changes inside dependency ranges
    # Use word boundaries and exact current version match
    if grep -q "\b${CURRENT_VERSION}\b" "$f" 2>/dev/null; then
      sed -i.bak -E "s/\b${CURRENT_VERSION}\b/${NEW_VERSION}/g" "$f" || true
      run_or_echo rm -f "$f.bak" || true
      echo "Replaced version in: $f"
      replaced=$((replaced+1))
      # Stage for git if available
      if command -v git >/dev/null 2>&1 && [ -d .git ]; then
        git add -- "$f" 2>/dev/null || true
      fi
    fi
  done

  echo "Version synchronized in $replaced files"
}

# Call synchronization step
synchronize_version_across_files

# Optionally create git commit & tag
if [ "$NO_GIT" = false ] && command -v git >/dev/null 2>&1 && [ -d .git ]; then
  run_or_echo git add package.json Dockerfile .env.example 2>/dev/null || true
  if [ "${DRY_RUN:-false}" = "true" ]; then
    echo "DRY-RUN: git commit -m 'chore(release): bump version to ${NEW_VERSION}'"
    echo "DRY-RUN: git tag -a v${NEW_VERSION} -m v${NEW_VERSION}"
  else
    git commit -m "chore(release): bump version to ${NEW_VERSION}" || true
    git tag -a "v${NEW_VERSION}" -m "v${NEW_VERSION}" || true
    echo "Created git commit and tag v${NEW_VERSION}"
  fi
else
  echo "Skipping git actions (either --no-git, no git binary, or not a git repo)"
fi

# If dry-run, print summary of actions
if [ "${DRY_RUN:-false}" = "true" ]; then
  echo
  echo "Dry-run summary: ${#CHANGES[@]} commands would have run"
  for c in "${CHANGES[@]}"; do
    echo "  - $c"
  done
fi

echo "Done." 
