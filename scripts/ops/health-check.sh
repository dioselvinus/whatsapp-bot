#!/usr/bin/env bash
# Enhanced Health Check Script for WhatsApp Private Messaging Service
# Comprehensive system and service monitoring

set -euo pipefail

# Configuration
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# Project root is two levels up from scripts/ops
PROJECT_DIR="$(cd "$SCRIPT_DIR/../.." && pwd)"
LOG_FILE="${PROJECT_DIR}/logs/health-check.log"

# Load environment variables if .env file exists
if [ -f "${PROJECT_DIR}/.env" ]; then
  # shellcheck disable=SC1090
  # shellcheck source=/dev/null
  source "${PROJECT_DIR}/.env"
fi

# Use SERVICE_PORT from environment if set, otherwise default to 3000
SERVICE_PORT="${SERVICE_PORT:-3000}"
HEALTH_API_URL="${HEALTH_API_URL:-http://localhost:${SERVICE_PORT}/api/v1/health}"
TIMEOUT="${HEALTH_CHECK_TIMEOUT:-30}"

# Detect compose command (docker-compose or docker compose)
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

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Logging function
log() {
    echo "[$(date +'%Y-%m-%d %H:%M:%S')] $*" | tee -a "$LOG_FILE"
}

# Status functions
success() {
    echo -e "${GREEN}✓${NC} $*"
    log "SUCCESS: $*"
}

warning() {
    echo -e "${YELLOW}⚠${NC} $*"
    log "WARNING: $*"
}

error() {
    echo -e "${RED}✗${NC} $*"
    log "ERROR: $*"
}

# Health check functions
check_docker_services() {
    echo "Checking Docker services..."

    # Current repo compose defines mongodb and whatsapp-service
    local services=("mongodb" "whatsapp-service")
    local all_healthy=true

    # Ensure we have a compose command (optional)
    detect_compose >/dev/null 2>&1 || true

    for service in "${services[@]}"; do
        local ps_out
        ps_out=$( { detect_compose >/dev/null 2>&1 && run_compose ps "$service" 2>/dev/null || docker ps --filter "name=$service" --format "{{.Names}} {{.Status}}" 2>/dev/null; } || true )

        if echo "$ps_out" | grep -qi "healthy"; then
            success "$service is running and healthy"
            continue
        elif echo "$ps_out" | grep -qi "up\|running"; then
            # Could be running but health status not shown in ps; try docker inspect next
            local cid
            if detect_compose >/dev/null 2>&1; then
                cid=$(run_compose ps -q "$service" 2>/dev/null || true)
            else
                cid=$(docker ps -q --filter "name=$service" || true)
            fi

            if [ -n "$cid" ]; then
                local inspect_status
                inspect_status=$(docker inspect --format '{{.State.Status}} {{if .State.Health}}{{.State.Health.Status}}{{end}}' "$cid" 2>/dev/null || true)
                if echo "$inspect_status" | grep -qi "healthy"; then
                    success "$service is running and healthy"
                    continue
                elif echo "$inspect_status" | grep -qi "running"; then
                    warning "$service is running but health status unknown"
                    all_healthy=false
                    continue
                else
                    error "$service is not running (inspect: $inspect_status)"
                    all_healthy=false
                    continue
                fi
            else
                warning "$service appears to be running but container id not found"
                all_healthy=false
                continue
            fi
        else
            error "$service is not running"
            all_healthy=false
        fi
    done

    if [ "$all_healthy" = true ]; then
        return 0
    else
        return 1
    fi
}

check_api_endpoint() {
    echo "Checking API endpoint health..."

    # Ensure curl is available
    if ! command -v curl >/dev/null 2>&1; then
        error "curl is not installed"
        return 1
    fi

    local response
    local http_code

    response=$(curl -s -w "%{http_code}" --max-time "$TIMEOUT" --connect-timeout 10 "$HEALTH_API_URL" 2>/dev/null || echo "000")
    http_code="${response: -3}"
    response="${response%???}"

    if [ "$http_code" = "200" ]; then
        if echo "$response" | jq -e '.success == true' >/dev/null 2>&1; then
            success "API endpoint is healthy"

            # Check individual service statuses if available
            if echo "$response" | jq -e '.data.services' >/dev/null 2>&1; then
                local db_status
                local redis_status
                db_status=$(echo "$response" | jq -r '.data.services.database // "unknown"')
                redis_status=$(echo "$response" | jq -r '.data.services.redis // "unknown"')

                if [ "$db_status" = "connected" ]; then
                    success "Database connection: $db_status"
                else
                    warning "Database connection: $db_status"
                fi

                if [ "$redis_status" = "connected" ]; then
                    success "Redis connection: $redis_status"
                else
                    warning "Redis connection: $redis_status"
                fi
            fi

            return 0
        else
            error "API returned success=false"
            echo "Response: $response"
            return 1
        fi
    elif [ "$http_code" = "000" ]; then
        error "Failed to connect to API endpoint: $HEALTH_API_URL"
        error "Check if the service is running and accessible"
        return 1
    else
        error "API endpoint returned HTTP $http_code"
        echo "Response: $response"
        return 1
    fi
}

check_database_connectivity() {
    echo "Checking database connectivity..."

    # Use detected compose command when available
    local mongo_container
    if detect_compose; then
        mongo_container=$(run_compose ps -q mongodb 2>/dev/null || true)
    else
        mongo_container=$(docker ps -q --filter "name=mongodb" || true)
    fi

    if [ -z "$mongo_container" ]; then
        error "MongoDB container not found"
        return 1
    fi

    if docker exec "$mongo_container" mongosh --eval "db.adminCommand('ping')" >/dev/null 2>&1; then
        success "MongoDB is responding to ping"
        return 0
    else
        error "MongoDB is not responding"
        return 1
    fi
}

# Redis may not be present in this project; skip if missing
check_redis_connectivity() {
    echo "Checking Redis connectivity..."
    if detect_compose; then
        redis_container=$(run_compose ps -q redis 2>/dev/null || true)
    else
        redis_container=$(docker ps -q --filter "name=redis" || true)
    fi

    if [ -z "${redis_container:-}" ]; then
        warning "Redis container not present; skipping Redis checks"
        return 0
    fi

    if docker exec "$redis_container" redis-cli ping | grep -q "PONG"; then
        success "Redis is responding to ping"
        return 0
    else
        error "Redis is not responding"
        return 1
    fi
}

check_disk_space() {
    echo "Checking disk space..."

    local usage
    usage=$(df / | awk 'NR==2 {print $(NF-1)}' | sed 's/%//')

    if [ "$usage" -lt 80 ]; then
        success "Disk usage: ${usage}%"
        return 0
    elif [ "$usage" -lt 90 ]; then
        warning "Disk usage: ${usage}% (approaching limit)"
        return 0
    else
        error "Disk usage: ${usage}% (critical)"
        return 1
    fi
}

check_memory_usage() {
    echo "Checking memory usage..."

    local available
    local total
    local usage_percent

    available=$(free -m | awk 'NR==2{print $7}')
    total=$(free -m | awk 'NR==2{print $2}')
    usage_percent=$(( (total - available) * 100 / total ))

    if [ "$usage_percent" -lt 80 ]; then
        success "Memory usage: ${usage_percent}%"
        return 0
    elif [ "$usage_percent" -lt 90 ]; then
        warning "Memory usage: ${usage_percent}% (high)"
        return 0
    else
        error "Memory usage: ${usage_percent}% (critical)"
        return 1
    fi
}

check_load_average() {
    echo "Checking system load..."

    local load1
    load1=$(uptime | awk -F'load average:' '{print $2}' | awk '{print $1}' | sed 's/,//')
    local cpu_cores
    cpu_cores=$(nproc)
    local load_ratio
    load_ratio=$(echo "$load1 $cpu_cores" | awk '{printf "%.2f", $1/$2}')

    if (( $(echo "$load_ratio <= 0.7" | bc -l) )); then
        success "Load average: $load1 (ratio: $load_ratio)"
        return 0
    elif (( $(echo "$load_ratio <= 1.0" | bc -l) )); then
        warning "Load average: $load1 (ratio: $load_ratio, high)"
        return 0
    else
        error "Load average: $load1 (ratio: $load_ratio, critical)"
        return 1
    fi
}

check_log_errors() {
    echo "Checking for recent errors in logs..."

    local error_count
    local log_dir="${PROJECT_DIR}/logs"

    if [ ! -d "$log_dir" ]; then
        warning "Log directory not found: $log_dir"
        return 0
    fi

    # Check for errors in the last hour
    error_count=$(find "$log_dir" -name "*.log" -type f -mmin -60 -exec grep -l "ERROR\|FATAL" {} \; 2>/dev/null | wc -l)

    if [ "$error_count" -eq 0 ]; then
        success "No recent error logs found"
        return 0
    else
        warning "Found $error_count log files with recent errors"
        return 0
    fi
}

check_whatsapp_sessions() {
    echo "Checking WhatsApp sessions..."

    # Prefer wwebjs auth/cache directories which the project currently uses.
    local auth_dir
    local cache_dir

    auth_dir="${AUTH_DIR:-${PROJECT_DIR}/.wwebjs_auth}"
    cache_dir="${CACHE_DIR:-${PROJECT_DIR}/.wwebjs_cache}"

    # If relative paths were provided, make them absolute
    case "$auth_dir" in
        /*) ;;
        *) auth_dir="${PROJECT_DIR}/${auth_dir}" ;;
    esac
    case "$cache_dir" in
        /*) ;;
        *) cache_dir="${PROJECT_DIR}/${cache_dir}" ;;
    esac

    local found=0

    if [ -d "$auth_dir" ]; then
        # Count files/dirs in auth_dir (some wwebjs stores session files here)
        local auth_count
        auth_count=$(find "$auth_dir" -mindepth 1 -maxdepth 2 -print 2>/dev/null | wc -l || echo 0)
        if [ "$auth_count" -gt 0 ]; then
            success "Found $auth_count entries in auth directory: $auth_dir"
            found=1
        else
            warning "Auth directory exists but appears empty: $auth_dir"
        fi
    else
        warning "Auth directory not found: $auth_dir"
    fi

    if [ -d "$cache_dir" ]; then
        local cache_count
        cache_count=$(find "$cache_dir" -mindepth 1 -maxdepth 2 -print 2>/dev/null | wc -l || echo 0)
        if [ "$cache_count" -gt 0 ]; then
            success "Found $cache_count entries in cache directory: $cache_dir"
            found=1
        else
            warning "Cache directory exists but appears empty: $cache_dir"
        fi
    else
        warning "Cache directory not found: $cache_dir"
    fi

    # Legacy fallback: data/whatsapp/sessions (kept for backward compatibility)
    local legacy_sessions_dir="${PROJECT_DIR}/data/whatsapp/sessions"
    if [ -d "$legacy_sessions_dir" ]; then
        local session_count
        session_count=$(find "$legacy_sessions_dir" -mindepth 1 -maxdepth 1 -type d 2>/dev/null | wc -l || echo 0)
        if [ "$session_count" -gt 0 ]; then
            success "Found $session_count WhatsApp sessions in legacy path: $legacy_sessions_dir"
            found=1
        else
            warning "Legacy sessions directory exists but contains no sessions: $legacy_sessions_dir"
        fi
    fi

    if [ "$found" -eq 1 ]; then
        return 0
    else
        warning "No WhatsApp session data detected in auth/cache or legacy session directories"
        return 0
    fi
}

# Comprehensive health check
run_all_checks() {
    echo "Starting comprehensive health check..."
    echo "========================================"

    local checks_passed=0
    local total_checks=0

    # Temporarily disable strict mode for health checks
    set +e

    # Define all checks (redis check kept but will be skipped if not present)
    declare -a checks=(
        "check_docker_services"
        "check_api_endpoint"
        "check_database_connectivity"
        "check_redis_connectivity"
        "check_disk_space"
        "check_memory_usage"
        "check_load_average"
        "check_log_errors"
        "check_whatsapp_sessions"
    )

    # Run all checks
    for check in "${checks[@]}"; do
        echo ""
        echo "Running check: $check"
        if $check; then
            ((checks_passed++)) || true
            echo "✓ $check passed"
        else
            echo "✗ $check failed"
        fi
        ((total_checks++)) || true
    done

    # Re-enable strict mode
    set -e

    echo ""
    echo "========================================"
    echo "Health Check Summary:"
    echo "Passed: $checks_passed/$total_checks"

    if [ "$checks_passed" -eq "$total_checks" ]; then
        success "All health checks passed!"
        return 0
    elif [ "$checks_passed" -ge $((total_checks * 3 / 4)) ]; then
        warning "Most health checks passed ($checks_passed/$total_checks)"
        return 0
    else
        error "Multiple health checks failed ($checks_passed/$total_checks)"
        return 1
    fi
}

# Quick health check for monitoring systems
quick_check() {
    local response
    local http_code

    # Ensure curl is available
    if ! command -v curl >/dev/null 2>&1; then
        echo "CRITICAL - curl not available"
        return 1
    fi

    response=$(curl -s -w "%{http_code}" --max-time 10 --connect-timeout 5 "$HEALTH_API_URL" 2>/dev/null || echo "000")
    http_code="${response: -3}"

    if [ "$http_code" = "200" ]; then
        echo "OK"
        return 0
    elif [ "$http_code" = "000" ]; then
        echo "CRITICAL - Cannot connect to $HEALTH_API_URL"
        return 1
    else
        echo "CRITICAL - HTTP $http_code"
        return 1
    fi
}

# Main function
main() {
    # Create log directory if it doesn't exist
    mkdir -p "$(dirname "$LOG_FILE")"

    case "${1:-full}" in
        "quick")
            quick_check
            ;;
        "api")
            check_api_endpoint
            ;;
        "docker")
            check_docker_services
            ;;
        "database")
            check_database_connectivity
            ;;
        "redis")
            check_redis_connectivity
            ;;
        "system")
            check_disk_space && check_memory_usage && check_load_average
            ;;
        "full"|*)
            run_all_checks
            ;;
    esac
}

# Change to project directory
cd "$PROJECT_DIR"

# Run main function with arguments
main "$@"
