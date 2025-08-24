#!/usr/bin/env bash

# Simple test runner for k6 sessions tests

set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
K6_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
PROJECT_DIR="$(cd "$K6_DIR/.." && pwd)"

# Load environment if exists
if [ -f "$K6_DIR/.env" ]; then
  set -a
  source "$K6_DIR/.env"
  set +a
fi

echo "🧪 Running k6 sessions tests..."

# Run load test
echo "Running load test..."
k6 run "$K6_DIR/tests/load-test.js"

echo ""

# Run stress test
echo "Running stress test..."
k6 run "$K6_DIR/tests/stress-test.js"

echo ""

# Run spike test
echo "Running spike test..."
k6 run "$K6_DIR/tests/spike-test.js"

echo "✅ All k6 tests completed"
