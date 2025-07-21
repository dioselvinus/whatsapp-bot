/**
 * Unit Tests - Request/Response Types and Validation
 * 
 * @fileoverview Comprehensive unit tests for type definitions and API contracts
 */

import {
  SessionStatus,
  MessageStatus,
  MessageAck,
  WebhookEventType,
  SessionInfo,
  PrivateMessage,
  MessageTemplate,
  MessageWebhookEvent,
  SessionWebhookEvent,
  ContactInfo,
  PaginationParams,
  ApiResponse,
  PaginatedResponse
} from '../../types/index';

describe('Type Definitions and API Contracts', () => {
  describe('Enum Values', () => {
    it('should have correct SessionStatus values', () => {
      expect(SessionStatus.INITIALIZING).toBe('initializing');
      expect(SessionStatus.QR_SCAN_REQUIRED).toBe('qr_scan_required');
      expect(SessionStatus.AUTHENTICATING).toBe('authenticating');
      expect(SessionStatus.AUTHENTICATED).toBe('authenticated');
      expect(SessionStatus.READY).toBe('ready');
      expect(SessionStatus.DISCONNECTED).toBe('disconnected');
      expect(SessionStatus.FAILED).toBe('failed');
    });

    it('should have correct MessageStatus values', () => {
      expect(MessageStatus.PENDING).toBe('pending');
      expect(MessageStatus.SENT).toBe('sent');
      expect(MessageStatus.DELIVERED).toBe('delivered');
      expect(MessageStatus.READ).toBe('read');
      expect(MessageStatus.FAILED).toBe('failed');
    });

    it('should have correct MessageAck values', () => {
      expect(MessageAck.ACK_ERROR).toBe(-1);
      expect(MessageAck.ACK_PENDING).toBe(0);
      expect(MessageAck.ACK_SERVER).toBe(1);
      expect(MessageAck.ACK_DEVICE).toBe(2);
      expect(MessageAck.ACK_READ).toBe(3);
      expect(MessageAck.ACK_PLAYED).toBe(4);
    });

    it('should have correct WebhookEventType values', () => {
      expect(WebhookEventType.MESSAGE_SENT).toBe('message.sent');
      expect(WebhookEventType.MESSAGE_DELIVERED).toBe('message.delivered');
      expect(WebhookEventType.MESSAGE_READ).toBe('message.read');
      expect(WebhookEventType.MESSAGE_FAILED).toBe('message.failed');
      expect(WebhookEventType.SESSION_READY).toBe('session.ready');
      expect(WebhookEventType.SESSION_DISCONNECTED).toBe('session.disconnected');
    });
  });

  describe('SessionInfo Interface', () => {
    it('should create valid session info', () => {
      const sessionInfo: SessionInfo = {
        sessionId: 'test-session-123',
        status: SessionStatus.READY,
        createdAt: new Date('2025-07-16T12:00:00.000Z'),
        lastActivity: new Date('2025-07-16T12:30:00.000Z'),
        phoneNumber: '6281234567890',
        isActive: true
      };

      expect(sessionInfo.sessionId).toBe('test-session-123');
      expect(sessionInfo.status).toBe(SessionStatus.READY);
      expect(sessionInfo.qrCode).toBeUndefined();
      expect(sessionInfo.isActive).toBe(true);
      expect(sessionInfo.phoneNumber).toBe('6281234567890');
    });

    it('should handle session with QR code', () => {
      const sessionInfo: SessionInfo = {
        sessionId: 'qr-session-456',
        status: SessionStatus.QR_SCAN_REQUIRED,
        qrCode: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAA...',
        createdAt: new Date(),
        lastActivity: new Date(),
        isActive: true
      };

      expect(sessionInfo.status).toBe(SessionStatus.QR_SCAN_REQUIRED);
      expect(sessionInfo.qrCode).toContain('data:image/png');
      expect(sessionInfo.phoneNumber).toBeUndefined();
      expect(sessionInfo.isActive).toBe(true);
    });
  });

  describe('PrivateMessage Interface', () => {
    it('should create valid private message', () => {
      const message: PrivateMessage = {
        messageId: 'msg-123',
        sessionId: 'session-456',
        to: '6287654321098@c.us',
        text: 'Hello, this is a private message!',
        sentAt: new Date('2025-07-16T12:00:00.000Z'),
        status: MessageStatus.SENT,
        ack: MessageAck.ACK_SERVER,
        correlationId: 'corr-789'
      };

      expect(message.messageId).toBe('msg-123');
      expect(message.to).toBe('6287654321098@c.us');
      expect(message.text).toBe('Hello, this is a private message!');
      expect(message.status).toBe(MessageStatus.SENT);
      expect(message.ack).toBe(MessageAck.ACK_SERVER);
    });

    it('should handle template message', () => {
      const message: PrivateMessage = {
        messageId: 'tmpl-msg-123',
        sessionId: 'session-456',
        to: '6287654321098@c.us',
        text: 'Hello John, your order ORD-123 is ready!',
        sentAt: new Date(),
        status: MessageStatus.SENT,
        ack: MessageAck.ACK_DEVICE,
        correlationId: 'corr-template-789',
        templateId: 'order-ready-template',
        templateVariables: {
          customerName: 'John',
          orderId: 'ORD-123'
        }
      };

      expect(message.templateId).toBe('order-ready-template');
      expect(message.templateVariables?.customerName).toBe('John');
      expect(message.templateVariables?.orderId).toBe('ORD-123');
    });

    it('should handle failed message', () => {
      const message: PrivateMessage = {
        messageId: 'failed-msg-123',
        sessionId: 'session-456',
        to: '6287654321098@c.us',
        text: 'This message failed to send',
        sentAt: new Date(),
        status: MessageStatus.FAILED,
        ack: MessageAck.ACK_ERROR,
        correlationId: 'corr-failed-789',
        error: {
          code: 'RATE_LIMITED',
          message: 'Message rate limit exceeded',
          timestamp: new Date(),
          retryable: true
        }
      };

      expect(message.status).toBe(MessageStatus.FAILED);
      expect(message.ack).toBe(MessageAck.ACK_ERROR);
      expect(message.error?.code).toBe('RATE_LIMITED');
      expect(message.error?.retryable).toBe(true);
    });
  });

  describe('MessageTemplate Interface', () => {
    it('should create valid message template', () => {
      const template: MessageTemplate = {
        templateId: 'welcome-template',
        name: 'Welcome Message',
        content: 'Welcome {{customerName}}! Your account has been created successfully.',
        variables: [
          {
            name: 'customerName',
            type: 'string',
            required: true,
            description: 'The customer name'
          }
        ],
        category: 'onboarding',
        isActive: true,
        createdAt: new Date('2025-07-16T12:00:00.000Z'),
        updatedAt: new Date('2025-07-16T12:00:00.000Z')
      };

      expect(template.templateId).toBe('welcome-template');
      expect(template.name).toBe('Welcome Message');
      expect(template.content).toContain('{{customerName}}');
      expect(template.variables).toHaveLength(1);
      expect(template.variables[0].name).toBe('customerName');
      expect(template.variables[0].required).toBe(true);
      expect(template.isActive).toBe(true);
    });

    it('should handle template with multiple variables', () => {
      const template: MessageTemplate = {
        templateId: 'order-confirmation',
        name: 'Order Confirmation',
        content: 'Hi {{customerName}}, your order {{orderId}} for ${{amount}} is confirmed for delivery on {{deliveryDate}}.',
        variables: [
          { name: 'customerName', type: 'string', required: true },
          { name: 'orderId', type: 'string', required: true },
          { name: 'amount', type: 'number', required: true },
          { name: 'deliveryDate', type: 'date', required: false, defaultValue: 'TBD' }
        ],
        category: 'orders',
        isActive: true,
        createdAt: new Date(),
        updatedAt: new Date()
      };

      expect(template.variables).toHaveLength(4);
      expect(template.variables.filter(v => v.required)).toHaveLength(3);
      expect(template.variables.find(v => v.name === 'deliveryDate')?.defaultValue).toBe('TBD');
    });
  });

  describe('Webhook Events', () => {
    it('should create valid message webhook event', () => {
      const webhookEvent: MessageWebhookEvent = {
        type: WebhookEventType.MESSAGE_SENT,
        timestamp: new Date('2025-07-16T12:00:00.000Z'),
        sessionId: 'session-123',
        correlationId: 'webhook-corr-456',
        data: {
          messageId: 'msg-789',
          to: '6281234567890@c.us',
          text: 'Webhook test message',
          status: MessageStatus.SENT
        }
      };

      expect(webhookEvent.type).toBe(WebhookEventType.MESSAGE_SENT);
      expect(webhookEvent.sessionId).toBe('session-123');
      expect(webhookEvent.data.messageId).toBe('msg-789');
      expect(webhookEvent.data.text).toBe('Webhook test message');
    });

    it('should create valid session webhook event', () => {
      const webhookEvent: SessionWebhookEvent = {
        type: WebhookEventType.SESSION_READY,
        timestamp: new Date('2025-07-16T12:00:00.000Z'),
        sessionId: 'session-ready-123',
        data: {
          status: SessionStatus.READY,
          phoneNumber: '6281234567890'
        }
      };

      expect(webhookEvent.type).toBe(WebhookEventType.SESSION_READY);
      expect(webhookEvent.data.status).toBe(SessionStatus.READY);
      expect(webhookEvent.data.phoneNumber).toBe('6281234567890');
    });
  });

  describe('API Response Types', () => {
    it('should create successful API response', () => {
      const response: ApiResponse<PrivateMessage> = {
        success: true,
        data: {
          messageId: 'msg-123',
          sessionId: 'session-456',
          to: '6287654321098@c.us',
          text: 'API response test',
          sentAt: new Date(),
          status: MessageStatus.SENT,
          ack: MessageAck.ACK_SERVER,
          correlationId: 'api-corr-789'
        },
        correlationId: 'api-corr-789',
        timestamp: new Date('2025-07-16T12:00:00.000Z')
      };

      expect(response.success).toBe(true);
      expect(response.data?.messageId).toBe('msg-123');
      expect(response.error).toBeUndefined();
    });

    it('should create error API response', () => {
      const response: ApiResponse = {
        success: false,
        error: 'Invalid WhatsApp ID format',
        errorCode: 'INVALID_RECIPIENT',
        correlationId: 'error-corr-123',
        timestamp: new Date('2025-07-16T12:00:00.000Z')
      };

      expect(response.success).toBe(false);
      expect(response.error).toBe('Invalid WhatsApp ID format');
      expect(response.errorCode).toBe('INVALID_RECIPIENT');
      expect(response.data).toBeUndefined();
    });
  });

  describe('Pagination Types', () => {
    it('should create valid pagination parameters', () => {
      const pagination: PaginationParams = {
        page: 2,
        limit: 50,
        sortBy: 'timestamp',
        sortOrder: 'desc'
      };

      expect(pagination.page).toBe(2);
      expect(pagination.limit).toBe(50);
      expect(pagination.sortBy).toBe('timestamp');
      expect(pagination.sortOrder).toBe('desc');
    });

    it('should create valid paginated response', () => {
      const paginatedResponse: PaginatedResponse<PrivateMessage> = {
        items: [
          {
            messageId: 'msg-1',
            sessionId: 'session-123',
            to: '6287654321098@c.us',
            text: 'Message 1',
            sentAt: new Date(),
            status: MessageStatus.SENT,
            ack: MessageAck.ACK_SERVER,
            correlationId: 'corr-1'
          }
        ],
        total: 100,
        page: 1,
        limit: 20,
        totalPages: 5,
        hasNext: true,
        hasPrevious: false
      };

      expect(paginatedResponse.items).toHaveLength(1);
      expect(paginatedResponse.total).toBe(100);
      expect(paginatedResponse.totalPages).toBe(5);
      expect(paginatedResponse.hasNext).toBe(true);
      expect(paginatedResponse.hasPrevious).toBe(false);
    });
  });

  describe('Contact Information', () => {
    it('should create valid contact info', () => {
      const contact: ContactInfo = {
        id: '6281234567890@c.us',
        name: 'John Doe',
        number: '6281234567890',
        isBusiness: false,
        profilePicUrl: 'https://example.com/profile.jpg'
      };

      expect(contact.id).toBe('6281234567890@c.us');
      expect(contact.name).toBe('John Doe');
      expect(contact.number).toBe('6281234567890');
      expect(contact.isBusiness).toBe(false);
    });

    it('should handle business contact', () => {
      const contact: ContactInfo = {
        id: '6281234567890@c.us',
        number: '6281234567890',
        isBusiness: true
      };

      expect(contact.isBusiness).toBe(true);
      expect(contact.name).toBeUndefined();
      expect(contact.profilePicUrl).toBeUndefined();
    });
  });
});
