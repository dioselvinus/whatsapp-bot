/**
 * Test Fixtures
 * 
 * @fileoverview Common test data and fixtures for consistent testing.
 */

import { v4 as uuidv4 } from 'uuid';
import { 
  SessionStatus, 
  MessageStatus, 
  MessageAck 
} from '../types/index';

import {
  CreateSessionRequestDto,
  SendMessageRequestDto,
  SessionInfoResponseDto,
  MessageInfoResponseDto,
  TemplateResponseDto
} from '../dto/index';

/**
 * Session test fixtures
 */
export const sessionFixtures = {
  validCreateRequest: (): CreateSessionRequestDto => ({
    sessionId: uuidv4(),
    webhookUrl: 'https://example.com/webhook',
    metadata: {
      environment: 'test',
      createdBy: 'test-suite'
    }
  }),

  invalidCreateRequest: (): Partial<CreateSessionRequestDto> => ({
    sessionId: 'invalid-uuid',
    webhookUrl: 'not-a-valid-url'
  }),

  mockSessionData: (): SessionInfoResponseDto => ({
    sessionId: uuidv4(),
    phoneNumber: '+6281234567890',
    status: SessionStatus.READY,
    qrCode: 'data:image/png;base64,mock-qr-code',
    isActive: true,
    metadata: { test: true },
    createdAt: new Date().toISOString(),
    lastActivity: new Date().toISOString()
  })
};

/**
 * Message test fixtures
 */
export const messageFixtures = {
  validSendRequest: (): SendMessageRequestDto => ({
    to: '6281234567890@c.us',
    text: 'Your OTP is: 123456',
    sessionId: uuidv4(),
    correlationId: 'test-correlation-' + Date.now()
  }),

  invalidSendRequest: (): Partial<SendMessageRequestDto> => ({
    to: 'invalid-recipient',
    text: '',
    sessionId: 'invalid-uuid'
  }),

  mockMessageData: (): MessageInfoResponseDto => ({
    messageId: uuidv4(),
    sessionId: uuidv4(),
    to: '6281234567890@c.us',
    text: 'Test message',
    status: MessageStatus.SENT,
    ack: MessageAck.ACK_SERVER,
    sentAt: new Date().toISOString(),
    correlationId: 'test-correlation-' + Date.now()
  }),

  otpMessage: (): Partial<SendMessageRequestDto> => ({
    to: '6281234567890@c.us',
    text: 'Your verification code is: 987654. Valid for 5 minutes.',
    correlationId: 'otp-' + Date.now()
  }),

  notificationMessage: (): Partial<SendMessageRequestDto> => ({
    to: '6281234567890@c.us',
    text: 'Your payment has been processed successfully. Transaction ID: TXN123456',
    correlationId: 'notification-' + Date.now()
  })
};

/**
 * Template test fixtures
 */
export const templateFixtures = {
  otpTemplate: (): TemplateResponseDto => ({
    templateId: uuidv4(),
    name: 'OTP Verification',
    content: 'Your verification code is: {{code}}. Valid for {{duration}} minutes.',
    description: 'Template for OTP verification messages',
    category: 'otp',
    variables: [
      {
        name: 'code',
        type: 'string' as const,
        required: true,
        description: 'The OTP code',
        pattern: '^[0-9]{6}$'
      },
      {
        name: 'duration',
        type: 'number' as const,
        required: true,
        description: 'OTP validity duration in minutes',
        defaultValue: '5'
      }
    ],
    isActive: true,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  })
};

/**
 * API Response test fixtures
 */
export const apiFixtures = {
  successResponse: <T>(data: T): { success: boolean; data: T; correlationId: string; timestamp: string } => ({
    success: true,
    data,
    correlationId: 'test-correlation-' + Date.now(),
    timestamp: new Date().toISOString()
  }),

  errorResponse: (error: string): { success: boolean; error: string; correlationId: string; timestamp: string } => ({
    success: false,
    error,
    correlationId: 'test-correlation-' + Date.now(),
    timestamp: new Date().toISOString()
  }),

  paginatedResponse: <T>(items: T[], page = 1, limit = 20): { success: boolean; data: { messages: T[]; total: number; page: number; limit: number; totalPages: number; hasNext: boolean; hasPrevious: boolean }; correlationId: string; timestamp: string } => ({
    success: true,
    data: {
      messages: items,
      total: items.length,
      page,
      limit,
      totalPages: Math.ceil(items.length / limit),
      hasNext: false,
      hasPrevious: false
    },
    correlationId: 'test-correlation-' + Date.now(),
    timestamp: new Date().toISOString()
  })
};

/**
 * Mock environment variables for testing
 */
export const testEnvironment = {
  NODE_ENV: 'test',
  PORT: '3001',
  MONGODB_URI: 'mongodb://localhost:27017/whatsapp-test',
  WEBHOOK_SECRET: 'test-webhook-secret',
  SESSION_TIMEOUT: '300000',
  MAX_SESSIONS: '10'
};

/**
 * Helper functions for test data generation
 */
export const testHelpers = {
  /**
   * Generate a valid WhatsApp ID
   */
  generateWhatsAppId: (countryCode = '62', phoneNumber?: string): string => {
    const phone = phoneNumber || Math.floor(Math.random() * 1000000000).toString();
    return `${countryCode}${phone}@c.us`;
  },

  /**
   * Generate correlation ID for request tracking
   */
  generateCorrelationId: (): string => {
    return `test-${Date.now()}-${Math.random().toString(36).substring(2, 15)}`;
  },

  /**
   * Create a delay for async testing
   */
  delay: (ms: number): Promise<void> => {
    return new Promise(resolve => setTimeout(resolve, ms));
  },

  /**
   * Generate multiple test messages
   */
  generateMessages: (count: number): MessageInfoResponseDto[] => {
    return Array.from({ length: count }, (_, index) => ({
      ...messageFixtures.mockMessageData(),
      text: `Test message ${index + 1}`,
      sentAt: new Date(Date.now() - (count - index) * 1000).toISOString() // Stagger timestamps
    }));
  }
};
