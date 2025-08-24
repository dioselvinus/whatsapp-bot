# 🐳 Docker Deployment Guide

This guide provides instructions for running the service with Docker for development, staging, and production environments using the `deploy.sh` script.

---

## ✅ Prerequisites

- **Docker Engine**: `20.10+`
- **Docker Compose**: `v2+` (or Docker Desktop)
- **RAM**: At least `2GB` for a local deployment.

---

## 🚀 Deployment with `deploy.sh`

The `scripts/ops/deploy.sh` script is the primary tool for managing the application lifecycle. It handles environment setup, container builds, deployment, and other operational tasks.

### Usage

```bash
# Show the interactive menu for guided actions
./scripts/ops/deploy.sh

# Deploy a specific environment directly
./scripts/ops/deploy.sh dev
./scripts/ops/deploy.sh staging
./scripts/ops/deploy.sh prod

# Force a clean deployment (removes old data)
./scripts/ops/deploy.sh dev --force --yes

# Other useful commands
./scripts/ops/deploy.sh update      # Pull latest images and restart services
./scripts/ops/deploy.sh cleanup     # Stop and remove all Docker resources
./scripts/ops/deploy.sh logs        # View real-time logs for the service
./scripts/ops/health-check.sh # Run a comprehensive health check
```

### NPM Scripts

For convenience, `package.json` includes scripts that wrap `deploy.sh`:

```bash
# Build and run the development environment
npm run docker:dev

# Build and run the production environment
npm run docker:prod

# View real-time logs
npm run docker:logs

# Stop and remove containers
npm run docker:down

# Run k6 performance tests
npm run docker:k6 -- all
```

---

## ⚙️ Environment Configuration & Strategy

- **`.env`**: Used for the `dev` environment.
- **`.env.production`**: Used for the `prod` environment.
- **Deployment Strategy**:
  - **Development (`dev`)**: Uses a separate `chrome` sidecar container for Puppeteer. This allows for very fast hot-reloading of the application code without rebuilding the entire Chrome dependency each time.
  - **Production (`prod`)**: Builds a single, self-contained application image with Chrome included. This simplifies deployment and ensures the production artifact is immutable and robust.

The `deploy.sh` script automatically handles which Docker Compose files to use and what build arguments to pass based on the target environment.

---

## ❤️ Health Checks

The service includes a robust health check system.

- **Liveness Probe**: `GET /api/v1/health`
- **Readiness Probe**: `GET /api/v1/health/ready`
- **Comprehensive Check**: The `scripts/ops/health-check.sh` script runs a full suite of checks.

---

## 🔍 Troubleshooting

- **View Logs**:
  ```bash
  ./scripts/ops/deploy.sh logs
  ```
- **Validate Docker Compose Configuration**:
  ```bash
  docker-compose -f docker-compose.yml -f docker-compose.override.yml config
  ```
- **Access a Running Container**:
  ```bash
  docker-compose exec whatsapp-service sh
  ```
