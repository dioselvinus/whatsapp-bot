/**
 * Minimal Message Controller Test - Single History Test
 */

import request from 'supertest';
import express from 'express';
import { MessageController } from '../../controllers/message.controller';
import { MessageStatus } from '../../types/index';
import { validateGetMessageHistory } from '../../utils/validation';
import { v4 as uuidv4 } from 'uuid';

// Mock WhatsApp service
const mockWhatsAppService = {
  sendMessage: jest.fn(),
  getMessageHistory: jest.fn(),
  updateMessageStatus: jest.fn()
};

jest.mock('../../services/whatsapp.service', () => ({
  WhatsAppService: {
    getInstance: () => mockWhatsAppService
  }
}));

// Mock Logger
jest.mock('../../utils/logger');

// Mock Message model - define inside jest.mock to avoid hoisting issues
jest.mock('../../models/index', () => {
  const mockQueryChain = {
    sort: jest.fn().mockReturnThis(),
    skip: jest.fn().mockReturnThis(),
    limit: jest.fn().mockReturnThis(),
    lean: jest.fn().mockReturnThis(),
    exec: jest.fn()
  };

  const mockFind = jest.fn(() => mockQueryChain);
  const mockCountDocuments = jest.fn();

  return {
    Message: {
      find: mockFind,
      countDocuments: mockCountDocuments
    }
  };
});

// Access the mocked functions for tests
import { Message } from '../../models/index';
const mockFind = (Message as any).find;
const mockCountDocuments = (Message as any).countDocuments;

describe('MessageController - Single Test', () => {
  let app: express.Application;
  let messageController: MessageController;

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
    
    app.get('/api/v1/messages/history', validateGetMessageHistory, messageController.getMessageHistory as any);
  });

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
      }
    ];

    // Mock the query chain to return our test data
    const queryChain = mockFind();
    queryChain.exec.mockResolvedValue(mockMessages);
    mockCountDocuments.mockResolvedValue(1);

    const response = await request(app)
      .get('/api/v1/messages/history')
      .query({ sessionId, page, limit });

    console.log('Response status:', response.status);
    console.log('Response body:', response.body);

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.data.messages).toHaveLength(1);
  });
});
