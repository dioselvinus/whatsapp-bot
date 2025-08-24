# 🐳 Docker Deployment Guide

This guide provides instructions for running the service with Docker for development, staging, and production environments.

---

## ✅ Prerequisites

- **Docker Engine**: `20.10+`
- **Docker Compose**: `v2+` (or Docker Desktop)
- **RAM**: At least `2GB` for a local deployment.

---

## 🚀 Quick Start with npm Scripts

The easiest way to manage the Docker environment is with the provided npm scripts.

### Development

```bash
# Build and run the development environment with hot-reloading
npm run docker:dev

# View real-time logs
npm run docker:logs

# Stop and remove containers
npm run docker:down
```

### Production

```bash
# Build and run the production-optimized environment
npm run docker:prod

# Stop and remove containers
npm run docker:down
```

---

## 🛠️ Manual Deployment with `deploy.sh`

For more control over the deployment process, use the `scripts/ops/deploy.sh` script.

### Usage

```bash
# Show the interactive menu
./scripts/ops/deploy.sh

# Deploy a specific environment directly
./scripts/ops/deploy.sh dev
./scripts/ops/deploy.sh staging
./scripts/ops/deploy.sh prod

# Other commands
./scripts/ops/deploy.sh update      # Pull latest images and restart
./scripts/ops/deploy.sh cleanup     # Stop and remove all resources
./scripts/ops/health-check.sh # Run a comprehensive health check
```

---

## ⚙️ Environment Configuration

- **`.env`**: Used for development and as a base for other environments.
- **`.env.production`**: Production-specific overrides.
- **Secrets**: For production, it's recommended to use Docker secrets. Mount them to `/run/secrets/` inside the container as shown in `docker-compose.production.yml`.

---

## ❤️ Health Checks

The service includes a robust health check system.

- **Liveness Probe**: `GET /api/v1/health`
  - A lightweight check to see if the service is running.
- **Readiness Probe**: `GET /api/v1/health/ready`
  - Checks if the service is ready to accept traffic (e.g., database connected).
- **Comprehensive Check**:
  - The `scripts/ops/health-check.sh` script runs a full suite of checks on the container, API, database, and system resources.

---

## 🔍 Troubleshooting

- **View Logs**:
  ```bash
  docker-compose logs -f whatsapp-service
  ```
- **Validate Configuration**:
  ```bash
  docker-compose config
  ```
- **Access a Running Container**:
  ```bash
  docker-compose exec whatsapp-service sh
  ```
