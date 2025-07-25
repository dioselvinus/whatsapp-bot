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
  NODE_ENV: string;
  PORT: string;
  MONGO_URI: string;
  SESSION_TIMEOUT: string;
  MAX_SESSIONS: string;
  WEBHOOK_SECRET: string;
  WEBHOOK_URLS: string;
  RATE_LIMIT_MAX: string;
  RATE_LIMIT_WINDOW: string;
  LOG_LEVEL: string;
  PUPPETEER_HEADLESS: string;
  PUPPETEER_ARGS: string;
}

/**
 * Default configuration values
 */
const DEFAULT_CONFIG = {
  port: 3000,
  environment: 'development',
  mongoUri: 'mongodb://localhost:27017/whatsapp-messaging',
  sessionTimeout: 24 * 60 * 60 * 1000, // 24 hours
  maxSessions: 10,
  webhookSecret: 'default-webhook-secret',
  rateLimitMax: 100,
  rateLimitWindow: 15 * 60 * 1000, // 15 minutes
  logLevel: 'info',
  puppeteerHeadless: true,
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
    // --- New/Revised args for graphics issues ---
    '--disable-software-rasterizer', // Crucial for your error
    '--disable-features=Vulkan',     // Explicitly disable Vulkan
    '--use-gl=swiftshader',          // Force software rendering via SwiftShader
    '--enable-features=UseOzonePlatform', // Good for modern headless
    '--ozone-platform=headless',        // Good for modern headless
  ]
};

/**
 * Parse environment variables with fallbacks
 */
const parseEnv = (): Partial<EnvironmentVariables> => {
  return {
    NODE_ENV: process.env.NODE_ENV || DEFAULT_CONFIG.environment,
    PORT: process.env.PORT || DEFAULT_CONFIG.port.toString(),
    MONGO_URI: process.env.MONGODB_URI || DEFAULT_CONFIG.mongoUri,
    SESSION_TIMEOUT: process.env.SESSION_TIMEOUT || DEFAULT_CONFIG.sessionTimeout.toString(),
    MAX_SESSIONS: process.env.MAX_SESSIONS || DEFAULT_CONFIG.maxSessions.toString(),
    WEBHOOK_SECRET: process.env.WEBHOOK_SECRET || DEFAULT_CONFIG.webhookSecret,
    WEBHOOK_URLS: process.env.WEBHOOK_URLS || '',
    RATE_LIMIT_MAX: process.env.RATE_LIMIT_MAX || DEFAULT_CONFIG.rateLimitMax.toString(),
    RATE_LIMIT_WINDOW: process.env.RATE_LIMIT_WINDOW || DEFAULT_CONFIG.rateLimitWindow.toString(),
    LOG_LEVEL: process.env.LOG_LEVEL || DEFAULT_CONFIG.logLevel,
    PUPPETEER_HEADLESS: process.env.PUPPETEER_HEADLESS || DEFAULT_CONFIG.puppeteerHeadless.toString(),
    PUPPETEER_ARGS: process.env.PUPPETEER_ARGS || DEFAULT_CONFIG.puppeteerArgs.join(',')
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
const createRateLimitConfig = (max: number, windowMs: number): RateLimitConfig => ({
  max,
  windowMs,
  skipSuccessfulRequests: false,
  skipFailedRequests: false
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
  const rateLimit = createRateLimitConfig(rateLimitMax, rateLimitWindow);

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
    }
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
