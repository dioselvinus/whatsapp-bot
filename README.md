# WhatsApp Private Messaging Service

<p align="center">
  <strong>A robust, maintainable service for sending 1:1 private WhatsApp messages like OTPs and notifications, with powerful session management and message history.</strong>
</p>

<p align="center">
  <a href="https://opensource.org/licenses/MIT"><img src="https://img.shields.io/badge/License-MIT-blue.svg?style=for-the-badge" alt="License: MIT"></a>
</p>

---

## ✨ Features

- **📱 Session Management**: Programmatically create, manage, and monitor WhatsApp sessions.
- **✉️ Message Sending**: Send private messages, OTPs, and notifications reliably.
- **📜 Message History**: Track sent messages and their delivery status.
- **🔄 Message Retry**: Automatic and manual retry mechanisms for failed messages.
- **🔗 Webhooks**: Real-time notifications for message status and session events.
- **🐳 Dockerized**: Optimized for development, staging, and production environments with Docker.
- **⚙️ Configurable**: Easily configure the service using environment variables.

## 🚀 Quick Start

### Prerequisites

- **Docker**: `20.10+` and Docker Compose `v2+` (Recommended)
- **Node.js**: `v18` or higher (Only for local development without Docker)
- **MongoDB**: A running instance (can be started with Docker)

### 1. Clone & Configure

```bash
# Clone the repository
git clone https://git.phiraka.com/rnd/whatsapp-otp
cd whatsapp-otp

# Create your environment file from the example
cp .env.example .env
```

Now, open `.env` and customize the settings, especially `MONGODB_URI`, `SERVICE_PORT`, and any security-related variables.

### 2. Run with Docker (Recommended)

This is the easiest way to get started for any environment.

- **Development**:
  ```bash
  # Starts services with hot-reloading and debug ports enabled
  docker-compose -f docker-compose.yml -f docker-compose.override.yml up -d --build
  ```

- **Production**:
  ```bash
  # Builds and runs optimized production images
  docker-compose -f docker-compose.yml -f docker-compose.production.yml up -d --build
  ```

To view logs:
```bash
docker-compose logs -f
```

To stop services:
```bash
docker-compose down
```

### 3. Local Development (Without Docker)

```bash
# Install dependencies
npm install

# Run the development server
npm run dev
```

## 🧪 Running Tests

Tests are run using Jest. Ensure you have installed `devDependencies`.

```bash
# Run tests in watch mode
npx jest --watch

# Run all tests for CI/CD
npx jest --ci
```

## 🧭 Running with a Chrome sidecar (recommended for production)

To keep the application image small in production, run Chrome/Chromium as a separate sidecar container. This lets the app image avoid installing the heavy browser dependencies and keeps image sizes <200MB.

Example Docker Compose override (see `docker-compose.chrome.override.yml`):

```yaml
services:
  chrome:
    image: zenika/alpine-chrome:latest
    command: >
      --no-sandbox --disable-dev-shm-usage --disable-gpu
      --remote-debugging-address=0.0.0.0 --remote-debugging-port=9222
    shm_size: 1gb
    restart: unless-stopped
    networks:
      - appnet
    healthcheck:
      test: ["CMD", "curl", "-fsS", "http://localhost:9222/json/version"]
      interval: 30s
      timeout: 5s
      retries: 3

  whatsapp-service:
    environment:
      CHROME_HOST: chrome
      CHROME_PORT: 9222
    depends_on:
      - chrome
    networks:
      - appnet

networks:
  appnet:
    driver: bridge
```

Notes:
- In your application configuration use `PUPPETEER_WS_ENDPOINT` or connect via `puppeteer.connect({ browserWSEndpoint })` to the sidecar's debugging endpoint (ws://chrome:9222).
- Use `docker-compose -f docker-compose.yml -f docker-compose.production.yml -f docker-compose.chrome.override.yml up -d --build` to start the production services with the sidecar.

### Bumping versions and updating lockfiles inside compose

If your runtime is only available inside the container (Node/npm installed in the image), run the bump script inside the compose service:

```bash
# Dry-run inside compose, prefer exec when container is running
BUMP_IN_COMPOSE=true COMPOSE_SERVICE=whatsapp-service ./scripts/ops/bump-version.sh patch --dry-run

# Actual run updating package-lock.json
BUMP_IN_COMPOSE=true COMPOSE_SERVICE=whatsapp-service ./scripts/ops/bump-version.sh minor --update-lockfile
```

To allow exec into running containers without prompt, set `EXEC_SAFE_MODE=true` in your environment or pass `--yes` to the script. Use `--force-node-modules` if you understand the ramifications of missing node_modules.

## 🛠️ Project Structure

The project follows a modular structure designed for clarity and scalability.

- `src/app/`: Core application wiring (middleware, main router).
- `src/routes/`: API route definitions (`messages`, `sessions`, etc.).
- `src/controllers/`: Express request/response handlers.
- `src/services/`: Business logic and external service integrations.
- `src/repositories/`: Database access layer.
- `src/models/`: Mongoose schemas and database models.
- `src/dto/`: Data Transfer Objects for API contracts.
- `src/types/`: Internal domain types and interfaces.
- `src/utils/`: Shared utilities like logging and validation.
- `src/config/`: Application configuration management.

## 📚 Further Documentation

- **[Developer Conventions](./docs/CONVENTIONS.md)**: Guidelines for contributing to the codebase.
- **[Deployment Guide](./docs/deployment/DOCKER_DEPLOYMENT_GUIDE.md)**: Detailed instructions for deploying to production.
- **[Future Roadmap](./docs/future-development-roadmap.md)**: Planned features and improvements.

## 🤝 Contributing

Contributions are welcome! Please read the [Developer Conventions](./docs/CONVENTIONS.md) and submit a pull request.

## 📄 License

This project is licensed under the MIT License. See the [LICENSE](./LICENSE) file for details.