#!/usr/bin/env bash
# k6 Performance Testing Script for WhatsApp OTP Service
# Runs k6 tests using Docker (grafana/k6 image)

set -eo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(cd "$SCRIPT_DIR/../.." && pwd)"
K6_DIR="${PROJECT_DIR}/k6"

# Colors for output
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m'

log() {
  echo -e "${BLUE}[$(date +'%H:%M:%S')]${NC} $*"
}

success() {
  echo -e "${GREEN}✓${NC} $*"
}

warning() {
  echo -e "${YELLOW}⚠${NC} $*"
}

show_usage() {
  cat <<EOF
Usage: $0 <command> [options]

Commands:
  load        Run load test for sessions API
  stress      Run stress test for sessions API  
  spike       Run spike test for sessions API
  all         Run all tests sequentially
  help        Show this help

Options:
  -e KEY=VALUE    Set environment variable for k6
  --vus N         Set number of virtual users
  --duration D    Set test duration (e.g., 2m, 30s)
  --out-json      Export k6 results to a JSON file inside k6/results/

Examples:
  $0 load --out-json
  $0 stress --vus 20 --duration 3m
  $0 spike -e BASE_URL=http://localhost:3001
  $0 all --out-json

EOF
}

# Check if Docker is available
check_docker() {
  if ! command -v docker >/dev/null 2>&1; then
    echo "Error: Docker is required but not installed"
    exit 1
  fi
  
  if ! docker info >/dev/null 2>&1; then
    echo "Error: Docker daemon is not running"
    exit 1
  fi
}

# Run k6 test using Docker
run_k6_test() {
  local test_file="$1"
  shift
  local docker_args=()
  local k6_env_args=()
  local k6_out_args=()
  
  # Parse additional arguments
  while [[ $# -gt 0 ]]; do
    case $1 in
      -e)
        k6_env_args+=("-e" "$2")
        shift 2
        ;;
      --vus)
        k6_env_args+=("-e" "VUS=$2")
        shift 2
        ;;
      --duration)
        k6_env_args+=("-e" "DURATION=$2")
        shift 2
        ;;
      --out-json)
        local result_dir="${K6_DIR}/results"
        mkdir -p "$result_dir"
        local result_file="/k6/results/$(basename "$test_file" .js)-$(date +%s).json"
        k6_out_args+=("--out" "json=${result_file}")
        success "Test results will be saved to ${result_dir}/$(basename "$result_file")"
        shift
        ;;
      *)
        warning "Unknown option: $1"
        shift
        ;;
    esac
  done
  
  # Default environment variables
  k6_env_args+=("-e" "BASE_URL=${BASE_URL:-http://host.docker.internal:3000}")
  k6_env_args+=("-e" "API_KEY=${API_KEY:-test-key}")
  
  log "Running k6 test: $test_file"
  log "Environment: ${k6_env_args[*]}"
  
  # Run k6 in Docker
  docker run --rm \
    --network host \
    -v "${K6_DIR}:/k6" \
    "${k6_env_args[@]}" \
    grafana/k6:latest \
    run "/k6/tests/$test_file" "${k6_out_args[@]}"
}

# Main execution
main() {
  if [[ $# -eq 0 ]]; then
    show_usage
    exit 1
  fi
  
  check_docker
  
  # Load environment if exists
  if [[ -f "$K6_DIR/.env" ]]; then
    log "Loading environment from k6/.env"
    set -a
    source "$K6_DIR/.env"
    set +a
  fi
  
  local command="$1"
  shift
  
  case "$command" in
    load)
      run_k6_test "load-test.js" "$@"
      success "Load test completed"
      ;;
    stress)
      run_k6_test "stress-test.js" "$@"
      success "Stress test completed"
      ;;
    spike)
      run_k6_test "spike-test.js" "$@"
      success "Spike test completed"
      ;;
    all)
      log "Running all k6 tests..."
      echo
      run_k6_test "load-test.js" "$@"
      echo
      run_k6_test "stress-test.js" "$@"
      echo
      run_k6_test "spike-test.js" "$@"
      success "All tests completed"
      ;;
    help|--help|-h)
      show_usage
      ;;
    *)
      echo "Error: Unknown command '$command'"
      show_usage
      exit 1
      ;;
  esac
}