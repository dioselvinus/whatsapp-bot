#!/usr/bin/env bash
# Deployment script adjusted for current project (mongodb + whatsapp-service)

set -euo pipefail

# Configuration
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# Project root is two levels up from scripts/ops
PROJECT_DIR="$(cd "$SCRIPT_DIR/../.." && pwd)"
ENV_FILE="${PROJECT_DIR}/.env"
DOCKER_COMPOSE_FILE="${PROJECT_DIR}/docker-compose.yml"

# Default to Dockerfile multi-stage builds on the host. Set SKIP_HOST_BUILD=false to allow host-side npm builds.
SKIP_HOST_BUILD="${SKIP_HOST_BUILD:-true}"

# Colors
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m'

# Logging
log() {
  echo -e "${BLUE}[$(date +'%Y-%m-%d %H:%M:%S')]${NC} $*"
}

success() {
  echo -e "${GREEN}✓${NC} $*"
}

warning() {
  echo -e "${YELLOW}⚠${NC} $*"
}

error() {
  echo -e "${RED}✗${NC} $*"
}

# Compose command as an array to support both `docker-compose` and `docker compose`
COMPOSE_CMD=()

detect_compose() {
  if command -v docker-compose >/dev/null 2>&1; then
    COMPOSE_CMD=(docker-compose)
  elif command -v docker >/dev/null 2>&1 && docker compose version >/dev/null 2>&1; then
    COMPOSE_CMD=(docker "compose")
  else
    return 1
  fi
}

run_compose() {
  "${COMPOSE_CMD[@]}" "$@"
}

# Utility functions
check_prerequisites() {
  log "Checking prerequisites..."

  if ! command -v docker >/dev/null 2>&1; then
    error "Docker is not installed"
    exit 1
  fi
  success "Docker found: $(docker --version | awk '{print $3}')"

  if ! detect_compose; then
    error "Neither 'docker-compose' nor 'docker compose' is available"
    exit 1
  fi
  success "Compose command detected: ${COMPOSE_CMD[*]}"

  if [ ! -f "$ENV_FILE" ]; then
    warning ".env file not found, creating from template if available..."
    if [ -f "${PROJECT_DIR}/.env.example" ]; then
      cp "${PROJECT_DIR}/.env.example" "$ENV_FILE"
      warning "Created .env from .env.example - please edit before deployment"
    else
      warning "No .env.example found; please create $ENV_FILE"
    fi
  else
    success ".env file exists"
  fi

  if [ ! -f "$DOCKER_COMPOSE_FILE" ]; then
    error "docker-compose.yml not found"
    exit 1
  fi
  success "docker-compose.yml found"
}

create_directories() {
  log "Creating necessary directories..."

  local dirs=(
    "data/mongodb"
    "data/whatsapp/sessions"
    "data/whatsapp/cache"
    "logs"
    "backups"
  )

  for dir in "${dirs[@]}"; do
    mkdir -p "${PROJECT_DIR}/${dir}"
    success "Ensured directory: $dir"
  done

  chmod 755 "${PROJECT_DIR}/data" 2>/dev/null || true
  chmod 755 "${PROJECT_DIR}/logs" 2>/dev/null || true
  chmod 700 "${PROJECT_DIR}/data/whatsapp/sessions" 2>/dev/null || true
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

  local required_vars=("MONGO_ROOT_PASSWORD" "MONGO_ROOT_USER")
  for var in "${required_vars[@]}"; do
    if [ -z "${!var:-}" ] || [ "${!var}" = "change_me" ] || [[ "${!var}" == your-* ]]; then
      warning "Please configure $var in .env file"
    else
      success "$var is configured"
    fi
  done

  if run_compose config >/dev/null 2>&1; then
    success "Docker Compose configuration is valid"
  else
    error "Invalid Docker Compose configuration"
    exit 1
  fi
}

build_images() {
  log "Building Docker images (whatsapp-service)..."

  export DOCKER_BUILDKIT=1
  export COMPOSE_DOCKER_CLI_BUILD=1

  # Reset flag
  USE_NO_BUILD=0

  if [ "${SKIP_HOST_BUILD}" = "true" ]; then
    log "SKIP_HOST_BUILD=true — prefer Dockerfile multi-stage build (production target)"

    # Try to build with --target first; some compose versions (legacy docker-compose) don't accept --target
    if output=$(run_compose build --no-cache --parallel --pull --target production whatsapp-service 2>&1); then
      success "Docker images built successfully (with target)"
    else
      # If compose complained about unknown flag --target, retry without it
      if echo "$output" | grep -qi "unknown flag: --target\|unknown\s+flag\s+--target"; then
        warning "Compose build does not support --target; attempting fallback approaches"

        # First try a normal compose build without --target
        if run_compose build --no-cache --parallel --pull whatsapp-service; then
          success "Docker images built successfully (compose build without target)"
        else
          warning "Compose build without --target also failed. Falling back to manual docker build of production stage and will use 'up --no-build'"

          # Attempt manual docker build of the production stage (Dockerfile final stage should be production)
          if docker build --no-cache --pull -t whatsapp-service:production "${PROJECT_DIR}"; then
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
    if run_compose build --no-cache --parallel whatsapp-service; then
      success "Docker images built successfully"
    else
      error "Failed to build Docker images"
      exit 1
    fi
  fi
}

deploy_infrastructure() {
  log "Bringing up core services (mongodb, whatsapp-service)..."
  if [ "${USE_NO_BUILD:-0}" = "1" ]; then
    log "Using prebuilt images; deploying with --no-build"
    run_compose up -d --no-build mongodb whatsapp-service
  else
    run_compose up -d mongodb whatsapp-service
  fi
  success "Infrastructure started"
}

wait_for_services() {
  log "Waiting for services to be healthy..."
  local max_attempts=30
  local attempt=0
  local services=("mongodb" "whatsapp-service")

  # Load environment to get the correct port
  if [ -f "$ENV_FILE" ]; then
    # shellcheck disable=SC1090
    # shellcheck source=/dev/null
    source "$ENV_FILE"
  fi
  local service_port="${SERVICE_PORT:-3000}"

  while [ $attempt -lt $max_attempts ]; do
    local all_healthy=true

    for svc in "${services[@]}"; do
      local cid
      if detect_compose >/dev/null 2>&1; then
        cid=$(run_compose ps -q "$svc" 2>/dev/null || true)
      else
        cid=$(docker ps -q --filter "name=$svc" || true)
      fi

      if [ -z "$cid" ]; then
        warning "Service $svc container not started yet"
        all_healthy=false
        continue
      fi

      local health
      health=$(docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' "$cid" 2>/dev/null || echo unknown)

      if [ "$health" = "healthy" ]; then
        success "$svc is healthy"
      else
        warning "$svc health status: $health"
        all_healthy=false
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
    echo -n "."
    sleep 5
  done

  error "Services did not become healthy within expected time"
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

  local attempts=0
  while [ $attempts -lt 30 ]; do
    if docker exec "$mongo_container" mongosh --eval "db.adminCommand('ping')" >/dev/null 2>&1; then
      break
    fi
    attempts=$((attempts + 1))
    sleep 2
  done

  if [ -f "${PROJECT_DIR}/scripts/mongo-init.js" ]; then
    docker cp "${PROJECT_DIR}/scripts/mongo-init.js" "$mongo_container":/tmp/mongo-init.js
    docker exec "$mongo_container" mongosh --username "${MONGO_ROOT_USER:-admin}" --password "${MONGO_ROOT_PASSWORD:-}" --authenticationDatabase admin /tmp/mongo-init.js && \
      success "MongoDB initialization script executed" || warning "MongoDB init script failed or returned non-zero"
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
  echo "📚 API Documentation: http://localhost:${service_port}/api/v1"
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
  run_compose pull
  run_compose up -d --remove-orphans
  wait_for_services
  success "Services updated successfully"
}

cleanup() {
  log "Cleaning up Docker resources..."
  run_compose down --remove-orphans
  docker image prune -f
  if [ "${FORCE_CLEANUP:-false}" = "true" ]; then
    warning "Removing unused volumes (data will be lost!)"
    docker volume prune -f
  fi
  success "Cleanup completed"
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
  echo "7) Cleanup"
  echo "8) Exit"
  echo "========================================"
  read -p "Please select an option: " choice

  case $choice in
    1) deploy_development ;;
    2) deploy_staging ;;
    3) deploy_production ;;
    4) update_service ;;
    5) "${SCRIPT_DIR}/health-check.sh" ;;
    6) run_compose logs -f ;;
    7) cleanup ;;
    8) exit 0 ;;
    *) echo "Invalid option" && show_menu ;;
  esac
}

main() {
  cd "$PROJECT_DIR"
  case "${1:-menu}" in
    "dev"|"development")
      check_prerequisites
      create_directories
      validate_configuration
      deploy_development
      ;;
    "staging")
      check_prerequisites
      create_directories
      validate_configuration
      deploy_staging
      ;;
    "prod"|"production")
      check_prerequisites
      create_directories
      validate_configuration
      deploy_production
      ;;
    "update")
      check_prerequisites
      update_service
      ;;
    "cleanup")
      check_prerequisites
      cleanup
      ;;
    "menu"|*)
      check_prerequisites
      create_directories
      show_menu
      ;;
  esac
}

# Run main function
main "$@"
