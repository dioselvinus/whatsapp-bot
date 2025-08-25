# WhatsApp Private Messaging Service - Unified Multi-Stage Dockerfile
# Supports both development and production builds with optimized stages

# ============================================================================
# Base Stage - Common dependencies and setup
# ============================================================================
FROM node:20-alpine AS base

# Build-time flag to include Chromium and heavy browser deps (default false to keep images small)
ARG INCLUDE_CHROME=false

# Configure multiple Alpine mirrors for redundancy
RUN set -eux; \
    # Setup alternative Alpine mirrors for better reliability
    echo "Setting up Alpine repository mirrors..."; \
    cp /etc/apk/repositories /etc/apk/repositories.backup; \
    # Try multiple mirrors in order of preference
    { \
      echo "https://mirror.leaseweb.com/alpine/v3.22/main"; \
      echo "https://mirror.leaseweb.com/alpine/v3.22/community"; \
      echo "https://dl-cdn.alpinelinux.org/alpine/v3.22/main"; \
      echo "https://dl-cdn.alpinelinux.org/alpine/v3.22/community"; \
      echo "https://alpine.global.ssl.fastly.net/alpine/v3.22/main"; \
      echo "https://alpine.global.ssl.fastly.net/alpine/v3.22/community"; \
      echo "https://mirrors.edge.kernel.org/alpine/v3.22/main"; \
      echo "https://mirrors.edge.kernel.org/alpine/v3.22/community"; \
    } > /etc/apk/repositories

# Install system dependencies required for all environments (minimal by default)
RUN set -eux; \
    # Enhanced retry logic with exponential backoff and mirror fallback
    echo "Installing base system dependencies..."; \
    success=false; \
    for attempt in 1 2 3 4 5; do \
      echo "Attempt $attempt of 5..."; \
      if apk update --no-cache && apk add --no-cache build-base python3 curl wget dumb-init; then \
        success=true; \
        break; \
      else \
        echo "Failed attempt $attempt"; \
        if [ $attempt -lt 5 ]; then \
          sleep_time=$((attempt * 3)); \
          echo "Waiting ${sleep_time} seconds before retry..."; \
          sleep $sleep_time; \
          # Try fallback to original repositories on later attempts
          if [ $attempt -ge 3 ]; then \
            echo "Trying fallback repositories..."; \
            cp /etc/apk/repositories.backup /etc/apk/repositories; \
          fi; \
        fi; \
      fi; \
    done; \
    if [ "$success" = "false" ]; then \
      echo "All attempts failed. Package installation unsuccessful."; \
      echo "Final repository configuration:"; \
      cat /etc/apk/repositories; \
      exit 1; \
    fi; \
    rm -rf /var/cache/apk/* /etc/apk/repositories.backup

# Optionally install Chromium and related libs when INCLUDE_CHROME=true
RUN if [ "${INCLUDE_CHROME}" = "true" ]; then \
      echo "Installing Chromium and browser dependencies..."; \
      success=false; \
      for attempt in 1 2 3; do \
        echo "Chromium install attempt $attempt of 3..."; \
        if apk add --no-cache chromium nss freetype freetype-dev harfbuzz ttf-freefont udev; then \
          success=true; \
          echo "Chromium and browser libs installed successfully"; \
          break; \
        else \
          echo "Chromium install failed attempt $attempt"; \
          if [ $attempt -lt 3 ]; then \
            sleep_time=$((attempt * 2)); \
            echo "Waiting ${sleep_time} seconds before retry..."; \
            sleep $sleep_time; \
          fi; \
        fi; \
      done; \
      if [ "$success" = "false" ]; then \
        echo "Chromium installation failed after all retries"; \
        exit 1; \
      fi; \
    else \
      echo "Chromium not included in this build (INCLUDE_CHROME is false)"; \
    fi

# Configure Puppeteer to use system Chromium when present
ENV PUPPETEER_SKIP_CHROMIUM_DOWNLOAD=true \
    PUPPETEER_EXECUTABLE_PATH=/usr/bin/chromium-browser \
    XDG_CONFIG_HOME=/home/whatsapp/.config \
    XDG_CACHE_HOME=/home/whatsapp/.cache

# Create non-root user for security
RUN addgroup -g 1001 -S nodejs && \
    adduser -S whatsapp -u 1001 -G nodejs -h /home/whatsapp && \
    mkdir -p $XDG_CONFIG_HOME $XDG_CACHE_HOME /app && \
    chown -R whatsapp:nodejs $XDG_CONFIG_HOME $XDG_CACHE_HOME /app

WORKDIR /app

# Ensure a consistent chromium executable path exists.
RUN if [ ! -L /usr/bin/chromium-browser ]; then ln -sf /usr/bin/chromium /usr/bin/chromium-browser; fi

# ============================================================================
# Dependencies Stage - Install and cache dependencies
# ============================================================================
FROM base AS dependencies

# Use explicit repositories and install build deps only in this stage
ARG ALPINE_REPO_MAIN=https://dl-cdn.alpinelinux.org/alpine/v3.22/main
ARG ALPINE_REPO_COMMUNITY=https://dl-cdn.alpinelinux.org/alpine/v3.22/community

# Copy package manifests first for proper layer caching
COPY package.json package-lock.json* ./

# Install build dependencies, run npm ci (with unsafe-perm) and then remove build deps
ENV NPM_CONFIG_UNSAFE_PERM=1
RUN set -eux; \
    # Enhanced build deps installation with immediate fallback to working mirror
    echo "Installing Node.js build dependencies..."; \
    success=false; \
    # First, try to use only the working mirror we identified
    echo "Using only working mirror: mirrors.edge.kernel.org"; \
    echo "https://mirrors.edge.kernel.org/alpine/v3.22/main" > /etc/apk/repositories; \
    echo "https://mirrors.edge.kernel.org/alpine/v3.22/community" >> /etc/apk/repositories; \
    for attempt in 1 2 3 4 5; do \
      echo "Build deps install attempt $attempt of 5..."; \
      if apk update --no-cache && apk add --no-cache build-base python3 make g++; then \
        success=true; \
        echo "Build dependencies installed successfully on attempt $attempt"; \
        break; \
      else \
        echo "Build deps install failed attempt $attempt"; \
        if [ $attempt -lt 5 ]; then \
          sleep_time=$((attempt * 2)); \
          echo "Waiting ${sleep_time} seconds before retry..."; \
          sleep $sleep_time; \
          # Clear APK cache and try again
          rm -rf /var/cache/apk/*; \
        fi; \
      fi; \
    done; \
    if [ "$success" = "false" ]; then \
      echo "Build dependencies installation failed after all retries"; \
      echo "Repository status:"; \
      cat /etc/apk/repositories; \
      echo "Available packages:"; \
      apk search build-base 2>/dev/null || echo "Cannot search packages - repository access failed"; \
      exit 1; \
    fi; \
    # If package-lock.json exists prefer npm ci; otherwise fall back to npm install
    if [ -f package-lock.json ]; then \
      echo "package-lock.json found: using npm ci"; \
      for i in 1 2 3; do \
        if npm ci --include=dev --legacy-peer-deps --prefer-offline --no-audit --no-fund --unsafe-perm=true; then \
          npm cache clean --force; \
          break; \
        else \
          echo "npm ci failed (attempt $i), retrying..."; sleep 2; \
          if [ $i -eq 3 ]; then echo "npm ci failed after retries"; exit 1; fi; \
        fi; \
      done; \
    else \
      echo "package-lock.json not found: using npm install"; \
      for i in 1 2 3; do \
        if npm install --include=dev --legacy-peer-deps --prefer-offline --no-audit --no-fund --unsafe-perm=true; then \
          npm cache clean --force; \
          break; \
        else \
          echo "npm install failed (attempt $i), retrying..."; sleep 2; \
          if [ $i -eq 3 ]; then echo "npm install failed after retries"; exit 1; fi; \
        fi; \
      done; \
    fi; \
    # Remove build-time packages to reduce final image when copying node_modules to subsequent stages
    apk del --purge build-base python3 make g++ || true; \
    rm -rf /var/cache/apk/* /root/.npm/_cacache || true

# ============================================================================
# Builder Stage - Build the application
# ============================================================================
FROM dependencies AS builder

# Set build environment
ENV NODE_ENV=production

# Copy source code
COPY --chown=whatsapp:nodejs . .

# Build TypeScript application
RUN NPM_CONFIG_UNSAFE_PERM=1 npm run build --if-present || (echo "npm run build failed; dumping npm debug log (if present)" && ls -la /root/.npm/_logs || true; false) && \
    # Verify build output exists
    if [ -f dist/index.js ]; then echo "Build artifact found: dist/index.js"; else echo "Build artifact dist/index.js not found" && exit 1; fi

# ============================================================================
# Development Stage - Hot reloading and debugging
# ============================================================================
FROM dependencies AS development

# Set development environment
ENV NODE_ENV=development \
    DEBUG=whatsapp:* \
    # Enable debugging
    NODE_OPTIONS="--inspect=0.0.0.0:9229"

# Ensure npm and bash are available in the development image (some alpine variants may not expose them to non-root users)
# Install npm and bash package managers if missing and ensure /usr/local/bin is in PATH
RUN apk add --no-cache npm bash || true && \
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
RUN apk add --no-cache su-exec

# Switch to non-root user
USER whatsapp

# Expose application and debug ports
EXPOSE 3000 9229

# Development health check
HEALTHCHECK --interval=30s --timeout=10s --start-period=30s --retries=3 \
    CMD curl -f http://localhost:3000/api/v1/health || exit 1

# Use dumb-init for proper signal handling and our entrypoint to setup mounts
COPY docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
ENTRYPOINT ["dumb-init", "--", "/usr/local/bin/docker-entrypoint.sh"]

# Start with ts-node-dev for hot reloading
CMD ["npm", "run", "dev"]

# ============================================================================
# Production Stage - Minimal, secure, optimized runtime
# ============================================================================
FROM base AS production

# Install additional production tools
RUN apk add --no-cache \
    ca-certificates \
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
# Use npm ci in production to install exactly from package-lock.json and set unsafe-perm
ENV NPM_CONFIG_UNSAFE_PERM=1
RUN if npm ci --omit=dev --legacy-peer-deps --prefer-offline --no-audit --no-fund --unsafe-perm=true; then \
      npm cache clean --force; \
    else \
      npm install --omit=dev --legacy-peer-deps --prefer-offline --no-audit --no-fund --unsafe-perm=true && npm cache clean --force; \
    fi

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
ENTRYPOINT ["dumb-init", "--", "/usr/local/bin/docker-entrypoint.sh"]

# Start application
CMD ["node", "--enable-source-maps", "--trace-warnings", "dist/index.js"]

# Metadata and labels
LABEL maintainer="Phiraka Research and Development Team" \
      version="2.2.0" \
      description="WhatsApp Private Messaging Service" \
      org.opencontainers.image.title="WhatsApp Private Messaging Service" \
      org.opencontainers.image.description="Multi-stage Docker build for development and production" \
      org.opencontainers.image.version="2.2.0" \
      org.opencontainers.image.vendor="Phiraka" \
      org.opencontainers.image.licenses="MIT"
