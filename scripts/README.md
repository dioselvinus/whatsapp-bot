# Scripts Directory Structure

## Overview
This directory contains operational and utility scripts for the project.

## Operational Scripts (`ops/`)
These scripts are essential for deployment, testing, and maintenance.

- **`deploy.sh`**: The main deployment script. It supports multiple environments (dev, staging, production), manages Docker containers, and can run auxiliary tasks like cleanup and health checks.
- **`k6-test.sh`**: Runs k6 performance tests (load, stress, spike). It can be called directly or via `deploy.sh k6 ...`.
- **`health-check.sh`**: A script to check the health of the running service.

### `deploy.sh` Usage
```bash
# Deploy to development environment (with auto-confirmation)
./scripts/ops/deploy.sh dev --yes

# Deploy to production environment
./scripts/ops/deploy.sh prod

# Run all k6 performance tests
./scripts/ops/deploy.sh k6 all

# Clean up the Docker environment
./scripts/ops/deploy.sh cleanup
```

### `k6-test.sh` Usage
```bash
# Run a load test
./scripts/ops/k6-test.sh load

# Run a stress test with custom parameters
./scripts/ops/k6-test.sh stress --vus 50 --duration 5m

# Export test results to a JSON file
./scripts/ops/k6-test.sh spike --out-json
```

## Other Scripts
- **`mongo-init.js`**: A script used by `deploy.sh` to initialize the MongoDB database with necessary collections and indexes.
