/**
 * Application configuration management
 *
 * @fileoverview Centralized configuration management for the WhatsApp
 * Private Messaging Service, including environment variables, database
 * settings, and service configurations.
 */

import { AppConfig, RateLimitConfig, WebhookConfig, WebhookEventType } from '../types/index';
import fs from 'fs';

/**
 * Environment variables interface
 */
interface EnvironmentVariables {
  CORS_ORIGINS?: string | undefined;
  LOG_LEVEL: string;
  MAX_SESSIONS: string;
  MONGO_URI: string;
  MONGO_URI_FILE?: string | undefined;
  NODE_ENV: string;
  PORT: string;
  PUPPETEER_ARGS: string;
  PUPPETEER_HEADLESS: string;
  RATE_LIMIT_HEADER_NAME?: string | undefined;
  RATE_LIMIT_KEY_STRATEGY?: string | undefined;
  RATE_LIMIT_MAX: string;
  RATE_LIMIT_SESSION_FIELD?: string | undefined;
  RATE_LIMIT_TRUST_PROXY?: string | undefined;
  RATE_LIMIT_WINDOW: string;
  RETRY_WORKER_BATCH_SIZE?: string | undefined;
  RETRY_WORKER_ENABLED?: string | undefined;
  RETRY_WORKER_INTERVAL_MS?: string | undefined;
  RETRY_WORKER_JITTER_MS?: string | undefined;
  RETRY_WORKER_MAX_RETRIES?: string | undefined;
  SESSION_TIMEOUT: string;
  WEBHOOK_SECRET: string;
  WEBHOOK_SECRET_FILE?: string | undefined;
  WEBHOOK_URLS: string;
  SENSITIVE_ENABLE?: string | undefined;
  SENSITIVE_REGEX_OTP?: string | undefined;
  SENSITIVE_REGEX_VIDEO_KEY?: string | undefined;
  SENSITIVE_KEYWORDS?: string | undefined;
  SENSITIVE_HASH_ALGO?: string | undefined;
  SENSITIVE_BCRYPT_ROUNDS?: string | undefined;
  SENSITIVE_MASK_STYLE?: string | undefined;
  SENSITIVE_MAX_FRAGMENTS?: string | undefined;
  SENSITIVE_BLOCK_RETRY_CATEGORIES?: string | undefined;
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
    '--window-size=1280,720'
  ],
  puppeteerHeadless: true,
  rateLimitHeaderName: 'x-client-id',
  rateLimitKeyStrategy: 'ip',
  rateLimitMax: 100,
  rateLimitSessionField: 'sessionId',
  rateLimitTrustProxy: true,
  rateLimitWindow: 15 * 60 * 1000, // 15 minutes
  retryWorker: {
    enabled: true,
    intervalMs: 30000,
    batchSize: 20,
    maxRetries: 5,
    jitterMs: 5000
  },
  sessionTimeout: 24 * 60 * 60 * 1000, // 24 hours
  webhookSecret: 'default-webhook-secret',
  sensitivity: {
    enabled: true,
    otpRegex: '\\b\\d{6}\\b',
    videoKeyRegex: '\\b[a-zA-Z0-9]{8,12}\\b',
    keywords: ['otp','verification','code','token','room','meeting','join'],
    hashAlgo: 'bcrypt' as const,
    bcryptRounds: 10,
    maskStyle: 'partial' as const,
    maxFragments: 5,
    blockRetryCategories: ['otp','password']
  }
};

/**
 * Parse environment variables with fallbacks
 */
const parseEnv = (): Partial<EnvironmentVariables> => {
  return {
    CORS_ORIGINS: process.env.CORS_ORIGINS || '',
    LOG_LEVEL: process.env.LOG_LEVEL || DEFAULT_CONFIG.logLevel,
    MAX_SESSIONS: process.env.MAX_SESSIONS || DEFAULT_CONFIG.maxSessions.toString(),
    // Prefer Docker secret file if provided (MONGO_URI_FILE), otherwise environment variable
    MONGO_URI: readSecretFromFile(process.env.MONGODB_URI_FILE) || process.env.MONGODB_URI || DEFAULT_CONFIG.mongoUri,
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
    RETRY_WORKER_BATCH_SIZE: process.env.RETRY_WORKER_BATCH_SIZE,
    RETRY_WORKER_ENABLED: process.env.RETRY_WORKER_ENABLED,
    RETRY_WORKER_INTERVAL_MS: process.env.RETRY_WORKER_INTERVAL_MS,
    RETRY_WORKER_JITTER_MS: process.env.RETRY_WORKER_JITTER_MS,
    RETRY_WORKER_MAX_RETRIES: process.env.RETRY_WORKER_MAX_RETRIES,
    SESSION_TIMEOUT: process.env.SESSION_TIMEOUT || DEFAULT_CONFIG.sessionTimeout.toString(),
    // Prefer Docker secret file for webhook secret
    WEBHOOK_SECRET: readSecretFromFile(process.env.WEBHOOK_SECRET_FILE) || process.env.WEBHOOK_SECRET || DEFAULT_CONFIG.webhookSecret,
    WEBHOOK_URLS: process.env.WEBHOOK_URLS || '',
    SENSITIVE_ENABLE: process.env.SENSITIVE_ENABLE,
    SENSITIVE_REGEX_OTP: process.env.SENSITIVE_REGEX_OTP,
    SENSITIVE_REGEX_VIDEO_KEY: process.env.SENSITIVE_REGEX_VIDEO_KEY,
    SENSITIVE_KEYWORDS: process.env.SENSITIVE_KEYWORDS,
    SENSITIVE_HASH_ALGO: process.env.SENSITIVE_HASH_ALGO,
    SENSITIVE_BCRYPT_ROUNDS: process.env.SENSITIVE_BCRYPT_ROUNDS,
    SENSITIVE_MASK_STYLE: process.env.SENSITIVE_MASK_STYLE,
    SENSITIVE_MAX_FRAGMENTS: process.env.SENSITIVE_MAX_FRAGMENTS,
    SENSITIVE_BLOCK_RETRY_CATEGORIES: process.env.SENSITIVE_BLOCK_RETRY_CATEGORIES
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
const createRateLimitConfig = (max: number, windowMs: number, env: Partial<EnvironmentVariables>): RateLimitConfig => {
  const allowedKeyStrategies = ['ip','header','session','ip+session','header+session'] as const;
  const ksCandidate = env.RATE_LIMIT_KEY_STRATEGY;
  const keyStrategy: RateLimitConfig['keyStrategy'] = (typeof ksCandidate === 'string' && (allowedKeyStrategies as readonly string[]).includes(ksCandidate))
    ? (ksCandidate as RateLimitConfig['keyStrategy'])
    : (DEFAULT_CONFIG.rateLimitKeyStrategy as RateLimitConfig['keyStrategy']);

  return ({
    max,
    windowMs,
    skipSuccessfulRequests: false,
    skipFailedRequests: false,
    keyStrategy,
    headerName: env.RATE_LIMIT_HEADER_NAME || DEFAULT_CONFIG.rateLimitHeaderName,
    trustProxy: (env.RATE_LIMIT_TRUST_PROXY || String(DEFAULT_CONFIG.rateLimitTrustProxy)) === 'true',
    sessionFieldName: env.RATE_LIMIT_SESSION_FIELD || DEFAULT_CONFIG.rateLimitSessionField
  } as unknown) as RateLimitConfig;
};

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
  const puppeteerArgs = env.PUPPETEER_ARGS?.split(',').map((arg: string) => arg.trim()) || DEFAULT_CONFIG.puppeteerArgs;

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
  const allowedKeyStrategies: RateLimitConfig['keyStrategy'][] = ['ip','header','session','ip+session','header+session'];

  const keyStrategyValue = typeof env.RATE_LIMIT_KEY_STRATEGY === 'string' ? env.RATE_LIMIT_KEY_STRATEGY : DEFAULT_CONFIG.rateLimitKeyStrategy;
  const keyStrategy = (allowedKeyStrategies as readonly string[]).includes(keyStrategyValue)
    ? (keyStrategyValue as RateLimitConfig['keyStrategy'])
    : (DEFAULT_CONFIG.rateLimitKeyStrategy as RateLimitConfig['keyStrategy']);

  const rateLimit = createRateLimitConfig(rateLimitMax, rateLimitWindow, { ...env, RATE_LIMIT_KEY_STRATEGY: keyStrategy });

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
    corsOrigins: env.CORS_ORIGINS ? env.CORS_ORIGINS.split(',').map((o: string) => o.trim()).filter((o: string) => o.length) : [],
    retryWorker: {
      enabled: env.RETRY_WORKER_ENABLED ? env.RETRY_WORKER_ENABLED === 'true' : DEFAULT_CONFIG.retryWorker.enabled,
      intervalMs: env.RETRY_WORKER_INTERVAL_MS ? parseInt(env.RETRY_WORKER_INTERVAL_MS, 10) : DEFAULT_CONFIG.retryWorker.intervalMs,
      batchSize: env.RETRY_WORKER_BATCH_SIZE ? parseInt(env.RETRY_WORKER_BATCH_SIZE, 10) : DEFAULT_CONFIG.retryWorker.batchSize,
      maxRetries: env.RETRY_WORKER_MAX_RETRIES ? parseInt(env.RETRY_WORKER_MAX_RETRIES, 10) : DEFAULT_CONFIG.retryWorker.maxRetries,
      jitterMs: env.RETRY_WORKER_JITTER_MS ? parseInt(env.RETRY_WORKER_JITTER_MS, 10) : DEFAULT_CONFIG.retryWorker.jitterMs
    },
    sensitivity: {
      enabled: env.SENSITIVE_ENABLE ? env.SENSITIVE_ENABLE === 'true' : DEFAULT_CONFIG.sensitivity.enabled,
      otpRegex: env.SENSITIVE_REGEX_OTP || DEFAULT_CONFIG.sensitivity.otpRegex,
      videoKeyRegex: env.SENSITIVE_REGEX_VIDEO_KEY || DEFAULT_CONFIG.sensitivity.videoKeyRegex,
      keywords: env.SENSITIVE_KEYWORDS ? env.SENSITIVE_KEYWORDS.split(',').map((k: string) => k.trim()).filter((k: string) => k.length) : DEFAULT_CONFIG.sensitivity.keywords,
      hashAlgo: (env.SENSITIVE_HASH_ALGO as AppConfig['sensitivity']['hashAlgo']) || DEFAULT_CONFIG.sensitivity.hashAlgo,
      bcryptRounds: env.SENSITIVE_BCRYPT_ROUNDS ? parseInt(env.SENSITIVE_BCRYPT_ROUNDS, 10) : DEFAULT_CONFIG.sensitivity.bcryptRounds,
      maskStyle: (env.SENSITIVE_MASK_STYLE as AppConfig['sensitivity']['maskStyle']) || DEFAULT_CONFIG.sensitivity.maskStyle,
      maxFragments: env.SENSITIVE_MAX_FRAGMENTS ? parseInt(env.SENSITIVE_MAX_FRAGMENTS, 10) : DEFAULT_CONFIG.sensitivity.maxFragments,
      blockRetryCategories: env.SENSITIVE_BLOCK_RETRY_CATEGORIES ? env.SENSITIVE_BLOCK_RETRY_CATEGORIES.split(',').map((c: string) => c.trim()) : DEFAULT_CONFIG.sensitivity.blockRetryCategories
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

// Note: process is available as a global in Node.js runtime.

// Helper to read secret from file when *_FILE env is provided (Docker secrets pattern)
const readSecretFromFile = (filePath?: string | undefined): string | undefined => {
  if (!filePath) return undefined;
  try {
    if (fs.existsSync(filePath)) {
      return fs.readFileSync(filePath, 'utf8').trim();
    }
  } catch (err) {
    // ignore and fall back to environment variable
  }
  return undefined;
};
