/* eslint-disable @typescript-eslint/no-unused-vars */
/* eslint-disable @typescript-eslint/no-explicit-any */
/* eslint-disable @typescript-eslint/no-var-requires */
/* eslint-disable @typescript-eslint/no-require-imports */

/**
 * Unit Tests - Message Controller (Fixed Version)
 * 
 * @fileoverview Unit tests for message controller endpoints
 */

import request from 'supertest';
import express from 'express';
import { MessageController } from '../../controllers/message.controller';
import { MessageStatus } from '../../types/index';
import { validateSendMessage, validateGetMessageHistory } from '../../utils/validation';
import { v4 as uuidv4 } from 'uuid';
import { Message } from '../../models/index';

// Mock WhatsApp service
const mockWhatsAppService = {
  sendMessage: jest.fn(),
  getMessageHistory: jest.fn(),
  updateMessageStatus: jest.fn()
};

jest.mock('../../services/whatsapp.service', () => ({
  WhatsAppService: {
    getInstance: (): any => mockWhatsAppService
  }
}));

// Mock Logger
jest.mock('../../utils/logger');

// Mock Message model
jest.mock('../../models/index', () => {
  const mockExec = jest.fn();
  const mockMessageQuery = {
    sort: jest.fn().mockReturnThis(),
    skip: jest.fn().mockReturnThis(),
    limit: jest.fn().mockReturnThis(),
    lean: jest.fn().mockReturnThis(),
    exec: mockExec
  };

  const mockMessage = {
    find: jest.fn(() => mockMessageQuery),
    countDocuments: jest.fn()
  };

  return {
    Message: mockMessage,
    mockExec: mockExec
  };
});

describe('MessageController', () => {
  let app: express.Application;
  let messageController: MessageController;
  
  // Get references to the mocked Message functions
  const mockedMessage = jest.mocked(Message);

  beforeEach(() => {
    jest.clearAllMocks();

    messageController = new MessageController();

    // Setup Express app for testing
    app = express();
    app.use(express.json());
    
    // Add middleware to simulate correlation ID like the real app
    app.use((req: any, _res: any, next: any) => {
      req.correlationId = req.headers['x-correlation-id'] || 'test-correlation-default';
      next();
    });
    
    app.post('/api/v1/messages/send', validateSendMessage, messageController.sendMessage as any);
    app.get('/api/v1/messages/history', validateGetMessageHistory, messageController.getMessageHistory as any);
  });

  describe('POST /api/v1/messages/send', () => {
    it('should send message successfully', async () => {
      const sessionId = uuidv4();
      const requestData = {
        to: '6281234567890@c.us',
        text: 'Hello, World!',
        sessionId: sessionId
      };

      const mockResponse = {
        messageId: 'msg-123',
        sessionId: sessionId,
        to: requestData.to,
        text: requestData.text,
        status: MessageStatus.SENT
      };

      mockWhatsAppService.sendMessage.mockResolvedValue(mockResponse);

      const response = await request(app)
        .post('/api/v1/messages/send')
        .send(requestData)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data).toEqual(mockResponse);

      expect(mockWhatsAppService.sendMessage).toHaveBeenCalledWith(
        requestData.to,
        requestData.text,
        expect.objectContaining({
          sessionId: requestData.sessionId,
          correlationId: expect.any(String)
        })
      );
    });

    it('should handle validation errors', async () => {
      const invalidRequestData = {
        to: 'invalid-phone',
        text: '',
        sessionId: 'invalid-uuid'
      };

      const response = await request(app)
        .post('/api/v1/messages/send')
        .send(invalidRequestData)
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.error).toContain('Validation failed');
      expect(mockWhatsAppService.sendMessage).not.toHaveBeenCalled();
    });

    it('should handle service errors', async () => {
      const sessionId = uuidv4();
      const requestData = {
        to: '6281234567890@c.us',
        text: 'Test message',
        sessionId: sessionId
      };

      mockWhatsAppService.sendMessage.mockRejectedValue(
        new Error('WhatsApp service unavailable')
      );

      const response = await request(app)
        .post('/api/v1/messages/send')
        .send(requestData)
        .expect(500);

      expect(response.body.success).toBe(false);
      expect(response.body.error).toContain('WhatsApp service unavailable');
    });
  });

  describe('GET /api/v1/messages/history', () => {
    it('should retrieve message history successfully', async () => {
      const sessionId = uuidv4();
      const page = 1;
      const limit = 20;

      const mockMessages = [
        {
          _id: 'msg-1',
          sessionId: sessionId,
          to: '6281234567890@c.us',
          text: 'Message 1',
          status: MessageStatus.DELIVERED,
          ack: 'sent',
          sentAt: new Date('2024-01-01T10:00:00Z')
        },
        {
          _id: 'msg-2',
          sessionId: sessionId,
          to: '6281234567891@c.us',
          text: 'Message 2',
          status: MessageStatus.READ,
          ack: 'read',
          sentAt: new Date('2024-01-01T11:00:00Z')
        }
      ];

      // Mock the database query chain
      const mockQuery = mockedMessage.find();
      (mockQuery as any).exec.mockResolvedValue(mockMessages);
      mockedMessage.countDocuments.mockResolvedValue(2);

      const response = await request(app)
        .get('/api/v1/messages/history')
        .query({ sessionId, page, limit })
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.messages).toHaveLength(2);
      expect(response.body.data.total).toBe(2);
      expect(response.body.data.page).toBe(1);
      expect(response.body.data.limit).toBe(20);

      // Verify the database calls
      expect(mockedMessage.find).toHaveBeenCalledWith({ sessionId });
      expect(mockedMessage.countDocuments).toHaveBeenCalledWith({ sessionId });
    });

    it('should handle pagination parameters', async () => {
      const sessionId = uuidv4();
      const page = 2;
      const limit = 10;

      // Mock empty results for page 2
      const mockQuery = mockedMessage.find();
      (mockQuery as any).exec.mockResolvedValue([]);
      mockedMessage.countDocuments.mockResolvedValue(25);

      const response = await request(app)
        .get('/api/v1/messages/history')
        .query({ sessionId, page, limit })
        .expect(200);

      expect(response.body.data.page).toBe(page);
      expect(response.body.data.limit).toBe(limit);
      expect(response.body.data.total).toBe(25);
      expect(response.body.data.totalPages).toBe(3);
      expect(response.body.data.hasNext).toBe(true);
      expect(response.body.data.hasPrevious).toBe(true);

      // Verify pagination logic
      expect(mockedMessage.find().skip).toHaveBeenCalledWith(10); // (page-1) * limit
      expect(mockedMessage.find().limit).toHaveBeenCalledWith(10);
    });

    it('should handle empty message history', async () => {
      const sessionId = uuidv4();

      // Mock empty results
      const mockQuery = mockedMessage.find();
      (mockQuery as any).exec.mockResolvedValue([]);
      mockedMessage.countDocuments.mockResolvedValue(0);

      const response = await request(app)
        .get('/api/v1/messages/history')
        .query({ sessionId })
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.messages).toHaveLength(0);
      expect(response.body.data.total).toBe(0);
      expect(response.body.data.totalPages).toBe(0);
      expect(response.body.data.hasNext).toBe(false);
      expect(response.body.data.hasPrevious).toBe(false);
    });

    it('should handle invalid session ID format', async () => {
      const invalidSessionId = 'invalid-session-id-format';

      const response = await request(app)
        .get('/api/v1/messages/history')
        .query({ sessionId: invalidSessionId })
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.error).toContain('Validation failed');
    });

    it('should handle database errors', async () => {
      const sessionId = uuidv4();

      // Mock database error
      const mockQuery = mockedMessage.find();
      (mockQuery as any).exec.mockRejectedValue(
        new Error('Database connection failed')
      );

      const response = await request(app)
        .get('/api/v1/messages/history')
        .query({ sessionId })
        .expect(500);

      expect(response.body.success).toBe(false);
      expect(response.body.error).toContain('Database connection failed');
    });

    it('should use default pagination when not provided', async () => {
      const sessionId = uuidv4();

      // Mock empty results with default pagination
      const mockQuery = mockedMessage.find();
      (mockQuery as any).exec.mockResolvedValue([]);
      mockedMessage.countDocuments.mockResolvedValue(0);

      const response = await request(app)
        .get('/api/v1/messages/history')
        .query({ sessionId })
        .expect(200);

      expect(response.body.data.page).toBe(1);
      expect(response.body.data.limit).toBe(20);
      expect(response.body.data.totalPages).toBe(0);
      expect(response.body.data.hasNext).toBe(false);
      expect(response.body.data.hasPrevious).toBe(false);
    });
  });

  describe('Error Handling', () => {
    it('should handle malformed JSON requests', async () => {
      const response = await request(app)
        .post('/api/v1/messages/send')
        .set('Content-Type', 'application/json')
        .send('{"to": "invalid json}')
        .expect(400);

      // Express returns different error formats for JSON parsing errors
      expect(response.body.success !== true).toBe(true);
      expect(mockWhatsAppService.sendMessage).not.toHaveBeenCalled();
    });

    it('should handle large message text', async () => {
      const longText = 'A'.repeat(10000); // Very long message
      const requestData = {
        to: '6281234567890@c.us',
        text: longText
      };

      const response = await request(app)
        .post('/api/v1/messages/send')
        .send(requestData)
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.error).toContain('Validation failed');
    });
  });
});
