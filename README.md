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
- **🚀 Performance Testing**: Integrated k6 performance tests for load, stress, and spike testing.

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

This is the easiest way to get started for any environment. Use the provided `deploy.sh` script for streamlined management.

- **Development**:
  ```bash
  # Starts services with hot-reloading and debug ports enabled
  ./scripts/ops/deploy.sh dev --yes
  ```

- **Production**:
  ```bash
  # Builds and runs optimized production images
  ./scripts/ops/deploy.sh prod --yes
  ```

To view logs:
```bash
# Using the script
./scripts/ops/deploy.sh logs

# Or with docker-compose directly
docker-compose logs -f
```

To stop services:
```bash
./scripts/ops/deploy.sh cleanup
```

### 3. Local Development (Without Docker)

#### Automated Setup (Recommended)

For the fastest setup, use the automated setup script:

```bash
# Clone the repository
git clone https://github.com/dioselvinus/whatsapp-bot.git
cd whatsapp-bot

# Run the automated setup script
./scripts/setup-local-dev.sh

# Or using npm
npm run setup:local
```

The setup script will:
- Check system requirements (Node.js, npm)
- Install dependencies (with Puppeteer optimizations)
- Create and configure `.env` file for local development
- Check MongoDB and Chrome availability
- Build the application
- Provide next steps and troubleshooting tips

#### Manual Setup

For detailed local development setup instructions, see the [Local Development Guide](docs/LOCAL_DEVELOPMENT_GUIDE.md).

##### Quick Setup

```bash
# Install dependencies (skip Puppeteer Chrome initially)
PUPPETEER_SKIP_DOWNLOAD=true npm install

# Copy and configure environment file
cp .env.example .env
# Edit .env with your local configuration (see Local Development Guide)

# Build the application
npm run build

# Run the development server
npm run dev
```

#### Prerequisites for Local Development

- **Node.js**: Version 18.0.0 or higher
- **MongoDB**: Local installation, Docker container, or MongoDB Atlas
- **Chrome/Chromium**: For Puppeteer WhatsApp Web integration

#### Essential Environment Configuration

Key environment variables to configure in your `.env` file:

```bash
NODE_ENV=development
PORT=3000
MONGODB_URI=mongodb://localhost:27017/whatsapp_service  # Adjust for your setup
API_KEY=your-local-api-key
API_AUTH_ENABLED=false  # For development convenience
PUPPETEER_HEADLESS=false  # To see browser during development
LOG_LEVEL=debug
```

#### Troubleshooting Common Issues

- **MongoDB Connection**: Ensure MongoDB is running and connection string is correct
- **Puppeteer/Chrome**: Install system Chrome or use `npm install puppeteer`
- **Port Issues**: Change PORT in .env if 3000 is already in use
- **Build Errors**: Run `npm run clean && npm run build`

For comprehensive setup instructions, troubleshooting, and environment-specific notes, see the [Local Development Guide](docs/LOCAL_DEVELOPMENT_GUIDE.md).

## 🧪 Running Tests

### Unit & Integration Tests

Tests are run using Jest. Ensure you have installed `devDependencies`.

```bash
# Run all tests for CI/CD
npm test
```

### Performance Tests

Performance tests are run using k6. The service must be running.

```bash
# Run all performance tests (load, stress, spike)
./scripts/ops/deploy.sh k6 all

# Run a specific test
./scripts/ops/deploy.sh k6 load

# Export results to JSON
./scripts/ops/deploy.sh k6 load --out-json
```

## 🧭 Deployment Strategy

The project uses a flexible deployment strategy managed by `scripts/ops/deploy.sh`.

- **Development (`dev`)**: Uses `docker-compose.override.yml` and `docker-compose.chrome.override.yml`. It runs a separate Chrome container for Puppeteer to enable faster application rebuilds.
- **Production (`prod`)**: Uses `docker-compose.production.yml`. It builds a self-contained application image with Chrome baked in for simpler, more robust deployments.

The `deploy.sh` script automatically selects the correct Docker Compose files and build arguments based on the target environment.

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
- `k6/`: k6 performance test scripts and configuration.

## 📚 Further Documentation

- **[Developer Conventions](./docs/CONVENTIONS.md)**: Guidelines for contributing to the codebase.
- **[Deployment Guide](./docs/deployment/DOCKER_DEPLOYMENT_GUIDE.md)**: Detailed instructions for deploying to production.
- **[Future Roadmap](./docs/future-development-roadmap.md)**: Planned features and improvements.

## 🤝 Contributing

Contributions are welcome! Please read the [Developer Conventions](./docs/CONVENTIONS.md) and submit a pull request.

## 📄 License

This project is licensed under the MIT License. See the [LICENSE](./LICENSE) file for details.