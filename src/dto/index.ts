/**
 * Data Transfer Objects (DTOs) for API requests and responses
 * 
 * @fileoverview This file contains all the DTOs used for API communication,
 * including request/response schemas for private messaging operations.
 */

import { 
  SessionStatus, 
  MessageStatus, 
  WebhookEventType, 
  MessageAck 
} from '../types/index';

/**
 * DTO for sending a private message
 */
export interface SendMessageRequestDto {
  /** Recipient WhatsApp ID (e.g., 62812xxxx@c.us) */
  to: string;
  /** Message content */
  text: string;
  /** Session ID to use for sending (optional, uses default if not specified) */
  sessionId?: string;
  /** Correlation ID for tracking */
  correlationId?: string;
  /** Template ID if using a template */
  templateId?: string;
  /** Template variables */
  templateVariables?: Record<string, string>;
}

/**
 * DTO for health check response
 */

/**
 * DTO for creating a new session
 */
export interface CreateSessionRequestDto {
  /** Optional session identifier */
  sessionId?: string;
  /** Webhook URL for this session */
  webhookUrl?: string;
  /** Additional metadata */
  metadata?: Record<string, unknown>;
}

/**
 * DTO for session creation response
 */
export interface CreateSessionResponseDto {
  /** Session identifier */
  sessionId: string;
  /** Current session status */
  status: SessionStatus;
  /** QR code for authentication (if required) */
  qrCode?: string;
  /** Session creation timestamp */
  createdAt: string;
}

/**
 * DTO for session information response
 */
export interface SessionInfoResponseDto {
  /** Session identifier */
  sessionId: string;
  /** Phone number associated with the session */
  phoneNumber?: string;
  /** Current session status */
  status: SessionStatus;
  /** QR code for authentication (if required) */
  qrCode?: string;
  /** Session creation timestamp */
  createdAt: string;
  /** Last activity timestamp */
  lastActivity: string;
  /** Whether the session is currently active */
  isActive: boolean;
  /** Additional metadata */
  metadata?: Record<string, unknown>;
}

/**
 * DTO for listing sessions response
 */
export interface ListSessionsResponseDto {
  /** Array of session information */
  sessions: SessionInfoResponseDto[];
  /** Total number of sessions */
  total: number;
  /** Current page */
  page: number;
  /** Number of items per page */
  limit: number;
}

/**
 * DTO for message history request
 */
export interface GetMessageHistoryRequestDto {
  /** Session ID filter */
  sessionId?: string;
  /** Recipient filter */
  to?: string;
  /** Message status filter */
  status?: MessageStatus;
  /** Start date filter */
  startDate?: string;
  /** End date filter */
  endDate?: string;
  /** Page number */
  page?: number;
  /** Items per page */
  limit?: number;
  /** Sort by field */
  sortBy?: string;
  /** Sort order */
  sortOrder?: 'asc' | 'desc';
}

/**
 * DTO for message information response
 */
export interface MessageInfoResponseDto {
  /** Message identifier */
  messageId: string;
  /** Session ID */
  sessionId: string;
  /** Recipient WhatsApp ID */
  to: string;
  /** Message content */
  text: string;
  /** Message status */
  status: MessageStatus;
  /** Message acknowledgment */
  ack?: MessageAck;
  /** Sent timestamp */
  sentAt: string;
  /** Delivered timestamp */
  deliveredAt?: string;
  /** Read timestamp */
  readAt?: string;
  /** Correlation ID */
  correlationId?: string;
  /** Template ID */
  templateId?: string;
  /** Template variables */
  templateVariables?: Record<string, string>;
  /** Error information */
  error?: {
    code: string;
    message: string;
    timestamp: string;
    retryable: boolean;
  };
}

/**
 * DTO for message history response
 */
export interface GetMessageHistoryResponseDto {
  /** Array of messages */
  messages: MessageInfoResponseDto[];
  /** Total number of messages */
  total: number;
  /** Current page */
  page: number;
  /** Items per page */
  limit: number;
  /** Total pages */
  totalPages: number;
  /** Has next page */
  hasNext: boolean;
  /** Has previous page */
  hasPrevious: boolean;
}

/**
 * DTO for creating a message template
 */
export interface CreateTemplateRequestDto {
  /** Template name */
  name: string;
  /** Template content with variable placeholders */
  content: string;
  /** Template description */
  description?: string;
  /** Template category */
  category: string;
  /** Variable definitions */
  variables: Array<{
    name: string;
    type: 'string' | 'number' | 'date';
    required: boolean;
    description?: string;
    defaultValue?: string;
    pattern?: string;
  }>;
}

/**
 * DTO for template response
 */
export interface TemplateResponseDto {
  /** Template identifier */
  templateId: string;
  /** Template name */
  name: string;
  /** Template content */
  content: string;
  /** Template description */
  description?: string;
  /** Template category */
  category: string;
  /** Variable definitions */
  variables: Array<{
    name: string;
    type: 'string' | 'number' | 'date';
    required: boolean;
    description?: string;
    defaultValue?: string;
    pattern?: string;
  }>;
  /** Whether template is active */
  isActive: boolean;
  /** Creation timestamp */
  createdAt: string;
  /** Last updated timestamp */
  updatedAt: string;
}

/**
 * DTO for updating a template
 */
export interface UpdateTemplateRequestDto {
  /** Template name */
  name?: string;
  /** Template content */
  content?: string;
  /** Template description */
  description?: string;
  /** Template category */
  category?: string;
  /** Variable definitions */
  variables?: Array<{
    name: string;
    type: 'string' | 'number' | 'date';
    required: boolean;
    description?: string;
    defaultValue?: string;
    pattern?: string;
  }>;
  /** Whether template is active */
  isActive?: boolean;
}

/**
 * DTO for webhook event
 */
export interface WebhookEventDto {
  /** Event type */
  type: WebhookEventType;
  /** Event timestamp */
  timestamp: string;
  /** Session ID */
  sessionId: string;
  /** Correlation ID */
  correlationId?: string;
  /** Event data */
  data: Record<string, unknown>;
}
