#!/usr/bin/env bash
set -euo pipefail

# update-changed-timestamps.sh
# Updates README/docs 'last updated' timestamps for files that are staged in git.
# Intended for use as a pre-commit hook or run manually before committing.

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$PROJECT_DIR"

DATE_OVERRIDE="${1:-}"
if [ -n "$DATE_OVERRIDE" ]; then
  TODAY="$DATE_OVERRIDE"
else
  TODAY=$(date +%Y-%m-%d)
fi

if ! command -v git >/dev/null 2>&1; then
  echo "git not available; aborting"
  exit 1
fi

# Get staged files (only in index)
STAGED_FILES=$(git diff --cached --name-only --no-renames)
if [ -z "$STAGED_FILES" ]; then
  echo "No staged files to check"
  exit 0
fi

# Filter target files: README*, docs/*, *.md, *.html
TARGETS=()
while IFS= read -r f; do
  case "$f" in
    README*|docs/*|*.md|*.html)
      # Ensure file exists (may be deleted/renamed)
      if [ -f "$f" ]; then
        TARGETS+=("$f")
      fi
      ;;
  esac
done <<<"$STAGED_FILES"

if [ ${#TARGETS[@]} -eq 0 ]; then
  echo "No staged README/docs/MD/HTML files to update"
  exit 0
fi

echo "Updating timestamps in staged files: ${TARGETS[*]} to $TODAY"

for f in "${TARGETS[@]}"; do
  # Replace placeholder token {{LAST_UPDATED}}
  if grep -q "{{LAST_UPDATED}}" "$f" 2>/dev/null; then
    sed -i.bak -E "s/\{\{LAST_UPDATED\}\}/$TODAY/g" "$f" || true
    rm -f "$f.bak" || true
    echo "Patched placeholder in $f"
  fi

  # Replace common patterns like 'Last updated: ...' or 'Updated:'
  if grep -qiE "Last updated:|Updated on|Updated:" "$f" 2>/dev/null; then
    sed -i.bak -E "s/(Last updated:)[[:space:]]*.*$/\1 $TODAY/I" "$f" || true
    sed -i.bak -E "s/(Updated on)[[:space:]]*.*$/\1 $TODAY/I" "$f" || true
    sed -i.bak -E "s/(Updated:)[[:space:]]*.*$/\1 $TODAY/I" "$f" || true
    rm -f "$f.bak" || true
    echo "Updated common date lines in $f"
  fi

  # Replace HTML meta tag: <meta name="last-updated" content="...">
  if grep -qi "meta name=\"last-updated\"" "$f" 2>/dev/null; then
    sed -i.bak -E "s/(<meta[^>]*name=\"last-updated\"[^>]*content=\")[^"]*(\"[^>]*>)/\1$TODAY\2/I" "$f" || true
    rm -f "$f.bak" || true
    echo "Updated HTML meta in $f"
  fi

  # If changes were made, re-stage the file
  if ! git diff --quiet -- "$f"; then
    git add -- "$f"
    echo "Staged updated $f"
  else
    echo "No changes in $f"
  fi
done

exit 0
