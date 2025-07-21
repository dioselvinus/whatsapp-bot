#!/bin/bash
# Enhanced Deployment Script for WhatsApp Private Messaging Service
# Supports multiple environments and deployment strategies

set -euo pipefail

# Configuration
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"
ENV_FILE="${PROJECT_DIR}/.env"
DOCKER_COMPOSE_FILE="${PROJECT_DIR}/docker-compose.yml"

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

# Utility functions
check_prerequisites() {
    log "Checking prerequisites..."
    
    # Check Docker
    if ! command -v docker >/dev/null 2>&1; then
        error "Docker is not installed"
        exit 1
    fi
    success "Docker found: $(docker --version | cut -d' ' -f3)"
    
    # Check Docker Compose
    if ! command -v docker-compose >/dev/null 2>&1; then
        error "Docker Compose is not installed"
        exit 1
    fi
    success "Docker Compose found: $(docker-compose --version | cut -d' ' -f4)"
    
    # Check environment file
    if [ ! -f "$ENV_FILE" ]; then
        warning ".env file not found, creating from template..."
        cp "${PROJECT_DIR}/.env.example" "$ENV_FILE"
        warning "Please edit .env file with your configuration before deployment"
    else
        success ".env file exists"
    fi
    
    # Check Docker Compose file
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
        "data/redis"
        "data/whatsapp/sessions"
        "data/whatsapp/cache"
        "data/whatsapp/uploads"
        "data/whatsapp/tmp"
        "data/prometheus"
        "data/grafana"
        "data/elasticsearch"
        "logs/whatsapp"
        "logs/nginx"
        "backups"
    )
    
    for dir in "${dirs[@]}"; do
        mkdir -p "${PROJECT_DIR}/${dir}"
        success "Created directory: $dir"
    done
    
    # Set proper permissions
    chmod 755 "${PROJECT_DIR}/data"
    chmod 755 "${PROJECT_DIR}/logs"
    chmod 700 "${PROJECT_DIR}/data/whatsapp/sessions"
}

validate_configuration() {
    log "Validating configuration..."
    
    # Source environment variables
    source "$ENV_FILE"
    
    # Check critical variables
    local required_vars=(
        "MONGO_ROOT_PASSWORD"
        "WEBHOOK_SECRET"
        "API_KEY"
        "JWT_SECRET"
    )
    
    for var in "${required_vars[@]}"; do
        if [ -z "${!var:-}" ] || [ "${!var}" = "change_me" ] || [ "${!var}" = "your-"* ]; then
            error "Please configure $var in .env file"
            exit 1
        fi
        success "$var is configured"
    done
    
    # Validate Docker Compose configuration
    if docker-compose config >/dev/null 2>&1; then
        success "Docker Compose configuration is valid"
    else
        error "Invalid Docker Compose configuration"
        exit 1
    fi
}

build_images() {
    log "Building Docker images..."
    
    # Build with BuildKit for better caching
    export DOCKER_BUILDKIT=1
    export COMPOSE_DOCKER_CLI_BUILD=1
    
    docker-compose build --no-cache --parallel whatsapp-service || {
        error "Failed to build Docker images"
        exit 1
    }
    
    success "Docker images built successfully"
}

deploy_infrastructure() {
    local profile="${1:-core}"
    
    log "Deploying infrastructure with profile: $profile"
    
    case "$profile" in
        "core")
            docker-compose up -d mongodb redis whatsapp-service
            ;;
        "full")
            docker-compose up -d mongodb redis whatsapp-service nginx
            ;;
        "monitoring")
            docker-compose --profile monitoring up -d
            ;;
        "logging")
            docker-compose --profile logging up -d
            ;;
        "all")
            docker-compose --profile monitoring --profile logging up -d
            ;;
        *)
            error "Unknown profile: $profile"
            exit 1
            ;;
    esac
    
    success "Infrastructure deployed with profile: $profile"
}

wait_for_services() {
    log "Waiting for services to be healthy..."
    
    local max_attempts=30
    local attempt=0
    
    while [ $attempt -lt $max_attempts ]; do
        if "${SCRIPT_DIR}/health-check.sh" quick >/dev/null 2>&1; then
            success "All services are healthy"
            return 0
        fi
        
        attempt=$((attempt + 1))
        echo -n "."
        sleep 5
    done
    
    error "Services did not become healthy within expected time"
    return 1
}

run_migrations() {
    log "Running database migrations..."
    
    # Wait for MongoDB to be ready
    local mongo_container
    mongo_container=$(docker-compose ps -q mongodb)
    
    if [ -z "$mongo_container" ]; then
        error "MongoDB container not found"
        return 1
    fi
    
    # Wait for MongoDB to accept connections
    local attempts=0
    while [ $attempts -lt 30 ]; do
        if docker exec "$mongo_container" mongosh --eval "db.adminCommand('ping')" >/dev/null 2>&1; then
            break
        fi
        attempts=$((attempts + 1))
        sleep 2
    done
    
    # Run any initialization scripts
    if [ -f "${PROJECT_DIR}/scripts/mongo-init.js" ]; then
        docker exec "$mongo_container" mongosh "mongodb://admin:${MONGO_ROOT_PASSWORD}@localhost:27017/admin" "${PROJECT_DIR}/scripts/mongo-init.js"
        success "MongoDB initialization completed"
    fi
}

show_deployment_info() {
    log "Deployment completed successfully!"
    echo ""
    echo "========================================"
    echo "Service Information:"
    echo "========================================"
    echo "🌐 WhatsApp Service: http://localhost:${SERVICE_PORT:-3000}"
    echo "🏥 Health Check: http://localhost:${SERVICE_PORT:-3000}/health"
    echo "📚 API Documentation: http://localhost:${SERVICE_PORT:-3000}/api/v1"
    echo ""
    
    if docker-compose ps nginx >/dev/null 2>&1; then
        echo "🔗 Nginx Proxy: http://localhost:${NGINX_PORT:-80}"
    fi
    
    if docker-compose ps prometheus >/dev/null 2>&1; then
        echo "📊 Prometheus: http://localhost:${PROMETHEUS_PORT:-9090}"
    fi
    
    if docker-compose ps grafana >/dev/null 2>&1; then
        echo "📈 Grafana: http://localhost:${GRAFANA_PORT:-3001} (admin/admin)"
    fi
    
    echo ""
    echo "========================================"
    echo "Useful Commands:"
    echo "========================================"
    echo "View logs:           docker-compose logs -f whatsapp-service"
    echo "Health check:        ./scripts/health-check.sh"
    echo "Backup data:         ./scripts/backup.sh"
    echo "Scale service:       docker-compose up -d --scale whatsapp-service=3"
    echo "Update service:      docker-compose pull && docker-compose up -d"
    echo "Stop all:            docker-compose down"
    echo ""
}

# Deployment functions
deploy_development() {
    log "Deploying for development environment..."
    
    export NODE_ENV=development
    deploy_infrastructure "core"
    wait_for_services
    run_migrations
    show_deployment_info
}

deploy_production() {
    log "Deploying for production environment..."
    
    export NODE_ENV=production
    build_images
    deploy_infrastructure "full"
    wait_for_services
    run_migrations
    
    # Enable monitoring in production
    log "Enabling monitoring..."
    deploy_infrastructure "monitoring"
    
    show_deployment_info
}

deploy_staging() {
    log "Deploying for staging environment..."
    
    export NODE_ENV=staging
    build_images
    deploy_infrastructure "full"
    wait_for_services
    run_migrations
    show_deployment_info
}

# Update functions
update_service() {
    log "Updating services..."
    
    # Pull latest images
    docker-compose pull
    
    # Restart services with zero downtime
    docker-compose up -d --remove-orphans
    
    wait_for_services
    success "Services updated successfully"
}

# Cleanup functions
cleanup() {
    log "Cleaning up Docker resources..."
    
    # Stop and remove containers
    docker-compose down --remove-orphans
    
    # Remove unused images
    docker image prune -f
    
    # Remove unused volumes (be careful!)
    if [ "${FORCE_CLEANUP:-false}" = "true" ]; then
        warning "Removing unused volumes (data will be lost!)"
        docker volume prune -f
    fi
    
    success "Cleanup completed"
}

# Main menu function
show_menu() {
    echo ""
    echo "========================================"
    echo "WhatsApp Service Deployment Manager"
    echo "========================================"
    echo "1) Deploy Development"
    echo "2) Deploy Staging"
    echo "3) Deploy Production"
    echo "4) Update Services"
    echo "5) Health Check"
    echo "6) View Logs"
    echo "7) Backup Data"
    echo "8) Cleanup"
    echo "9) Exit"
    echo "========================================"
    read -p "Please select an option: " choice
    
    case $choice in
        1) deploy_development ;;
        2) deploy_staging ;;
        3) deploy_production ;;
        4) update_service ;;
        5) "${SCRIPT_DIR}/health-check.sh" ;;
        6) docker-compose logs -f ;;
        7) "${SCRIPT_DIR}/backup.sh" ;;
        8) cleanup ;;
        9) exit 0 ;;
        *) echo "Invalid option" && show_menu ;;
    esac
}

# Main function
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
            update_service
            ;;
        "cleanup")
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
