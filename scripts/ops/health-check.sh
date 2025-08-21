#!/bin/bash
# Enhanced Health Check Script for WhatsApp Private Messaging Service
# Comprehensive system and service monitoring

set -euo pipefail

# Configuration
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"
LOG_FILE="${PROJECT_DIR}/logs/health-check.log"
HEALTH_API_URL="${HEALTH_API_URL:-http://localhost:3000/api/v1/health}"
TIMEOUT="${HEALTH_CHECK_TIMEOUT:-30}"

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
    
    local services=("mongodb" "redis" "whatsapp-service")
    local all_healthy=true
    
    for service in "${services[@]}"; do
        if docker-compose ps "$service" | grep -q "Up (healthy)"; then
            success "$service is running and healthy"
        elif docker-compose ps "$service" | grep -q "Up"; then
            warning "$service is running but health status unknown"
        else
            error "$service is not running"
            all_healthy=false
        fi
    done
    
    return $([ "$all_healthy" = true ])
}

check_api_endpoint() {
    echo "Checking API endpoint health..."
    
    local response
    local http_code
    
    response=$(curl -s -w "%{http_code}" --max-time "$TIMEOUT" "$HEALTH_API_URL" || echo "000")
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
            return 1
        fi
    else
        error "API endpoint returned HTTP $http_code"
        return 1
    fi
}

check_database_connectivity() {
    echo "Checking database connectivity..."
    
    local mongo_container
    mongo_container=$(docker-compose ps -q mongodb)
    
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

check_redis_connectivity() {
    echo "Checking Redis connectivity..."
    
    local redis_container
    redis_container=$(docker-compose ps -q redis)
    
    if [ -z "$redis_container" ]; then
        error "Redis container not found"
        return 1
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
    
    local sessions_dir="${PROJECT_DIR}/data/whatsapp/sessions"
    
    if [ ! -d "$sessions_dir" ]; then
        warning "Sessions directory not found: $sessions_dir"
        return 0
    fi
    
    local session_count
    session_count=$(find "$sessions_dir" -mindepth 1 -maxdepth 1 -type d 2>/dev/null | wc -l)
    
    if [ "$session_count" -gt 0 ]; then
        success "Found $session_count WhatsApp sessions"
        return 0
    else
        warning "No WhatsApp sessions found"
        return 0
    fi
}

# Comprehensive health check
run_all_checks() {
    echo "Starting comprehensive health check..."
    echo "========================================"
    
    local checks_passed=0
    local total_checks=0
    
    # Define all checks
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
        if $check; then
            ((checks_passed++))
        fi
        ((total_checks++))
    done
    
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
    
    response=$(curl -s -w "%{http_code}" --max-time 10 "$HEALTH_API_URL" 2>/dev/null || echo "000")
    http_code="${response: -3}"
    
    if [ "$http_code" = "200" ]; then
        echo "OK"
        return 0
    else
        echo "CRITICAL"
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
