#!/usr/bin/env bash
# Deployment script adjusted for current project (mongodb + whatsapp-service)

# More forgiving error handling for debugging
set -eo pipefail

# Show usage information
show_usage() {
  cat << EOF
Usage: $0 [TARGET] [OPTIONS]

TARGETS:
  dev|development    Deploy for development environment (default)
  staging           Deploy for staging environment  
  prod|production   Deploy for production environment
  update            Update existing services
  cleanup           Clean up Docker resources
  k6                Run k6 performance tests
  menu              Show interactive menu (default)

OPTIONS:
  --sudo            Use sudo for all Docker commands (useful for remote servers)
  --force           Skip confirmation prompts for destructive actions
  --yes, -y         Same as --force but with explicit confirmation logging
  --with-chrome     Force enable Chrome sidecar for development
  --no-chrome       Force disable Chrome sidecar

ENVIRONMENT VARIABLES:
  USE_SUDO=true               Use sudo for Docker commands
  CHROME_SIDECAR_ENABLED      Enable/disable Chrome sidecar (true/false)
  FORCE_CLEAN                 Skip destructive action confirmations
  SKIP_HOST_BUILD             Skip host-side npm build, use Dockerfile builds
  CREATE_DATA_DIRS            Create host data directories
  PRESERVE_AUTH               Preserve auth/session data during cleanup
  
EXAMPLES:
  $0 production --sudo        Deploy to production using sudo for Docker
  $0 dev --no-chrome          Deploy development without Chrome sidecar
  USE_SUDO=true $0 staging    Deploy staging with sudo via environment variable
  $0 cleanup --force --sudo   Force cleanup with sudo (destructive)

EOF
}

# Configuration
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# Project root is two levels up from scripts/ops
PROJECT_DIR="$(cd "$SCRIPT_DIR/../.." && pwd)"
ENV_FILE="${PROJECT_DIR}/.env"
DOCKER_COMPOSE_FILE="${PROJECT_DIR}/docker-compose.yml"

# Default to Dockerfile multi-stage builds on the host. Set SKIP_HOST_BUILD=false to allow host-side npm builds.
SKIP_HOST_BUILD="${SKIP_HOST_BUILD:-true}"

# Deployment configuration
MAX_RETRY_ATTEMPTS="${MAX_RETRY_ATTEMPTS:-3}"
HEALTH_CHECK_TIMEOUT="${HEALTH_CHECK_TIMEOUT:-300}"
DEPLOYMENT_LOG="${PROJECT_DIR}/logs/deployment.log"

# Global state tracking
DEPLOYMENT_STARTED=false
CONTAINERS_STARTED=false

# Chrome configuration - corrected logic
CHROME_SIDECAR_ENABLED="${CHROME_SIDECAR_ENABLED:-true}"

# Docker sudo configuration for remote deployments
# Set USE_SUDO=true to run Docker commands with sudo (useful for remote servers)
USE_SUDO="${USE_SUDO:-false}"
DOCKER_CMD=()

# Colors
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m'

# Logging
log() {
  local message="$*"
  echo -e "${BLUE}[$(date +'%Y-%m-%d %H:%M:%S')]${NC} $message"
  # Only log to file if deployment log directory exists and is writable
  if [ -n "${DEPLOYMENT_LOG:-}" ] && [ -d "$(dirname "$DEPLOYMENT_LOG")" ] && [ -w "$(dirname "$DEPLOYMENT_LOG")" ]; then
    echo "[$(date +'%Y-%m-%d %H:%M:%S')] $message" >> "$DEPLOYMENT_LOG" 2>/dev/null || true
  fi
}

success() {
  local message="$*"
  echo -e "${GREEN}✓${NC} $message"
  # Only log to file if deployment log directory exists and is writable
  if [ -n "${DEPLOYMENT_LOG:-}" ] && [ -d "$(dirname "$DEPLOYMENT_LOG")" ] && [ -w "$(dirname "$DEPLOYMENT_LOG")" ]; then
    echo "[$(date +'%Y-%m-%d %H:%M:%S')] SUCCESS: $message" >> "$DEPLOYMENT_LOG" 2>/dev/null || true
  fi
}

warning() {
  local message="$*"
  echo -e "${YELLOW}⚠${NC} $message"
  # Only log to file if deployment log directory exists and is writable
  if [ -n "${DEPLOYMENT_LOG:-}" ] && [ -d "$(dirname "$DEPLOYMENT_LOG")" ] && [ -w "$(dirname "$DEPLOYMENT_LOG")" ]; then
    echo "[$(date +'%Y-%m-%d %H:%M:%S')] WARNING: $message" >> "$DEPLOYMENT_LOG" 2>/dev/null || true
  fi
}

error() {
  local message="$*"
  echo -e "${RED}✗${NC} $message" >&2
  # Only log to file if deployment log directory exists and is writable
  if [ -n "${DEPLOYMENT_LOG:-}" ] && [ -d "$(dirname "$DEPLOYMENT_LOG")" ] && [ -w "$(dirname "$DEPLOYMENT_LOG")" ]; then
    echo "[$(date +'%Y-%m-%d %H:%M:%S')] ERROR: $message" >> "$DEPLOYMENT_LOG" 2>/dev/null || true
  fi
}

# Confirmation helper for destructive actions
confirm_destructive_action() {
  # $1 = human friendly description of what will be done
  local msg="$1"

  # If explicit force flag is set in environment or via --force/--yes, allow
  if [ "${FORCE_CLEAN:-false}" = "true" ]; then
    if [ "${YES_ALIAS:-false}" = "true" ]; then
      log "Auto-confirm detected (--yes) — proceeding with destructive action: ${msg}"
    else
      log "Force flag detected (--force) — proceeding with destructive action: ${msg}"
    fi
    return 0
  fi

  # Only require confirmation for non-development targets
  if [ "${DEPLOY_TARGET:-development}" = "dev" ] || [ "${DEPLOY_TARGET:-development}" = "development" ]; then
    # development is permissive
    return 0
  fi

  # Prompt customization and timeout via environment variables
  local prompt
  prompt=${DESTRUCTIVE_CONFIRM_PROMPT:-"Type 'yes' to confirm and continue (any other input will abort): "}
  local timeout
  timeout=${DESTRUCTIVE_CONFIRM_TIMEOUT:-30}

  # If running interactively, prompt for an exact 'yes' confirmation with timeout
  if [ -t 1 ]; then
    warning "Destructive action requested in '${DEPLOY_TARGET}' environment: ${msg}"
    echo
    # Use read with timeout; on timeout, read exits non-zero
    if ! read -r -t "$timeout" -p "$prompt" CONFIRMATION; then
      warning "Confirmation timed out after ${timeout}s — aborting destructive action"
      echo
      return 1
    fi
    echo
    if [ "${CONFIRMATION}" = "yes" ]; then
      log "User confirmed destructive action"
      return 0
    else
      warning "User did not confirm — aborting destructive action"
      return 1
    fi
  else
    # Non-interactive shells must provide --force or --yes explicitly
    error "Non-interactive shell: destructive action in '${DEPLOY_TARGET}' requires --force or --yes. Aborting."
    return 1
  fi
}

# Signal handlers (commented out for debugging)
handle_interrupt() {
  warning "Deployment interrupted by user"
  cleanup_on_exit
  exit 130
}

cleanup_on_exit() {
  if [ "$DEPLOYMENT_STARTED" = true ] && [ "$CONTAINERS_STARTED" = true ]; then
    warning "Cleaning up partially deployed services..."
    if command -v docker >/dev/null 2>&1 && [ ${#COMPOSE_CMD[@]} -gt 0 ]; then
      "${COMPOSE_CMD[@]}" down --remove-orphans 2>/dev/null || true
    fi
  fi
}

# Set up trap handlers after functions are defined (commented out for debugging)
# trap cleanup_on_exit EXIT
# trap handle_interrupt INT TERM

# Retry mechanism
retry_command() {
  local max_attempts="$1"
  local delay="$2"
  shift 2
  local command=("$@")
  local attempt=1

  while [ $attempt -le $max_attempts ]; do
    if "${command[@]}"; then
      return 0
    else
      if [ $attempt -lt $max_attempts ]; then
        warning "Command failed (attempt $attempt/$max_attempts), retrying in ${delay}s..."
        sleep "$delay"
      else
        error "Command failed after $max_attempts attempts"
        return 1
      fi
    fi
    ((attempt++))
  done
}

# Compose command as an array to support both `docker-compose` and `docker compose`
COMPOSE_CMD=()
COMPOSE_CMD_ARGS=()

# Whether to include chrome sidecar; can be overridden via env
CHROME_SIDECAR_ENABLED="${CHROME_SIDECAR_ENABLED:-true}"

detect_compose() {
  # First set up the base Docker command with or without sudo
  if [ "${USE_SUDO}" = "true" ]; then
    DOCKER_CMD=(sudo docker)
    log "Using sudo for Docker commands (USE_SUDO=true)"
  else
    DOCKER_CMD=(docker)
  fi

  # Check for docker-compose (standalone) first
  if command -v docker-compose >/dev/null 2>&1; then
    if [ "${USE_SUDO}" = "true" ]; then
      COMPOSE_CMD=(sudo docker-compose)
    else
      COMPOSE_CMD=(docker-compose)
    fi
  # Then check for docker compose (plugin)
  elif command -v docker >/dev/null 2>&1 && "${DOCKER_CMD[@]}" compose version >/dev/null 2>&1; then
    COMPOSE_CMD=("${DOCKER_CMD[@]}" "compose")
  else
    return 1
  fi
}

# Build compose args (list of -f files and optional -p project name)
build_compose_args() {
  COMPOSE_CMD_ARGS=()
  # Primary compose file
  if [ -f "${PROJECT_DIR}/docker-compose.yml" ]; then
    COMPOSE_CMD_ARGS+=( -f "${PROJECT_DIR}/docker-compose.yml" )
  fi
  # Environment-specific defaults
  if [ -f "${PROJECT_DIR}/docker-compose.production.yml" ] && [ "${DEPLOY_TARGET}" = "production" ]; then
    COMPOSE_CMD_ARGS+=( -f "${PROJECT_DIR}/docker-compose.production.yml" )
  fi
  if [ -f "${PROJECT_DIR}/docker-compose.override.yml" ] && { [ "${DEPLOY_TARGET}" = "development" ] || [ "${DEPLOY_TARGET}" = "dev" ]; }; then
    COMPOSE_CMD_ARGS+=( -f "${PROJECT_DIR}/docker-compose.override.yml" )
    # For development, include Chrome sidecar if enabled
    if [ "${CHROME_SIDECAR_ENABLED}" != "false" ] && [ -f "${PROJECT_DIR}/docker-compose.chrome.override.yml" ]; then
      COMPOSE_CMD_ARGS+=( -f "${PROJECT_DIR}/docker-compose.chrome.override.yml" )
    fi
  fi
  # Project name
  if [ -n "${COMPOSE_PROJECT_NAME:-}" ]; then
    COMPOSE_CMD_ARGS+=( -p "${COMPOSE_PROJECT_NAME}" )
  fi
}

# Run compose with the pre-built COMPOSE_CMD_ARGS
run_compose() {
  if [ ${#COMPOSE_CMD_ARGS[@]} -gt 0 ]; then
    "${COMPOSE_CMD[@]}" "${COMPOSE_CMD_ARGS[@]}" "$@"
  else
    "${COMPOSE_CMD[@]}" "$@"
  fi
}

# Utility functions
check_prerequisites() {
  log "Checking prerequisites..."
  
  # Ensure logs directory exists
  mkdir -p "${PROJECT_DIR}/logs"
  touch "$DEPLOYMENT_LOG"

  if ! command -v docker >/dev/null 2>&1; then
    error "Docker is not installed"
    exit 1
  fi
  
  # Initialize Docker command array before version check
  if ! detect_compose; then
    error "Neither 'docker-compose' nor 'docker compose' is available"
    exit 1
  fi
  
  success "Docker found: $("${DOCKER_CMD[@]}" --version | awk '{print $3}')"

  # Check Docker daemon is running
  if ! "${DOCKER_CMD[@]}" info >/dev/null 2>&1; then
    error "Docker daemon is not running or requires sudo permissions"
    if [ "${USE_SUDO}" != "true" ]; then
      warning "Try setting USE_SUDO=true if running on a remote server without Docker group permissions"
    fi
    exit 1
  fi
  success "Docker daemon is running"

  success "Compose command detected: ${COMPOSE_CMD[*]}"

  # Build compose args now that we have compose available and DEPLOY_TARGET may be set
  build_compose_args
  success "Compose files: ${COMPOSE_CMD_ARGS[*]}"

  # Enhanced env-file handling
  ensure_env_file

  if [ ! -f "$DOCKER_COMPOSE_FILE" ]; then
    error "docker-compose.yml not found"
    exit 1
  fi
  success "docker-compose.yml found"

  # Check available disk space (minimum 1GB)
  local available_space
  available_space=$(df "${PROJECT_DIR}" | awk 'NR==2 {print $4}')
  if [ "$available_space" -lt 1048576 ]; then
    warning "Low disk space detected (less than 1GB available)"
  fi
}

ensure_env_file() {
  # Ensure the chosen ENV_FILE exists. Try environment-specific example files first,
  # fall back to a base .env.example, and finally create a minimal safe .env.
  if [ -f "$ENV_FILE" ]; then
    success ".env file exists: $ENV_FILE"
    return 0
  fi

  local base_example="${PROJECT_DIR}/.env.example"
  local specific_example=""

  if [[ "$ENV_FILE" == *.env.staging ]]; then
    specific_example="${PROJECT_DIR}/.env.staging.example"
  elif [[ "$ENV_FILE" == *.env.production ]]; then
    specific_example="${PROJECT_DIR}/.env.production.example"
  fi

  if [ -n "$specific_example" ] && [ -f "$specific_example" ]; then
    cp "$specific_example" "$ENV_FILE"
    warning "Created ${ENV_FILE} from ${specific_example} - please review and edit"
    return 0
  elif [ -f "$base_example" ]; then
    cp "$base_example" "$ENV_FILE"
    warning "Created ${ENV_FILE} from .env.example - please edit before deployment"
    return 0
  else
    warning "$ENV_FILE not found and no template available. Creating minimal .env with safe defaults."
    cat > "$ENV_FILE" <<EOF
# Generated minimal .env - review before use
SERVICE_PORT=3000
MONGO_ROOT_USER=admin
MONGO_ROOT_PASSWORD=change_me
EOF
    chmod 600 "$ENV_FILE" 2>/dev/null || true
    warning "Created minimal ${ENV_FILE}; edit secrets (MONGO_ROOT_PASSWORD) before production use"
    return 0
  fi
}

create_directories() {
  log "Creating necessary directories..."

  # By default we avoid creating host-side `data/` folders unless explicitly enabled.
  # Some setups prefer the container to manage its own volumes and don't want host folders.
  # Set CREATE_DATA_DIRS=true to enable creating data/* directories on the host.
  if [ "${CREATE_DATA_DIRS:-false}" != "true" ]; then
    log "CREATE_DATA_DIRS is not true — skipping creation of host data directories (data/*)"
    # Still ensure runtime-needed infrastructure exists: logs and backups
    mkdir -p "${PROJECT_DIR}/logs"
    mkdir -p "${PROJECT_DIR}/backups"
    # Ensure sensible permissions when only creating logs/backups
    chmod 755 "${PROJECT_DIR}/logs" 2>/dev/null || true
    chmod 700 "${PROJECT_DIR}/backups" 2>/dev/null || true
    success "Ensured directories: logs, backups (permissions applied)"
    return 0
  fi

  # When creating host-side data dirs, prefer creating auth/cache dirs used by wwebjs
  # rather than legacy data/whatsapp paths.
  # Allow overriding via AUTH_DIR and CACHE_DIR env variables (can be absolute or relative).
  local resolved_auth_dir
  local resolved_cache_dir

  resolved_auth_dir="${AUTH_DIR:-.wwebjs_auth}"
  resolved_cache_dir="${CACHE_DIR:-.wwebjs_cache}"

  # If the configured paths are not absolute, make them relative to PROJECT_DIR
  case "$resolved_auth_dir" in
    /*) auth_dir_path="$resolved_auth_dir" ;;
    *) auth_dir_path="${PROJECT_DIR}/${resolved_auth_dir}" ;;
  esac
  case "$resolved_cache_dir" in
    /*) cache_dir_path="$resolved_cache_dir" ;;
    *) cache_dir_path="${PROJECT_DIR}/${resolved_cache_dir}" ;;
  esac

  local dirs=(
    "$auth_dir_path"
    "$cache_dir_path"
    "${PROJECT_DIR}/logs"
    "${PROJECT_DIR}/backups"
  )

  for dir in "${dirs[@]}"; do
    mkdir -p "$dir"
    success "Ensured directory: ${dir#${PROJECT_DIR}/}"
  done

  chmod 755 "${PROJECT_DIR}/data" 2>/dev/null || true
  chmod 755 "${PROJECT_DIR}/logs" 2>/dev/null || true
  chmod 700 "$auth_dir_path" 2>/dev/null || true
}

clean_transient_data() {
  log "Cleaning transient data for a fresh start..."

  # Protect destructive cleanup in staging/production by requiring explicit confirmation
  if ! confirm_destructive_action "Remove auth/session/dist/node_modules and clear logs/backups"; then
    warning "Skipping destructive cleanup due to missing confirmation"
    return 0
  fi

  # Resolve auth/cache directories (absolute paths) used by the WhatsApp client (wwebjs)
  local auth_dir
  local cache_dir

  auth_dir="${AUTH_DIR:-${PROJECT_DIR}/.wwebjs_auth}"
  cache_dir="${CACHE_DIR:-${PROJECT_DIR}/.wwebjs_cache}"

  # If AUTH_DIR/CACHE_DIR are relative, make them absolute
  case "$auth_dir" in
    /*) ;;
    *) auth_dir="${PROJECT_DIR}/${auth_dir}" ;;
  esac
  case "$cache_dir" in
    /*) ;;
    *) cache_dir="${PROJECT_DIR}/${cache_dir}" ;;
  esac

  # Handle auth/cache directories (.wwebjs_auth and .wwebjs_cache) similarly to sessions
  for dir_path in "$auth_dir" "$cache_dir"; do
    if [ -d "$dir_path" ] && [ "$(ls -A "$dir_path" 2>/dev/null)" ]; then
      local base_name
      base_name=$(basename "$dir_path")
      log "Detected existing auth/cache data at $dir_path"

      # PRESERVE_AUTH=true will skip touching both auth and cache
      if [ "${PRESERVE_AUTH:-false}" = "true" ]; then
        log "PRESERVE_AUTH=true — preserving $base_name"
        continue
      fi

      # Backup logic controlled by BACKUP_AUTH (default true)
      if [ "${BACKUP_AUTH:-true}" != "false" ]; then
        local ts
        ts=$(date +%Y%m%d%H%M%S)
        local backup_dir="${PROJECT_DIR}/backups/${base_name}-${ts}"
        mkdir -p "$backup_dir"
        log "Backing up $base_name to $backup_dir"

        if command -v rsync >/dev/null 2>&1; then
          if rsync -a --delete "$dir_path/" "$backup_dir/"; then
            success "$base_name backed up to $backup_dir"
          else
            warning "rsync failed during $base_name backup — attempting fallback copy"
            if cp -a "$dir_path/." "$backup_dir/"; then
              success "$base_name backed up to $backup_dir (via cp)"
            else
              warning "$base_name backup failed — proceeding with cleanup (no backup available)"
            fi
          fi
        else
          if cp -a "$dir_path/." "$backup_dir/"; then
            success "$base_name backed up to $backup_dir"
          else
            warning "$base_name backup failed — proceeding with cleanup (no backup available)"
          fi
        fi
      else
        warning "BACKUP_AUTH=false — not backing up $base_name. To preserve, set PRESERVE_AUTH=true"
      fi
    fi
  done

  local dirs_to_remove=(
    "$auth_dir"
    "$cache_dir"
    "${PROJECT_DIR}/dist"
    "${PROJECT_DIR}/node_modules"
  )

  for dir in "${dirs_to_remove[@]}"; do
    # Skip auth/cache removal if user asked to preserve auth
    if [ "${PRESERVE_AUTH:-false}" = "true" ] && { [ "$dir" = "$auth_dir" ] || [ "$dir" = "$cache_dir" ]; }; then
      log "Skipping removal of auth/cache due to PRESERVE_AUTH=true: $dir"
      continue
    fi

    if [ -d "$dir" ]; then
      log "Removing directory: $dir"
      rm -rf "$dir"
      success "Removed $dir"
    fi
  done

  # For logs, we want to clear them but not remove the directory itself
  # as it's expected to exist.
  if [ -d "${PROJECT_DIR}/logs" ]; then
    log "Clearing contents of logs directory..."
    # Delete files older than a minute to avoid race conditions with the current log
    find "${PROJECT_DIR}/logs" -type f -delete
    success "Cleared log files"
  fi
}

# New: ensure a local build artifact exists (dist/) before production deploy
ensure_local_build() {
  log "Ensuring local build artifact (dist/) exists..."

  # Allow forcing a rebuild from the environment
  if [ "${FORCE_BUILD:-false}" = "true" ]; then
    log "FORCE_BUILD=true — will rebuild local artifacts"
  fi

  # Allow explicitly skipping host-side build in favor of Dockerfile multi-stage builds
  if [ "${SKIP_HOST_BUILD:-false}" = "true" ]; then
    warning "SKIP_HOST_BUILD=true — skipping host build; Dockerfile will perform the build inside the image"
    return 0
  fi

  if [ ! -d "${PROJECT_DIR}/dist" ] || [ "${FORCE_BUILD:-false}" = "true" ]; then
    if ! command -v npm >/dev/null 2>&1; then
      if [ "${FORCE_BUILD:-false}" = "true" ]; then
        error "npm is not installed on the host; cannot perform forced local build"
        exit 1
      else
        warning "npm is not installed on the host; skipping local build. The Dockerfile multi-stage build will compile the app inside the image."
        return 0
      fi
    fi

    log "Running 'npm ci' and 'npm run build' in ${PROJECT_DIR}"
    (cd "${PROJECT_DIR}" && npm ci) || { error "npm ci failed"; exit 1; }
    (cd "${PROJECT_DIR}" && npm run build) || { error "npm run build failed"; exit 1; }

    if [ -d "${PROJECT_DIR}/dist" ]; then
      success "Local build artifact created at ${PROJECT_DIR}/dist"
    else
      error "Build completed but ${PROJECT_DIR}/dist was not produced"
      exit 1
    fi
  else
    success "Local build artifact found at ${PROJECT_DIR}/dist"
  fi
}

validate_configuration() {
  log "Validating configuration..."

  if [ -f "$ENV_FILE" ]; then
    # shellcheck disable=SC1090
    # shellcheck source=/dev/null
    source "$ENV_FILE"
  fi

  # Ensure SERVICE_PORT is set and numeric; provide a sane default if missing
  if [ -z "${SERVICE_PORT:-}" ]; then
    warning "SERVICE_PORT not set in $ENV_FILE; defaulting to 3000"
    SERVICE_PORT=3000
  fi

  if ! [[ "$SERVICE_PORT" =~ ^[0-9]+$ ]]; then
    error "SERVICE_PORT must be a numeric port in $ENV_FILE"
    exit 1
  fi

  # Check if port is available
  if command -v netstat >/dev/null 2>&1; then
    if netstat -tuln | grep -q ":${SERVICE_PORT} "; then
      warning "Port ${SERVICE_PORT} is already in use"
      read -p "Continue anyway? (y/N): " -n 1 -r
      echo
      if [[ ! $REPLY =~ ^[Yy]$ ]]; then
        error "Deployment aborted due to port conflict"
        exit 1
      fi
    fi
  fi

  # Export SERVICE_PORT so other parts of the script can rely on it without re-sourcing
  export SERVICE_PORT

  local required_vars=("MONGO_ROOT_PASSWORD" "MONGO_ROOT_USER")
  local missing_vars=()
  
  for var in "${required_vars[@]}"; do
    if [ -z "${!var:-}" ] || [ "${!var}" = "change_me" ] || [[ "${!var}" == your-* ]]; then
      warning "Please configure $var in .env file"
      missing_vars+=("$var")
    else
      success "$var is configured"
    fi
  done

  # For production, enforce that critical vars are set
  if [ "${NODE_ENV:-}" = "production" ] && [ ${#missing_vars[@]} -gt 0 ]; then
    error "Production deployment requires all variables to be properly configured: ${missing_vars[*]}"
    exit 1
  fi

  # Validate compose configuration with retry
  if ! retry_command 3 2 run_compose config >/dev/null 2>&1; then
    error "Invalid Docker Compose configuration"
    run_compose config 2>&1 | head -20
    exit 1
  fi
  success "Docker Compose configuration is valid"
}

build_images() {
  log "Building Docker images (whatsapp-service)..."

  export DOCKER_BUILDKIT=1
  export COMPOSE_DOCKER_CLI_BUILD=1

  # Reset flag
  USE_NO_BUILD=0

  # Determine build args based on target and environment
  BUILD_ARGS=()
  # Corrected Chrome inclusion logic:
  # - Development: INCLUDE_CHROME=false (uses external chrome container)
  # - Production: INCLUDE_CHROME=true (self-contained image)
  if [ "${DEPLOY_TARGET}" = "production" ]; then
    BUILD_ARGS+=( --build-arg INCLUDE_CHROME=true )
    log "Production build: including Chrome in the image"
  else
    BUILD_ARGS+=( --build-arg INCLUDE_CHROME=false )
    log "Development build: using external Chrome container"
  fi

  # Check available space before building
  local available_space
  available_space=$(df "${PROJECT_DIR}" | awk 'NR==2 {print $4}')
  if [ "$available_space" -lt 2097152 ]; then  # 2GB
    warning "Low disk space for image build (less than 2GB available)"
  fi

  if [ "${SKIP_HOST_BUILD}" = "true" ]; then
    log "SKIP_HOST_BUILD=true — prefer Dockerfile multi-stage build (production target)"

    # Try to build with --target first; some compose versions (legacy docker-compose) don't accept --target
    if output=$(retry_command 2 5 run_compose build "${BUILD_ARGS[@]}" --no-cache --parallel --pull --target production whatsapp-service 2>&1); then
      success "Docker images built successfully (with target)"
    else
      # If compose complained about unknown flag --target, retry without it
      if echo "$output" | grep -qi "unknown flag: --target\|unknown\s+flag\s+--target"; then
        warning "Compose build does not support --target; attempting fallback approaches"

        # First try a normal compose build without --target
        if retry_command 2 5 run_compose build "${BUILD_ARGS[@]}" --no-cache --parallel --pull whatsapp-service; then
          success "Docker images built successfully (compose build without target)"
        else
          warning "Compose build without --target also failed. Falling back to manual docker build of production stage and will use 'up --no-build'"

          # Attempt manual docker build of the production stage (Dockerfile final stage should be production)
          if retry_command 2 10 "${DOCKER_CMD[@]}" build "${BUILD_ARGS[@]}" --no-cache --pull -t whatsapp-service:production "${PROJECT_DIR}"; then
            success "Manual docker build succeeded and tagged image as whatsapp-service:production"
            USE_NO_BUILD=1
          else
            error "Manual docker build also failed"
            echo "$output" >&2
            exit 1
          fi
        fi
      else
        error "Failed to build Docker images (with target):"
        echo "$output" >&2
        exit 1
      fi
    fi
  else
    if retry_command 2 5 run_compose build "${BUILD_ARGS[@]}" --no-cache --parallel whatsapp-service; then
      success "Docker images built successfully"
    else
      error "Failed to build Docker images"
      exit 1
    fi
  fi
}

deploy_infrastructure() {
  log "Bringing up core services..."
  DEPLOYMENT_STARTED=true
  
  # Stop any existing containers first
  log "Stopping existing containers..."
  run_compose down --remove-orphans 2>/dev/null || true
  
  # Pull latest images for external dependencies
  log "Pulling external images..."
  retry_command 3 5 run_compose pull mongodb
  
  # For development with Chrome sidecar, also pull Chrome image
  if [ "${DEPLOY_TARGET}" = "development" ] || [ "${DEPLOY_TARGET}" = "dev" ]; then
    if [ "${CHROME_SIDECAR_ENABLED}" != "false" ] && [ -f "${PROJECT_DIR}/docker-compose.chrome.override.yml" ]; then
      log "Pulling Chrome sidecar image for development..."
      retry_command 3 5 run_compose pull chrome || warning "Failed to pull Chrome image, will try to use local"
    fi
  fi
  
  # Start services based on environment
  local services_to_start=("mongodb" "whatsapp-service")
  if [ "${DEPLOY_TARGET}" = "development" ] || [ "${DEPLOY_TARGET}" = "dev" ]; then
    if [ "${CHROME_SIDECAR_ENABLED}" != "false" ] && [ -f "${PROJECT_DIR}/docker-compose.chrome.override.yml" ]; then
      services_to_start+=("chrome")
    fi
  fi
  
  if [ "${USE_NO_BUILD:-0}" = "1" ]; then
    log "Using prebuilt images; deploying with --no-build"
    if retry_command 3 10 run_compose up -d --no-build "${services_to_start[@]}"; then
      CONTAINERS_STARTED=true
      success "Infrastructure started"
    else
      error "Failed to start infrastructure"
      exit 1
    fi
  else
    if retry_command 3 10 run_compose up -d "${services_to_start[@]}"; then
      CONTAINERS_STARTED=true
      success "Infrastructure started"
    else
      error "Failed to start infrastructure"
      exit 1
    fi
  fi
  
  # Give containers a moment to initialize
  sleep 5
}

wait_for_services() {
  log "Waiting for services to be healthy..."
  local max_attempts=$((HEALTH_CHECK_TIMEOUT / 10))
  local attempt=0
  local services=("mongodb" "whatsapp-service")
  
  # Add Chrome to health check list if it's being used in development
  if [ "${DEPLOY_TARGET}" = "development" ] || [ "${DEPLOY_TARGET}" = "dev" ]; then
    if [ "${CHROME_SIDECAR_ENABLED}" != "false" ] && [ -f "${PROJECT_DIR}/docker-compose.chrome.override.yml" ]; then
      services+=("chrome")
    fi
  fi

  # Load environment to get the correct port
  if [ -f "$ENV_FILE" ]; then
    # shellcheck disable=SC1090
    # shellcheck source=/dev/null
    source "$ENV_FILE"
  fi
  local service_port="${SERVICE_PORT:-3000}"

  while [ $attempt -lt $max_attempts ]; do
    local all_healthy=true
    local unhealthy_services=()

    for svc in "${services[@]}"; do
      local cid
      if detect_compose >/dev/null 2>&1; then
        cid=$(run_compose ps -q "$svc" 2>/dev/null || true)
      else
        cid=$("${DOCKER_CMD[@]}" ps -q --filter "name=$svc" || true)
      fi

      if [ -z "$cid" ]; then
        warning "Service $svc container not started yet"
        all_healthy=false
        unhealthy_services+=("$svc")
        continue
      fi

      # Check if container is running
      local status
      status=$("${DOCKER_CMD[@]}" inspect --format '{{.State.Status}}' "$cid" 2>/dev/null || echo "unknown")
      
      if [ "$status" != "running" ]; then
        warning "Service $svc is not running (status: $status)"
        all_healthy=false
        unhealthy_services+=("$svc")
        
        # Show container logs for debugging
        if [ "$status" = "exited" ]; then
          warning "Showing last 10 lines of logs for $svc:"
          run_compose logs --tail=10 "$svc" 2>/dev/null || true
        fi
        continue
      fi

      local health
      health=$("${DOCKER_CMD[@]}" inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' "$cid" 2>/dev/null || echo unknown)

      if [ "$health" = "healthy" ] || [ "$health" = "running" ]; then
        success "$svc is healthy"
      else
        warning "$svc health status: $health"
        all_healthy=false
        unhealthy_services+=("$svc")
      fi
    done

    # If container health reports healthy, additionally verify app-level endpoint if health-check.sh exists
    if [ "$all_healthy" = true ]; then
      if [ -x "${SCRIPT_DIR}/health-check.sh" ]; then
        # Set the correct health URL for the health check script
        if HEALTH_API_URL="http://localhost:${service_port}/api/v1/health" "${SCRIPT_DIR}/health-check.sh" quick >/dev/null 2>&1; then
          success "All services are healthy and API responded"
          return 0
        else
          warning "API health endpoint not responding yet at http://localhost:${service_port}/api/v1/health"
          all_healthy=false
        fi
      else
        success "All services are healthy (no health-check.sh available)"
        return 0
      fi
    fi

    attempt=$((attempt + 1))
    
    if [ $((attempt % 6)) -eq 0 ]; then  # Every minute
      log "Still waiting for services: ${unhealthy_services[*]:-none} (${attempt}/${max_attempts})"
    else
      echo -n "."
    fi
    
    sleep 10
  done

  error "Services did not become healthy within ${HEALTH_CHECK_TIMEOUT} seconds"
  
  # Show final status for debugging
  log "Final container status:"
  run_compose ps || true
  
  log "Service logs for debugging:"
  for svc in "${services[@]}"; do
    log "=== Logs for $svc ==="
    run_compose logs --tail=20 "$svc" 2>/dev/null || true
  done
  
  return 1
}

run_migrations() {
  log "Running database initialization (if any)..."
  local mongo_container
  mongo_container=$(run_compose ps -q mongodb || true)
  if [ -z "$mongo_container" ]; then
    error "MongoDB container not found"
    return 1
  fi

  # Wait for MongoDB to be ready with exponential backoff
  local attempts=0
  local delay=2
  while [ $attempts -lt 10 ]; do
    if "${DOCKER_CMD[@]}" exec "$mongo_container" mongosh --eval "db.adminCommand('ping')" >/dev/null 2>&1; then
      success "MongoDB is ready"
      break
    fi
    
    if [ $attempts -eq 9 ]; then
      error "MongoDB failed to become ready after multiple attempts"
      run_compose logs mongodb | tail -20
      return 1
    fi
    
    log "Waiting for MongoDB to be ready (attempt $((attempts + 1))/10)..."
    sleep "$delay"
    attempts=$((attempts + 1))
    delay=$((delay > 30 ? 30 : delay * 2))  # Cap at 30 seconds
  done

  if [ -f "${PROJECT_DIR}/scripts/mongo-init.js" ]; then
    log "Executing MongoDB initialization script..."
    if "${DOCKER_CMD[@]}" cp "${PROJECT_DIR}/scripts/mongo-init.js" "$mongo_container":/tmp/mongo-init.js && \
       "${DOCKER_CMD[@]}" exec "$mongo_container" mongosh --username "${MONGO_ROOT_USER:-admin}" --password "${MONGO_ROOT_PASSWORD:-}" --authenticationDatabase admin /tmp/mongo-init.js; then
      success "MongoDB initialization script executed successfully"
    else
      warning "MongoDB initialization script failed - this may be expected if already initialized"
    fi
  else
    warning "No mongo-init.js found; skipping DB initialization"
  fi
}

show_deployment_info() {
  log "Deployment completed"
  echo
  echo "========================================"
  echo "Service Information:"
  echo "========================================"
  
  # Load environment variables to get the actual port
  if [ -f "$ENV_FILE" ]; then
    # shellcheck disable=SC1090
    # shellcheck source=/dev/null
    source "$ENV_FILE"
  fi
  
  local service_port="${SERVICE_PORT:-3000}"
  echo "🌐 WhatsApp Service: http://localhost:${service_port}"
  echo "🏥 Health Check: http://localhost:${service_port}/api/v1/health"
  echo "� Readiness Check: http://localhost:${service_port}/api/v1/health/ready"
  echo "ℹ️  API Info: http://localhost:${service_port}/api/v1"
  echo
  echo "========================================"
  echo "�📚 API Documentation:"
  echo "========================================"
  echo "📖 Interactive Swagger UI: http://localhost:${service_port}/docs"
  echo "📄 OpenAPI JSON Spec: http://localhost:${service_port}/docs/json"
  echo "📄 OpenAPI YAML Spec: http://localhost:${service_port}/docs/yaml"
  echo "🧪 Debug Webhook: http://localhost:${service_port}/api/v1/debug-webhook"
  echo
  echo "========================================"
  echo "🔧 Development Tools:"
  echo "========================================"
  echo "Validate OpenAPI Spec: npm run docs:validate-openapi"
  echo
  echo "========================================"
  echo "Useful Commands:"
  echo "========================================"
  echo "View logs:           ${COMPOSE_CMD[*]} logs -f whatsapp-service"
  echo "Health check:        ./scripts/ops/health-check.sh"
  echo "Stop all:            ${COMPOSE_CMD[*]} down"
  echo
}

# Deployment functions

deploy_development() {
  log "Deploying for development environment..."
  export NODE_ENV=development
  deploy_infrastructure
  wait_for_services
  run_migrations
  show_deployment_info
}

deploy_production() {
  log "Deploying for production environment..."
  export NODE_ENV=production

  if [ "${SKIP_HOST_BUILD}" = "true" ]; then
    log "Skipping host-side build (SKIP_HOST_BUILD=true); Dockerfile will build inside image"
  else
    # Ensure the host has a local build artifact; useful when hosts prefer mounting dist/
    ensure_local_build
  fi

  build_images
  deploy_infrastructure
  wait_for_services
  run_migrations
  show_deployment_info
}

deploy_staging() {
  log "Deploying for staging environment..."
  export NODE_ENV=staging
  build_images
  deploy_infrastructure
  wait_for_services
  run_migrations
  show_deployment_info
}

update_service() {
  log "Updating services..."
  
  # Create backup of current state
  log "Creating backup of current deployment state..."
  run_compose ps > "${PROJECT_DIR}/logs/pre-update-state.log" 2>&1 || true
  
  if ! retry_command 3 5 run_compose pull; then
    error "Failed to pull latest images"
    return 1
  fi
  
  if ! retry_command 3 10 run_compose up -d --remove-orphans; then
    error "Failed to update services"
    return 1
  fi
  
  if ! wait_for_services; then
    error "Services did not become healthy after update"
    return 1
  fi
  
  success "Services updated successfully"
}

cleanup() {
  log "Cleaning up Docker resources..."
  
  # Graceful shutdown
  log "Stopping services gracefully..."
  run_compose down --remove-orphans || true
  
  # Clean up images
  log "Removing unused images..."
  "${DOCKER_CMD[@]}" image prune -f || true
  
  if [ "${FORCE_CLEANUP:-false}" = "true" ]; then
    # When running destructive pruning in staging/production require explicit confirmation
    if ! confirm_destructive_action "Remove unused volumes and perform system prune (data loss possible)"; then
      warning "Skipping destructive Docker prune due to missing confirmation"
    else
      warning "Removing unused volumes (data will be lost!)"
      "${DOCKER_CMD[@]}" volume prune -f || true
      "${DOCKER_CMD[@]}" system prune -f || true
    fi
  fi
  
  success "Cleanup completed"
}

# Deployment status and rollback
check_deployment_status() {
  log "Checking deployment status..."
  
  if [ -x "${SCRIPT_DIR}/health-check.sh" ]; then
    if "${SCRIPT_DIR}/health-check.sh" quick; then
      success "Deployment is healthy"
      return 0
    else
      error "Deployment health check failed"
      return 1
    fi
  else
    run_compose ps
  fi
}

show_menu() {
  echo
  echo "========================================"
  echo "WhatsApp Service Deployment Manager"
  echo "========================================"
  echo "1) Deploy Development"
  echo "2) Deploy Staging" 
  echo "3) Deploy Production"
  echo "4) Update Services"
  echo "5) Health Check"
  echo "6) View Logs"
  echo "7) Check Status"
  echo "8) Cleanup"
  echo "9) Exit"
  echo "10) Run k6 Performance Tests"
  echo "========================================"
  read -p "Please select an option: " choice

  case $choice in
    1) deploy_development ;;
    2) deploy_staging ;;
    3) deploy_production ;;
    4) update_service ;;
    5) "${SCRIPT_DIR}/health-check.sh" ;;
    6) run_compose logs -f ;;
    7) check_deployment_status ;;
    8) cleanup ;;
    9) exit 0 ;;
    10) 
      echo
      echo "k6 Performance Testing:"
      echo "1) Load Test"
      echo "2) Stress Test"
      echo "3) Spike Test"
      echo "4) All Tests"
      read -p "Select test type: " k6_choice
      case $k6_choice in
        1) "${SCRIPT_DIR}/k6-test.sh" load ;;
        2) "${SCRIPT_DIR}/k6-test.sh" stress ;;
        3) "${SCRIPT_DIR}/k6-test.sh" spike ;;
        4) "${SCRIPT_DIR}/k6-test.sh" all ;;
        *) echo "Invalid k6 test option" ;;
      esac
      ;;
    *) echo "Invalid option" && show_menu ;;
  esac
}

main() {
  # Debug: Show we're starting
  echo "🚀 Starting deployment script..."
  echo "Arguments: $*"
  echo "Project directory: $PROJECT_DIR"
  
  # Determine target environment and pick appropriate .env file (default to .env)
  TARGET="${1:-menu}"
  echo "Target environment: $TARGET"

  # Parse remaining args for --force and --yes/-y to allow explicit destructive actions
  FORCE_CLEAN="${FORCE_CLEAN:-false}"
  YES_ALIAS="${YES_ALIAS:-false}"
  for arg in "$@"; do
    case "$arg" in
      --help|-h)
        show_usage
        exit 0
        ;;
      --force)
        FORCE_CLEAN=true
        ;;
      --yes|-y)
        FORCE_CLEAN=true
        YES_ALIAS=true
        ;;
      --with-chrome)
        CHROME_SIDECAR_ENABLED=true
        ;;
      --no-chrome)
        CHROME_SIDECAR_ENABLED=false
        ;;
      --sudo)
        USE_SUDO=true
        ;;
    esac
  done
  export FORCE_CLEAN
  export YES_ALIAS
  export USE_SUDO
  # Export chrome sidecar choice so build_compose_args picks it up
  export CHROME_SIDECAR_ENABLED

  # Expose the chosen deployment target globally so helper functions can decide behavior
  DEPLOY_TARGET="$TARGET"
  export DEPLOY_TARGET

  case "$TARGET" in
    dev|development|menu)
      ENV_FILE="${PROJECT_DIR}/.env"
      ;;
    staging)
      ENV_FILE="${PROJECT_DIR}/.env.staging"
      ;;
    prod|production)
      ENV_FILE="${PROJECT_DIR}/.env.production"
      ;;
    update|cleanup)
      # Keep default .env for auxiliary commands
      ENV_FILE="${PROJECT_DIR}/.env"
      ;;
    *)
      ENV_FILE="${PROJECT_DIR}/.env"
      ;;
  esac

  echo "Using env file: $ENV_FILE"

  cd "$PROJECT_DIR" || { echo "Failed to change to project directory"; exit 1; }
  
  case "${TARGET}" in
    "help"|"--help"|"-h")
      show_usage
      exit 0
      ;;
    "k6")
      # k6 performance testing
      shift || true
      if [ -x "${SCRIPT_DIR}/k6-test.sh" ]; then
        log "Running k6 performance tests..."
        "${SCRIPT_DIR}/k6-test.sh" "$@"
      else
        error "k6-test.sh not found or not executable at ${SCRIPT_DIR}/k6-test.sh"
        exit 1
      fi
      ;;
    "dev"|"development")
      echo "Running development deployment..."
      check_prerequisites
      clean_transient_data
      create_directories
      validate_configuration
      deploy_development
      ;;
    "staging")
      echo "Running staging deployment..."
      check_prerequisites
      create_directories
      validate_configuration
      deploy_staging
      ;;
    "prod"|"production")
      echo "Running production deployment..."
      check_prerequisites
      create_directories
      validate_configuration
      deploy_production
      ;;
    "update")
      echo "Running service update..."
      check_prerequisites
      update_service
      ;;
    "cleanup")
      echo "Running cleanup..."
      check_prerequisites
      cleanup
      ;;
    "menu"|*)
      echo "Showing interactive menu..."
      check_prerequisites
      create_directories
      show_menu
      ;;
  esac
}

# Run main function
main "$@"
