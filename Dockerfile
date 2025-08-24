# WhatsApp Private Messaging Service - Unified Multi-Stage Dockerfile
# Supports both development and production builds with optimized stages

# ============================================================================
# Base Stage - Common dependencies and setup
# ============================================================================
FROM node:20-alpine AS base

# Build-time flag to include Chromium and heavy browser deps (default false to keep images small)
ARG INCLUDE_CHROME=false

# Install system dependencies required for all environments (minimal by default)
RUN apk add --no-cache \
    # Build tools for native modules
    python3 \
    make \
    g++ \
    # Utilities
    curl \
    wget \
    dumb-init \
    && rm -rf /var/cache/apk/*

# Optionally install Chromium and related libs when INCLUDE_CHROME=true
RUN if [ "${INCLUDE_CHROME}" = "true" ]; then \
      apk add --no-cache chromium nss freetype freetype-dev harfbuzz ttf-freefont udev && \
      echo "Chromium and browser libs installed"; \
    else \
      echo "Chromium not included in this build (INCLUDE_CHROME is false)"; \
    fi

# Configure Puppeteer to use system Chromium when present
ENV PUPPETEER_SKIP_CHROMIUM_DOWNLOAD=true \
    PUPPETEER_EXECUTABLE_PATH=/usr/bin/chromium-browser \
    XDG_CONFIG_HOME=/tmp/.chromium_config \
    XDG_CACHE_HOME=/tmp/.chromium_cache

# Create non-root user for security
RUN addgroup -g 1001 -S nodejs && \
    adduser -S whatsapp -u 1001 -G nodejs && \
    mkdir -p $XDG_CONFIG_HOME $XDG_CACHE_HOME && \
    chown -R whatsapp:nodejs $XDG_CONFIG_HOME $XDG_CACHE_HOME

WORKDIR /app

# Ensure a consistent chromium executable path exists. Some base images provide
# /usr/bin/chromium-browser, others /usr/bin/chromium. Create a symlink from
# one to the other, but only if the target doesn't already exist, to avoid
# creating a circular symlink (which causes spawn ELOOP).
RUN if [ ! -L /usr/bin/chromium-browser ]; then ln -sf /usr/bin/chromium /usr/bin/chromium-browser; fi

# ============================================================================
# Dependencies Stage - Install and cache dependencies
# ============================================================================
FROM base AS dependencies

# Copy package files
COPY package.json package-lock.json* ./

# Install all dependencies (dev + prod for flexibility)
# Use npm install here to allow development updates; production stage will use `npm ci`.
RUN npm install --include=dev --legacy-peer-deps --prefer-offline --no-audit --no-fund && \
    npm cache clean --force

# ============================================================================
# Builder Stage - Build the application
# ============================================================================
FROM dependencies AS builder

# Set build environment
ENV NODE_ENV=production

# Copy source code
COPY . .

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

# Copy source code (set ownership to non-root user to avoid an expensive recursive chown later)
COPY --chown=whatsapp:nodejs . .

# Create development directories (only chown the directories we created; avoid `chown -R /app`)
RUN mkdir -p \
    .wwebjs_auth \
    .wwebjs_cache \
    logs \
    tmp \
    uploads \
    && chown whatsapp:nodejs .wwebjs_auth .wwebjs_cache logs tmp uploads || true

# Install su-exec to allow privilege drop in entrypoint
RUN apk add --no-cache su-exec

# Switch to non-root user
USER whatsapp

# Expose application and debug ports
EXPOSE 3000 9229

# Development health check (simpler for faster feedback)
HEALTHCHECK --interval=30s --timeout=10s --start-period=30s --retries=3 \
    CMD curl -f http://localhost:3000/api/v1/health || exit 1

# Use dumb-init for proper signal handling, and our entrypoint to setup mounts
COPY docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
ENTRYPOINT ["dumb-init", "--", "sh", "/usr/local/bin/docker-entrypoint.sh"]

# Start with ts-node-dev for hot reloading
CMD ["npm", "run", "dev"]

# ============================================================================
# Production Stage - Minimal, secure, optimized runtime
# ============================================================================
FROM base AS production

# Install additional production tools
RUN apk add --no-cache \
    xvfb \
    tzdata \
    su-exec \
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
# Use npm ci in production to install exactly from package-lock.json and avoid modifying it
RUN npm ci --omit=dev --legacy-peer-deps --prefer-offline --no-audit --no-fund && \
    npm cache clean --force && \
    # Ensure node_modules are readable by the non-root app user created in the base stage
    chown -R whatsapp:nodejs node_modules || true

# Copy built application from builder stage
COPY --from=builder --chown=whatsapp:nodejs /app/dist ./dist

# Create necessary directories with proper permissions (avoid global recursive chown)
RUN mkdir -p \
    .wwebjs_auth \
    .wwebjs_cache \
    logs \
    tmp \
    uploads \
    && chown whatsapp:nodejs .wwebjs_auth .wwebjs_cache logs tmp uploads || true \
    && chmod 750 dist || true

# Security: Set final permissions
RUN chmod -R 550 dist/ && \
    chmod -R 550 node_modules/ && \
    chmod 440 package*.json

# Switch to non-root user for security
USER whatsapp

# Expose application port
EXPOSE 3000

# Healthcheck: keep fast and deterministic (simple HTTP probe)
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
    CMD curl -fsS http://localhost:3000/api/v1/health || exit 1

# Process management and signal handling and entrypoint for mount setup
COPY docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
ENTRYPOINT ["dumb-init", "--", "sh", "/usr/local/bin/docker-entrypoint.sh"]

# Start application with enhanced monitoring
CMD ["node", "--enable-source-maps", "--trace-warnings", "dist/index.js"]

# Metadata and labels
LABEL maintainer="Phiraka Research and Development Team" \
      version="2.1.1" \
      description="WhatsApp Private Messaging Service" \
      org.opencontainers.image.title="WhatsApp Private Messaging Service" \
      org.opencontainers.image.description="Multi-stage Docker build for development and production" \
      org.opencontainers.image.version="2.1.1" \
      org.opencontainers.image.vendor="Phiraka" \
      org.opencontainers.image.licenses="MIT"
