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

---

## 🎯 Recommended Production: Chrome Sidecar

To minimize application image size in production, run Chrome/Chromium as a separate sidecar container instead of bundling it into the app image.

- Use the provided `docker-compose.chrome.override.yml` to add a `chrome` sidecar (based on `zenika/alpine-chrome`).
- Start production with the sidecar override:

```bash
# Production with sidecar
docker-compose -f docker-compose.yml -f docker-compose.production.yml -f docker-compose.chrome.override.yml up -d --build
```

Notes:
- The app should be configured to connect to the sidecar using the env vars `CHROME_HOST` and `CHROME_PORT` or `PUPPETEER_WS_ENDPOINT`.
- The compose sidecar defaults to not exposing the Chrome debug port to the host for safety; set `CHROME_EXPOSE_PORT=9222` in your environment if you need host access.
- The sidecar has memory and CPU limits configured in `docker-compose.chrome.override.yml`. Adjust as needed for your workload.

## 🧰 CI Recommendations

- Build production images without Chromium (default). The deployment script automatically passes `--build-arg INCLUDE_CHROME=false` for production.
- For integration tests in CI that require a browser, bring up the chrome sidecar in the CI job and run tests against it. Example (GitHub Actions snippet):

```yaml
# Example: run integration tests using chrome sidecar
jobs:
  test-integration:
    runs-on: ubuntu-latest
    services:
      docker:
        image: docker:20.10-dind
        options: --privileged
    steps:
      - uses: actions/checkout@v4
      - name: Set up Docker Compose
        run: |
          docker compose -f docker-compose.yml -f docker-compose.override.yml -f docker-compose.chrome.override.yml up -d --build
      - name: Run integration tests
        run: |
          # Wait for services to be healthy (adjust as needed)
          sleep 10
          npm run test:integration
```

## 🔐 Safety & Operational Notes

- To prevent accidental modifications inside a live container, the deploy and bump scripts default to refusing `exec` into running containers unless `EXEC_SAFE_MODE=true` or `--yes` is passed.
- If you need to run npm commands in the running service (e.g., when node is only available inside the image), use the bump script with `BUMP_IN_COMPOSE=true` and `COMPOSE_SERVICE=whatsapp-service`. Prefer `exec` when the container is running (safer for mounted `node_modules`).

## ✅ Summary of Key Commands

- Dry-run bump inside compose (prefer exec):
  ```bash
  BUMP_IN_COMPOSE=true COMPOSE_SERVICE=whatsapp-service ./scripts/ops/bump-version.sh patch --dry-run
  ```

- Production deploy with chrome sidecar:
  ```bash
  docker-compose -f docker-compose.yml -f docker-compose.production.yml -f docker-compose.chrome.override.yml up -d --build
  ```
