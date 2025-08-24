# Scripts Directory Structure

## Overview
This directory contains operational scripts used by the project.

## Operational Scripts (`ops/`)
Essential scripts for CI/CD and production operations:

- **`deploy.sh`** - Deployment script supporting multiple environments (staging, production)
- **`health-check.sh`** - Health monitoring helper script

### Usage
```bash
# Deploy to development
./scripts/ops/deploy.sh dev

# Deploy to production
./scripts/ops/deploy.sh production

# Run health check
./scripts/ops/health-check.sh
```

### Notes
- Only scripts in `ops/` are intended for operational use. Other historical scripts are provided for reference and should not be executed without review.

---
