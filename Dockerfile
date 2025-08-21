# WhatsApp Private Messaging Service - Unified Multi-Stage Dockerfile
# Supports both development and production builds with optimized stages

# ============================================================================
# Base Stage - Common dependencies and setup
# ============================================================================
FROM node:20-alpine AS base

# Install system dependencies required for all environments
RUN apk add --no-cache \
    # Puppeteer/WhatsApp dependencies
    chromium \
    nss \
    freetype \
    freetype-dev \
    harfbuzz \
    ca-certificates \
    ttf-freefont \
    udev \
    # Build tools for native modules
    python3 \
    make \
    g++ \
    # Utilities
    curl \
    wget \
    dumb-init \
    && rm -rf /var/cache/apk/*

# Configure Puppeteer to use system Chromium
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

# ============================================================================
# Dependencies Stage - Install and cache dependencies
# ============================================================================
FROM base AS dependencies

# Copy package files
COPY package*.json ./

# Install all dependencies (dev + prod for flexibility)
RUN npm ci --include=dev --legacy-peer-deps && \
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

# Copy source code
COPY . .

# Create development directories
RUN mkdir -p \
    .wwebjs_auth \
    .wwebjs_cache \
    logs \
    tmp \
    uploads \
    && chown -R whatsapp:nodejs /app

# Switch to non-root user
USER whatsapp

# Expose application and debug ports
EXPOSE 3000 9229

# Development health check (simpler for faster feedback)
HEALTHCHECK --interval=30s --timeout=10s --start-period=30s --retries=3 \
    CMD curl -f http://localhost:3000/api/v1/health || exit 1

# Use dumb-init for proper signal handling
ENTRYPOINT ["dumb-init", "--"]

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
    && update-ca-certificates

# Set production environment variables
ENV NODE_ENV=production \
    # Performance optimizations
    NODE_OPTIONS="--max-old-space-size=2048 --enable-source-maps" \
    # Security settings
    NODE_TLS_REJECT_UNAUTHORIZED=1 \
    # Timezone
    TZ=UTC

# Copy package files and install production dependencies only
COPY package*.json ./
RUN npm ci --omit=dev --legacy-peer-deps && \
    npm cache clean --force

# Copy built application from builder stage
COPY --from=builder --chown=whatsapp:nodejs /app/dist ./dist

# Create necessary directories with proper permissions
RUN mkdir -p \
    .wwebjs_auth \
    .wwebjs_cache \
    logs \
    tmp \
    uploads \
    && chown -R whatsapp:nodejs /app \
    && chmod -R 750 /app

# Security: Set final permissions
RUN chmod -R 550 dist/ && \
    chmod -R 550 node_modules/ && \
    chmod 440 package*.json

# Switch to non-root user for security
USER whatsapp

# Expose application port
EXPOSE 3000

# Enhanced health check with comprehensive validation
HEALTHCHECK --interval=30s --timeout=15s --start-period=60s --retries=3 \
    CMD curl -f http://localhost:3000/api/v1/health || \
        node -e " \
        const http = require('http'); \
        const options = { \
            hostname: 'localhost', \
            port: 3000, \
            path: '/health', \
            method: 'GET', \
            timeout: 10000 \
        }; \
        const req = http.request(options, (res) => { \
            let data = ''; \
            res.on('data', chunk => data += chunk); \
            res.on('end', () => { \
                try { \
                    const health = JSON.parse(data); \
                    if (res.statusCode === 200 && health.success) { \
                        process.exit(0); \
                    } else { \
                        console.error('Health check failed:', health); \
                        process.exit(1); \
                    } \
                } catch (e) { \
                    console.error('Health check response parse error:', e); \
                    process.exit(1); \
                } \
            }); \
        }); \
        req.on('error', (e) => { \
            console.error('Health check request error:', e); \
            process.exit(1); \
        }); \
        req.end();"

# Process management and signal handling
ENTRYPOINT ["dumb-init", "--"]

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
