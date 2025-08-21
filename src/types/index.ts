/**
 * Core types and interfaces for WhatsApp Private Messaging Service
 * 
 * @fileoverview This file contains all the essential type definitions
 * for the private messaging functionality, session management, and
 * webhook events specifically focused on 1:1 messaging.
 */

import { Request } from 'express';

/**
 * Extended Express Request interface with correlation ID
 * Provide unknown types for body, query and params to avoid 'any' usage
 */
export type RequestWithCorrelation = Request & { correlationId?: string };

/**
 * MongoDB filter options for message queries
 */
export interface MessageFilters {
  sessionId?: string;
  to?: string;
  status?: string;
  sentAt?: {
    $gte?: Date;
    $lte?: Date;
  };
}

/**
 * MongoDB sort options
 */
export interface SortOptions {
  [key: string]: 1 | -1;
}

/**
 * Date filter for MongoDB queries
 */
export interface DateFilter {
  $gte?: Date;
  $lte?: Date;
}

/**
 * MongoDB aggregation match stage
 */
export interface MatchStage {
  sessionId?: string;
  sentAt?: DateFilter;
}

/**
 * Query parameters for message history endpoint
 */
export interface MessageHistoryQuery {
  sessionId?: string;
  to?: string;
  status?: string;
  startDate?: string;
  endDate?: string;
  page?: string;
  limit?: string;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
}

/**
 * Query parameters for sessions endpoint
 */
export interface SessionsQuery {
  status?: string;
  isActive?: string;
  page?: string;
  limit?: string;
}

/**
 * MongoDB filter options for session queries
 */
export interface SessionFilters {
  status?: string;
  isActive?: boolean;
}

/**
 * MongoDB aggregation pipeline stage
 */
export interface PipelineStage {
  $match?: MatchStage;
  $group?: Record<string, unknown>;
  $project?: Record<string, unknown>;
  $sort?: SortOptions;
  $limit?: number;
  $skip?: number;
}

/**
 * Represents the status of a WhatsApp session
 */
export enum SessionStatus {
  INITIALIZING = 'initializing',
  QR_SCAN_REQUIRED = 'qr_scan_required',
  AUTHENTICATING = 'authenticating',
  AUTHENTICATED = 'authenticated',
  READY = 'ready',
  DISCONNECTED = 'disconnected',
  FAILED = 'failed'
}

/**
 * Represents the acknowledgment status from WhatsApp
 */
export enum MessageAck {
  ACK_ERROR = -1,
  ACK_PENDING = 0,
  ACK_SERVER = 1,
  ACK_DEVICE = 2,
  ACK_READ = 3,
  ACK_PLAYED = 4
}

/**
 * Represents the status of a message
 */
export enum MessageStatus {
  PENDING = 'pending',
  SENT = 'sent',
  DELIVERED = 'delivered',
  READ = 'read',
  FAILED = 'failed'
}

/**
 * WhatsApp session information
 */
export interface SessionInfo {
  /** Unique session identifier */
  sessionId: string;
  /** Phone number associated with the session */
  phoneNumber?: string;
  /** Current session status */
  status: SessionStatus;
  /** QR code for authentication (if required) */
  qrCode?: string;
  /** Session creation timestamp */
  createdAt: Date;
  /** Last activity timestamp */
  lastActivity: Date;
  /** Whether the session is currently active */
  isActive: boolean;
  /** Additional metadata */
  metadata?: Record<string, unknown>;
  /** Optional per-session webhook configuration (URL) */
  webhookUrl?: string;
  /** Optional per-session webhook events */
  webhookEvents?: string[];
}

/**
 * Private message data structure
 */
export interface PrivateMessage {
  /** Unique message identifier */
  messageId: string;
  /** Session ID that sent the message */
  sessionId: string;
  /** Recipient WhatsApp ID (e.g., 62812xxxx@c.us) */
  to: string;
  /** Message content */
  text: string;
  /** Message status */
  status: MessageStatus;
  /** Message acknowledgment from WhatsApp */
  ack?: MessageAck;
  /** Timestamp when message was sent */
  sentAt: Date;
  /** Timestamp when message was delivered */
  deliveredAt?: Date;
  /** Timestamp when message was read */
  readAt?: Date;
  /** Correlation ID for tracking */
  correlationId?: string;
  /** Template ID if message was sent using a template */
  templateId?: string;
  /** Variables used in template substitution */
  templateVariables?: Record<string, string>;
  /** Error information if message failed */
  error?: MessageError;
  /** Number of retries attempted */
  retryCount?: number;
  /** Reference to original message for retries */
  parentMessageId?: string;
  /** Timestamp of last retry attempt */
  lastRetryAt?: Date;
  /** Whether message contains sensitive redacted data */
  isSensitive?: boolean;
  /** Top-level category if single primary sensitive fragment */
  sensitiveCategory?: string;
  /** Masked/redacted text returned to clients */
  maskedText?: string;
  /** Protected fragments metadata (not exposed externally unless privileged) */
  protectedFragments?: ProtectedFragment[];
}

/**
 * Message error information
 */
export interface MessageError {
  /** Error code */
  code: string;
  /** Error message */
  message: string;
  /** Timestamp when error occurred */
  timestamp: Date;
  /** Whether the error is retryable */
  retryable: boolean;
}

/**
 * Webhook event types for private messaging
 */
export enum WebhookEventType {
  MESSAGE_SENT = 'message.sent',
  MESSAGE_DELIVERED = 'message.delivered',
  MESSAGE_READ = 'message.read',
  MESSAGE_FAILED = 'message.failed',
  MESSAGE_RECEIVED = 'message.received',
  SESSION_READY = 'session.ready',
  SESSION_DISCONNECTED = 'session.disconnected',
  SESSION_AUTH_FAILURE = 'session.auth_failure',
  SESSION_QR_RECEIVED = 'session.qr_received'
}

/**
 * Base webhook event structure
 */
export interface WebhookEvent {
  /** Event type */
  type: WebhookEventType;
  /** Event timestamp */
  timestamp: Date;
  /** Session ID associated with the event */
  sessionId: string;
  /** Event correlation ID */
  correlationId?: string;
  /** Event-specific data */
  data: Record<string, unknown>;
}

/**
 * Message-related webhook event
 */
export interface MessageWebhookEvent extends WebhookEvent {
  data: {
    messageId: string;
    to: string;
    text: string;
    status: MessageStatus;
    ack?: MessageAck;
    error?: MessageError;
  };
}

/**
 * Session-related webhook event
 */
export interface SessionWebhookEvent extends WebhookEvent {
  data: {
    status: SessionStatus;
    phoneNumber?: string;
    qrCode?: string;
    error?: string;
  };
}

/**
 * Message template for OTP and notifications
 */
export interface MessageTemplate {
  /** Unique template identifier */
  templateId: string;
  /** Template name */
  name: string;
  /** Template content with variable placeholders */
  content: string;
  /** Template description */
  description?: string;
  /** Template category (e.g., 'otp', 'notification') */
  category: string;
  /** Variable definitions */
  variables: TemplateVariable[];
  /** Whether template is active */
  isActive: boolean;
  /** Creation timestamp */
  createdAt: Date;
  /** Last updated timestamp */
  updatedAt: Date;
}

/**
 * Template variable definition
 */
export interface TemplateVariable {
  /** Variable name */
  name: string;
  /** Variable type */
  type: 'string' | 'number' | 'date';
  /** Whether variable is required */
  required: boolean;
  /** Variable description */
  description?: string;
  /** Default value */
  defaultValue?: string;
  /** Validation pattern (regex) */
  pattern?: string;
}

/**
 * Rate limiting configuration
 */
export interface RateLimitConfig {
  /** Maximum number of requests */
  max: number;
  /** Time window in milliseconds */
  windowMs: number;
  /** Skip successful requests */
  skipSuccessfulRequests: boolean;
  /** Skip failed requests */
  skipFailedRequests: boolean;
  /** Strategy for generating rate limit key */
  keyStrategy?: 'ip' | 'header' | 'session' | 'ip+session' | 'header+session';
  /** Header name to read client identifier from (when using 'header' or composite strategies) */
  headerName?: string;
  /** Whether to trust proxy headers (needed when running behind reverse proxy) */
  trustProxy?: boolean;
  /** Session field name to extract (body/query/params) when using session strategies */
  sessionFieldName?: string; // defaults to sessionId
}

/**
 * Webhook configuration
 */
export interface WebhookConfig {
  /** Webhook URL */
  url: string;
  /** Secret for webhook signature verification */
  secret?: string;
  /** Events to subscribe to */
  events: WebhookEventType[];
  /** Whether webhook is active */
  isActive: boolean;
  /** Maximum retry attempts */
  maxRetries: number;
  /** Retry delay in milliseconds */
  retryDelay: number;
  /** Optional PEM formatted CA to trust for this webhook */
  caPem?: string;
  /** If true, skip TLS certificate verification for this webhook */
  sslSkipVerify?: boolean;
}

/**
 * Contact information from WhatsApp
 */
export interface ContactInfo {
  /** WhatsApp ID */
  id: string;
  /** Contact name */
  name?: string;
  /** Phone number */
  number: string;
  /** Whether contact is business */
  isBusiness: boolean;
  /** Profile picture URL */
  profilePicUrl?: string;
}

/**
 * Protected fragment metadata for sensitive data handling
 */
export interface ProtectedFragment {
  originalType: string; // category e.g., otp, video_key, access_token
  placeholder: string; // placeholder used in stored text
  hash?: string; // hashed value when using hashing
  // future: cipher?: string;
  algo?: 'bcrypt';
  createdAt: Date;
}

/**
 * Application configuration
 */
export interface AppConfig {
  /** Server port */
  port: number;
  /** Environment (development, production, test) */
  environment: string;
  /** MongoDB connection string */
  mongoUri: string;
  /** Webhook configurations */
  webhooks: WebhookConfig[];
  /** Rate limiting configuration */
  rateLimit: RateLimitConfig;
  /** Session timeout in milliseconds */
  sessionTimeout: number;
  /** Maximum concurrent sessions */
  maxSessions: number;
  /** Puppeteer configuration for headless browser */
  puppeteer: {
    headless: boolean;
    args: string[];
  };
  /** Allowed CORS origins (empty array => allow all in non-production) */
  corsOrigins: string[];
  /** Background retry worker configuration */
  retryWorker: {
    enabled: boolean;
    intervalMs: number;
    batchSize: number;
    maxRetries: number;
    jitterMs: number;
  };
  /** Sensitivity / data protection configuration */
  sensitivity: {
    enabled: boolean;
    otpRegex: string;
    videoKeyRegex: string;
    keywords: string[];
    hashAlgo: 'bcrypt';
    bcryptRounds: number;
    maskStyle: 'partial' | 'full';
    maxFragments: number;
    blockRetryCategories: string[];
  };
}

/**
 * API Response wrapper
 */
export interface ApiResponse<T = unknown> {
  /** Whether the request was successful */
  success: boolean;
  /** Response data */
  data?: T;
  /** Error message */
  error?: string;
  /** Error code */
  errorCode?: string;
  /** Request correlation ID */
  correlationId?: string | undefined;
  /** Response timestamp */
  timestamp: Date;
}

/**
 * Pagination parameters
 */
export interface PaginationParams {
  /** Page number (1-based) */
  page: number;
  /** Number of items per page */
  limit: number;
  /** Sort field */
  sortBy?: string;
  /** Sort order */
  sortOrder?: 'asc' | 'desc';
}

/**
 * Paginated response
 */
export interface PaginatedResponse<T> {
  /** Array of items */
  items: T[];
  /** Total number of items */
  total: number;
  /** Current page */
  page: number;
  /** Number of items per page */
  limit: number;
  /** Total number of pages */
  totalPages: number;
  /** Whether there are more pages */
  hasNext: boolean;
  /** Whether there are previous pages */
  hasPrevious: boolean;
}
