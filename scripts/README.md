# Scripts Directory Structure

## Overview
This directory contains operational scripts and archived historical scripts from the WhatsApp Private Messaging Service project.

## Operational Scripts (`ops/`)
Essential scripts for CI/CD and production operations:

- **`deploy.sh`** - Enhanced deployment script supporting multiple environments and deployment strategies (405 lines)
- **`health-check.sh`** - Comprehensive system and service health monitoring script (354 lines)

### Usage
```bash
# Deploy to development
./scripts/ops/deploy.sh dev

# Deploy to production  
./scripts/ops/deploy.sh production

# Run health check
./scripts/ops/health-check.sh
```

## Maintenance

- **Active Scripts**: Only scripts in `ops/` should be used for ongoing operations
- **Historical Reference**: Archived scripts provide context for completed work but should not be executed
- **Updates**: When adding new operational scripts, place them in `ops/` with proper documentation

---
