/**
 * Application configuration management
 *
 * @fileoverview Centralized configuration management for the WhatsApp
 * Private Messaging Service, including environment variables, database
 * settings, and service configurations.
 */

import { AppConfig, RateLimitConfig, WebhookConfig, WebhookEventType } from '../types/index';

/**
 * Environment variables interface
 */
interface EnvironmentVariables {
  CORS_ORIGINS?: string;
  LOG_LEVEL: string;
  MAX_SESSIONS: string;
  MONGO_URI: string;
  NODE_ENV: string;
  PORT: string;
  PUPPETEER_ARGS: string;
  PUPPETEER_HEADLESS: string;
  RATE_LIMIT_HEADER_NAME?: string;
  RATE_LIMIT_KEY_STRATEGY?: string;
  RATE_LIMIT_MAX: string;
  RATE_LIMIT_SESSION_FIELD?: string;
  RATE_LIMIT_TRUST_PROXY?: string;
  RATE_LIMIT_WINDOW: string;
  SESSION_TIMEOUT: string;
  WEBHOOK_SECRET: string;
  WEBHOOK_URLS: string;
}

/**
 * Default configuration values
 */
const DEFAULT_CONFIG = {
  environment: 'development',
  logLevel: 'info',
  maxSessions: 10,
  mongoUri: 'mongodb://localhost:27017/whatsapp-messaging',
  port: 3000,
  puppeteerArgs: [
    '--no-sandbox',
    '--disable-setuid-sandbox',
    '--disable-dev-shm-usage', // Essential
    '--disable-accelerated-2d-canvas',
    '--no-first-run',
    '--no-zygote',
    '--single-process', // Keep this for now, helps simplify environment
    '--disable-gpu',
    '--disable-crash-reporter',
    '--disable-software-rasterizer', // Crucial for your error
    '--disable-features=Vulkan',     // Explicitly disable Vulkan
    '--use-gl=swiftshader',          // Force software rendering via SwiftShader
    '--enable-features=UseOzonePlatform', // Good for modern headless
    '--ozone-platform=headless',        // Good for modern headless
  ],
  puppeteerHeadless: true,
  rateLimitHeaderName: 'x-api-key',
  rateLimitKeyStrategy: 'ip',
  rateLimitMax: 100,
  rateLimitSessionField: 'sessionId',
  rateLimitTrustProxy: true,
  rateLimitWindow: 15 * 60 * 1000, // 15 minutes
  sessionTimeout: 24 * 60 * 60 * 1000, // 24 hours
  webhookSecret: 'default-webhook-secret'
};

/**
 * Parse environment variables with fallbacks
 */
const parseEnv = (): Partial<EnvironmentVariables> => {
  return {
    CORS_ORIGINS: process.env.CORS_ORIGINS || '',
    LOG_LEVEL: process.env.LOG_LEVEL || DEFAULT_CONFIG.logLevel,
    MAX_SESSIONS: process.env.MAX_SESSIONS || DEFAULT_CONFIG.maxSessions.toString(),
    MONGO_URI: process.env.MONGODB_URI || DEFAULT_CONFIG.mongoUri,
    NODE_ENV: process.env.NODE_ENV || DEFAULT_CONFIG.environment,
    PORT: process.env.PORT || DEFAULT_CONFIG.port.toString(),
    PUPPETEER_ARGS: process.env.PUPPETEER_ARGS || DEFAULT_CONFIG.puppeteerArgs.join(','),
    PUPPETEER_HEADLESS: process.env.PUPPETEER_HEADLESS || DEFAULT_CONFIG.puppeteerHeadless.toString(),
    RATE_LIMIT_HEADER_NAME: process.env.RATE_LIMIT_HEADER_NAME || DEFAULT_CONFIG.rateLimitHeaderName,
    RATE_LIMIT_KEY_STRATEGY: process.env.RATE_LIMIT_KEY_STRATEGY || DEFAULT_CONFIG.rateLimitKeyStrategy,
    RATE_LIMIT_MAX: process.env.RATE_LIMIT_MAX || DEFAULT_CONFIG.rateLimitMax.toString(),
    RATE_LIMIT_SESSION_FIELD: process.env.RATE_LIMIT_SESSION_FIELD || DEFAULT_CONFIG.rateLimitSessionField,
    RATE_LIMIT_TRUST_PROXY: process.env.RATE_LIMIT_TRUST_PROXY || String(DEFAULT_CONFIG.rateLimitTrustProxy),
    RATE_LIMIT_WINDOW: process.env.RATE_LIMIT_WINDOW || DEFAULT_CONFIG.rateLimitWindow.toString(),
    SESSION_TIMEOUT: process.env.SESSION_TIMEOUT || DEFAULT_CONFIG.sessionTimeout.toString(),
    WEBHOOK_SECRET: process.env.WEBHOOK_SECRET || DEFAULT_CONFIG.webhookSecret,
    WEBHOOK_URLS: process.env.WEBHOOK_URLS || ''
  };
};

/**
 * Parse webhook configurations from environment
 */
const parseWebhookConfigs = (webhookUrls: string, webhookSecret: string): WebhookConfig[] => {
  if (!webhookUrls.trim()) {
    return [];
  }

  return webhookUrls.split(',').map(url => ({
    url: url.trim(),
    secret: webhookSecret,
    events: [
      WebhookEventType.MESSAGE_SENT,
      WebhookEventType.MESSAGE_DELIVERED,
      WebhookEventType.MESSAGE_READ,
      WebhookEventType.MESSAGE_FAILED,
      WebhookEventType.MESSAGE_RECEIVED,
      WebhookEventType.SESSION_READY,
      WebhookEventType.SESSION_DISCONNECTED,
      WebhookEventType.SESSION_AUTH_FAILURE,
      WebhookEventType.SESSION_QR_RECEIVED
    ],
    isActive: true,
    maxRetries: 3,
    retryDelay: 1000
  }));
};

/**
 * Create rate limiting configuration
 */
const createRateLimitConfig = (max: number, windowMs: number, env: Partial<EnvironmentVariables>): RateLimitConfig => ({
  max,
  windowMs,
  skipSuccessfulRequests: false,
  skipFailedRequests: false,
  keyStrategy: (env.RATE_LIMIT_KEY_STRATEGY as any) || DEFAULT_CONFIG.rateLimitKeyStrategy,
  headerName: env.RATE_LIMIT_HEADER_NAME || DEFAULT_CONFIG.rateLimitHeaderName,
  trustProxy: (env.RATE_LIMIT_TRUST_PROXY || String(DEFAULT_CONFIG.rateLimitTrustProxy)) === 'true',
  sessionFieldName: env.RATE_LIMIT_SESSION_FIELD || DEFAULT_CONFIG.rateLimitSessionField
});

/**
 * Load and validate application configuration
 */
const loadConfig = (): AppConfig => {
  const env = parseEnv();

  // Validate required environment variables
  if (!env.NODE_ENV || !env.PORT || !env.MONGO_URI) {
    throw new Error('Missing required environment variables: NODE_ENV, PORT, MONGO_URI');
  }

  const port = parseInt(env.PORT, 10);
  const sessionTimeout = parseInt(env.SESSION_TIMEOUT || '0', 10);
  const maxSessions = parseInt(env.MAX_SESSIONS || '0', 10);
  const rateLimitMax = parseInt(env.RATE_LIMIT_MAX || '0', 10);
  const rateLimitWindow = parseInt(env.RATE_LIMIT_WINDOW || '0', 10);
  const puppeteerHeadless = env.PUPPETEER_HEADLESS?.toLowerCase() === 'true';
  const puppeteerArgs = env.PUPPETEER_ARGS?.split(',').map(arg => arg.trim()) || DEFAULT_CONFIG.puppeteerArgs;

  // Validate numeric values
  if (isNaN(port) || port <= 0 || port > 65535) {
    throw new Error('Invalid PORT value. Must be a number between 1 and 65535');
  }

  if (isNaN(sessionTimeout) || sessionTimeout <= 0) {
    throw new Error('Invalid SESSION_TIMEOUT value. Must be a positive number');
  }

  if (isNaN(maxSessions) || maxSessions <= 0) {
    throw new Error('Invalid MAX_SESSIONS value. Must be a positive number');
  }

  if (isNaN(rateLimitMax) || rateLimitMax <= 0) {
    throw new Error('Invalid RATE_LIMIT_MAX value. Must be a positive number');
  }

  if (isNaN(rateLimitWindow) || rateLimitWindow <= 0) {
    throw new Error('Invalid RATE_LIMIT_WINDOW value. Must be a positive number');
  }

  const webhooks = parseWebhookConfigs(env.WEBHOOK_URLS || '', env.WEBHOOK_SECRET || '');
  const rateLimit = createRateLimitConfig(rateLimitMax, rateLimitWindow, env);

  return {
    port,
    environment: env.NODE_ENV,
    mongoUri: env.MONGO_URI,
    webhooks,
    rateLimit,
    sessionTimeout,
    maxSessions,
    puppeteer: {
      headless: puppeteerHeadless,
      args: puppeteerArgs
    },
    corsOrigins: env.CORS_ORIGINS ? env.CORS_ORIGINS.split(',').map(o => o.trim()).filter(o => o.length) : []
  };
};

/**
 * Get current configuration instance
 */
let configInstance: AppConfig | null = null;

export const getConfig = (): AppConfig => {
  if (!configInstance) {
    configInstance = loadConfig();
  }
  return configInstance;
};

/**
 * Check if the application is running in development mode
 */
export const isDevelopment = (): boolean => {
  return getConfig().environment === 'development';
};

// Note: process is available as a global in Node.js runtime.
