# WhatsApp Private Messaging Service - Unified Multi-Stage Dockerfile
# Supports both development and production builds with optimized stages

# ============================================================================
# Base Stage - Common dependencies and setup
# ============================================================================
FROM node:20-bullseye-slim AS base

# Build-time flag to include Chromium and heavy browser deps (default false to keep images small)
ARG INCLUDE_CHROME=true

# Install system dependencies required for all environments (minimal by default)
RUN set -eux; \
    apt-get update; \
    apt-get install -y --no-install-recommends \
        # Build tools for native modules
        python3 \
        make \
        build-essential \
        # Utilities
        curl \
        wget \
        dumb-init; \
    # Try to install gosu via apt where available, otherwise download the official binary
    if ! apt-get install -y --no-install-recommends gosu; then \
        dpkgArch="$(dpkg --print-architecture | awk -F- '{ print $NF }')"; \
        gosuVersion="1.16"; \
        curl -fsSL -o /usr/local/bin/gosu "https://github.com/tianon/gosu/releases/download/${gosuVersion}/gosu-${dpkgArch}"; \
        chmod +x /usr/local/bin/gosu; \
    fi; \
    rm -rf /var/lib/apt/lists/*

# Optionally install Chromium and related libs when INCLUDE_CHROME=true
RUN if [ "${INCLUDE_CHROME}" = "true" ]; then \
      apt-get update && apt-get install -y --no-install-recommends chromium fonts-liberation libxss1 libappindicator3-1 libasound2 libatk-bridge2.0-0 libgtk-3-0 && \
      rm -rf /var/lib/apt/lists/* && \
      echo "Chromium and browser libs installed"; \
    else \
      echo "Chromium not included in this build (INCLUDE_CHROME is false)"; \
    fi

# Configure Puppeteer to use system Chromium when present
ENV PUPPETEER_SKIP_CHROMIUM_DOWNLOAD=true \
    PUPPETEER_EXECUTABLE_PATH=/usr/bin/chromium \
    XDG_CONFIG_HOME=/home/whatsapp/.config \
    XDG_CACHE_HOME=/home/whatsapp/.cache

# Create non-root user for security
RUN groupadd -g 1001 nodejs && \
    useradd -r -u 1001 -g nodejs -d /home/whatsapp -s /bin/bash whatsapp && \
    mkdir -p $XDG_CONFIG_HOME $XDG_CACHE_HOME /app && \
    chown -R whatsapp:nodejs $XDG_CONFIG_HOME $XDG_CACHE_HOME /app

WORKDIR /app

# Ensure a consistent chromium executable path exists.
RUN if [ ! -L /usr/bin/chromium-browser ]; then ln -sf /usr/bin/chromium /usr/bin/chromium-browser; fi

# ============================================================================
# Dependencies Stage - Install and cache dependencies
# ============================================================================
FROM base AS dependencies

# Copy package files
COPY package.json package-lock.json* ./

# Install all dependencies (dev + prod for flexibility)
RUN npm install --include=dev --legacy-peer-deps --prefer-offline --no-audit --no-fund && \
    npm cache clean --force

# ============================================================================
# Builder Stage - Build the application
# ============================================================================
FROM dependencies AS builder

# Set build environment
ENV NODE_ENV=production

# Copy source code
COPY --chown=whatsapp:nodejs . .

# Build TypeScript application
RUN npm run build && \
    # Verify build output exists
    test -f dist/index.js

# ============================================================================
# Development Stage - Hot reloading and debugging
# ============================================================================
FROM dependencies AS development

# Set development environment
ENV NODE_ENV=development \
    DEBUG=whatsapp:* \
    # Enable debugging
    NODE_OPTIONS="--inspect=0.0.0.0:9229"

# Ensure npm and bash are available in the development image
# Install npm and bash package managers if missing and ensure /usr/local/bin is in PATH
RUN apt-get update && apt-get install -y --no-install-recommends npm bash && \
    rm -rf /var/lib/apt/lists/* && \
    if [ -x "/usr/local/bin/npm" ]; then echo "npm available at /usr/local/bin/npm"; else ln -s "$(which npm || true)" /usr/local/bin/npm || true; fi && \
    if [ -x "/bin/bash" ]; then echo "bash available at /bin/bash"; fi
ENV PATH="/usr/local/bin:$PATH"

# Copy source code
COPY --chown=whatsapp:nodejs . .

# Create development directories
RUN mkdir -p \
    .wwebjs_auth \
    .wwebjs_cache \
    logs \
    tmp \
    uploads \
    && chown whatsapp:nodejs .wwebjs_auth .wwebjs_cache logs tmp uploads

# Install su-exec to allow privilege drop in entrypoint
RUN true

# Switch to non-root user
USER whatsapp

# Expose application and debug ports
EXPOSE 3000 9229

# Development health check
HEALTHCHECK --interval=30s --timeout=10s --start-period=30s --retries=3 \
    CMD curl -f http://localhost:3000/api/v1/health || exit 1

# Use dumb-init for proper signal handling and our entrypoint to setup mounts
COPY docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
RUN chmod +x /usr/local/bin/docker-entrypoint.sh
ENTRYPOINT ["dumb-init", "--", "/usr/local/bin/docker-entrypoint.sh"]

# Start with ts-node-dev for hot reloading
CMD ["npm", "run", "dev"]

# ============================================================================
# Production Stage - Minimal, secure, optimized runtime
# ============================================================================
FROM base AS production

# Install additional production tools
RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates \
    xvfb \
    tzdata \
    && rm -rf /var/lib/apt/lists/* \
    && update-ca-certificates

# Set production environment variables
ENV NODE_ENV=production \
    # Performance optimizations
    NODE_OPTIONS="--max-old-space-size=2048 --enable-source-maps" \
    # Security settings
    NODE_TLS_REJECT_UNAUTHORIZED=1 \
    # Timezone
    TZ=UTC

# Copy package files (explicit) and install production dependencies only
COPY package.json package-lock.json* ./
# Use npm ci when a lockfile exists; fall back to npm install otherwise so builds succeed without package-lock.json
RUN if [ -f package-lock.json ]; then \
      npm ci --omit=dev --legacy-peer-deps --prefer-offline --no-audit --no-fund; \
    else \
      npm install --omit=dev --legacy-peer-deps --no-audit --no-fund; \
    fi && \
    npm cache clean --force

# Copy built application from builder stage
COPY --from=builder --chown=whatsapp:nodejs /app/dist ./dist
# Copy node_modules from the dependencies stage
COPY --from=dependencies --chown=whatsapp:nodejs /app/node_modules ./node_modules
# Copy OpenAPI specification for Swagger
COPY --from=builder --chown=whatsapp:nodejs /app/docs ./docs

# Create necessary directories with proper permissions
RUN mkdir -p \
    .wwebjs_auth \
    .wwebjs_cache \
    logs \
    tmp \
    uploads \
    && chown whatsapp:nodejs .wwebjs_auth .wwebjs_cache logs tmp uploads \
    && chmod 750 dist

# Security: Set final permissions
RUN chmod -R 550 dist/ && \
    chmod 440 package*.json

# Switch to non-root user for security
USER whatsapp

# Expose application port
EXPOSE 3000

# Healthcheck
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
    CMD curl -fsS http://localhost:3000/api/v1/health || exit 1

# Process management and signal handling
COPY docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
RUN chmod +x /usr/local/bin/docker-entrypoint.sh
ENTRYPOINT ["dumb-init", "--", "/usr/local/bin/docker-entrypoint.sh"]

# Start application
CMD ["node", "--enable-source-maps", "--trace-warnings", "dist/index.js"]

# Metadata and labels
LABEL maintainer="Phiraka Research and Development Team" \
      version="2.1.1" \
      version="2.2.0" \
      description="WhatsApp Private Messaging Service" \
      org.opencontainers.image.title="WhatsApp Private Messaging Service" \
      org.opencontainers.image.description="Multi-stage Docker build for development and production" \
      org.opencontainers.image.version="2.1.1" \
      org.opencontainers.image.version="2.2.0" \
      org.opencontainers.image.vendor="Phiraka" \
      org.opencontainers.image.licenses="MIT"
