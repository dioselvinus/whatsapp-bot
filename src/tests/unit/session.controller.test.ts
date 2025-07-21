/**
 * Session Controller Tests
 * 
 * @fileoverview Comprehensive unit tests for session.controller.ts
 * to achieve full code coverage and ensure robust API be      await sessionController.createSession(mockRequest as RequestWithCorrelation, mockResponse as Response);

      expect(mockResponse.status).toHaveBeenCalledWith(201);ior.
 */

import { Response } from 'express';
import { SessionController } from '../../controllers/session.controller';
import { WhatsAppService } from '../../services/whatsapp.service';
import { Session } from '../../models/index';
import { Logger } from '../../utils/logger';
import { SessionStatus, RequestWithCorrelation } from '../../types/index';

// Mock all dependencies
jest.mock('../../services/whatsapp.service');
jest.mock('../../models/index');
jest.mock('../../utils/logger');

describe('SessionController', () => {
  let sessionController: SessionController;
  let mockWhatsAppService: jest.Mocked<WhatsAppService>;
  let mockLogger: jest.Mocked<Logger>;
  let mockRequest: Partial<RequestWithCorrelation>;
  let mockResponse: Partial<Response>;

  beforeEach(() => {
    // Reset all mocks
    jest.clearAllMocks();

    // Mock WhatsApp Service
    mockWhatsAppService = {
      createSession: jest.fn(),
      getSessionInfo: jest.fn(),
      destroySession: jest.fn(),
      sendMessage: jest.fn(),
      listSessions: jest.fn(),
      getSessionQR: jest.fn(),
      getInstance: jest.fn().mockReturnThis(),
    } as any;

    (WhatsAppService.getInstance as jest.Mock).mockReturnValue(mockWhatsAppService);

    // Mock Logger
    mockLogger = {
      info: jest.fn(),
      error: jest.fn(),
      warn: jest.fn(),
      debug: jest.fn(),
      getInstance: jest.fn().mockReturnThis(),
    } as any;

    (Logger.getInstance as jest.Mock).mockReturnValue(mockLogger);

    // Mock Session model
    (Session as jest.Mocked<typeof Session>).findOne = jest.fn();
    (Session as any).findBySessionId = jest.fn();
    (Session as any).countActiveSessions = jest.fn();
    (Session as any).findActiveSessions = jest.fn();
    (Session as any).aggregate = jest.fn();
    (Session as any).countDocuments = jest.fn();

    // Create controller instance
    sessionController = new SessionController();

    // Mock Express Request and Response
    mockRequest = {
      body: {},
      params: {},
      query: {},
      correlationId: 'test-correlation-id',
    };

    mockResponse = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn().mockReturnThis(),
      send: jest.fn().mockReturnThis(),
    } as Partial<Response>;
  });

  describe('createSession', () => {
    beforeEach(() => {
      mockRequest.body = {
        sessionId: 'test-session-123',
        webhookUrl: 'https://example.com/webhook'
      };
    });

    it('should create a session successfully', async () => {
      const mockSessionInfo = {
        sessionId: 'test-session-123',
        status: SessionStatus.INITIALIZING,
        createdAt: new Date(),
        lastActivity: new Date(),
        isActive: true
      };

      mockWhatsAppService.createSession.mockResolvedValue(mockSessionInfo);

      await sessionController.createSession(mockRequest as RequestWithCorrelation, mockResponse as Response);

      expect(mockLogger.info).toHaveBeenCalledWith('Create session request received', {
        correlationId: 'test-correlation-id',
        sessionId: 'test-session-123'
      });

      expect(mockWhatsAppService.createSession).toHaveBeenCalledWith({
        sessionId: 'test-session-123',
        webhookUrl: 'https://example.com/webhook'
      });

      expect(mockResponse.status).toHaveBeenCalledWith(201);
      expect(mockResponse.json).toHaveBeenCalledWith({
        success: true,
        data: expect.objectContaining({
          sessionId: expect.any(String),
          status: expect.any(String),
          createdAt: expect.any(String)
        }),
        correlationId: 'test-correlation-id',
        timestamp: expect.any(Date)
      });
    });

    it('should handle session creation without optional parameters', async () => {
      mockRequest.body = {}; // No sessionId or webhookUrl

      const mockSessionInfo = {
        sessionId: 'auto-generated-id',
        status: SessionStatus.INITIALIZING,
        createdAt: new Date(),
        lastActivity: new Date(),
        isActive: true
      };

      mockWhatsAppService.createSession.mockResolvedValue(mockSessionInfo);

      await sessionController.createSession(mockRequest as RequestWithCorrelation, mockResponse as Response);

      expect(mockWhatsAppService.createSession).toHaveBeenCalledWith({});
      expect(mockResponse.status).toHaveBeenCalledWith(201);
    });

    it('should handle session creation errors', async () => {
      const error = new Error('Session creation failed');
      mockWhatsAppService.createSession.mockRejectedValue(error);

      await sessionController.createSession(mockRequest as RequestWithCorrelation, mockResponse as Response);

      expect(mockLogger.error).toHaveBeenCalledWith('Failed to create session:', error, {
        correlationId: 'test-correlation-id',
        duration: expect.any(Number),
        sessionId: expect.any(String)
      });

      expect(mockResponse.status).toHaveBeenCalledWith(500);
      expect(mockResponse.json).toHaveBeenCalledWith({
        success: false,
        error: 'Session creation failed',
        correlationId: 'test-correlation-id',
        timestamp: expect.any(Date)
      });
    });

    it('should handle validation errors', async () => {
      const validationError = new Error('Invalid session ID format');
      validationError.name = 'ValidationError';
      mockWhatsAppService.createSession.mockRejectedValue(validationError);

      await sessionController.createSession(mockRequest as RequestWithCorrelation, mockResponse as Response);

      expect(mockResponse.status).toHaveBeenCalledWith(500);
      expect(mockResponse.json).toHaveBeenCalledWith({
        success: false,
        error: 'Invalid session ID format',
        correlationId: 'test-correlation-id',
        timestamp: expect.any(Date)
      });
    });
  });

  describe('getSession', () => {
    beforeEach(() => {
      mockRequest.params = { id: 'test-session-123' };
    });

    it('should get session info successfully', async () => {
      const mockSessionInfo = {
        sessionId: 'test-session-123',
        status: SessionStatus.AUTHENTICATED,
        phoneNumber: '+628123456789',
        createdAt: new Date(),
        lastActivity: new Date(),
        isActive: true
      };

      mockWhatsAppService.getSessionInfo.mockResolvedValue(mockSessionInfo);

      await sessionController.getSession(mockRequest as RequestWithCorrelation, mockResponse as Response);

      expect(mockLogger.info).toHaveBeenCalledWith('Get session request received', {
        correlationId: 'test-correlation-id',
        sessionId: 'test-session-123'
      });

      expect(mockWhatsAppService.getSessionInfo).toHaveBeenCalledWith('test-session-123');
      expect(mockResponse.status).toHaveBeenCalledWith(200);
      expect(mockResponse.json).toHaveBeenCalledWith({
        success: true,
        data: {
          sessionId: 'test-session-123',
          status: 'authenticated',
          createdAt: mockSessionInfo.createdAt.toISOString(),
          lastActivity: mockSessionInfo.lastActivity.toISOString(),
          isActive: true,
          phoneNumber: '+628123456789'
        },
        correlationId: 'test-correlation-id',
        timestamp: expect.any(Date)
      });
    });

    it('should handle session not found', async () => {
      mockWhatsAppService.getSessionInfo.mockResolvedValue(null);

      await sessionController.getSession(mockRequest as RequestWithCorrelation, mockResponse as Response);

      expect(mockResponse.status).toHaveBeenCalledWith(404);
      expect(mockResponse.json).toHaveBeenCalledWith({
        success: false,
        error: 'Session not found',
        correlationId: 'test-correlation-id',
        timestamp: expect.any(Date)
      });
    });

    it('should handle get session errors', async () => {
      const error = new Error('Database connection failed');
      mockWhatsAppService.getSessionInfo.mockRejectedValue(error);

      await sessionController.getSession(mockRequest as RequestWithCorrelation, mockResponse as Response);

      expect(mockLogger.error).toHaveBeenCalledWith('Failed to retrieve session:', error, {
        correlationId: 'test-correlation-id',
        duration: expect.any(Number),
        sessionId: 'test-session-123'
      });

      expect(mockResponse.status).toHaveBeenCalledWith(500);
    });
  });

  describe('deleteSession', () => {
    beforeEach(() => {
      mockRequest.params = { id: 'test-session-123' };
    });

    it('should delete session successfully', async () => {
      mockWhatsAppService.destroySession.mockResolvedValue(undefined);

      await sessionController.deleteSession(mockRequest as RequestWithCorrelation, mockResponse as Response);

      expect(mockLogger.info).toHaveBeenCalledWith('Delete session request received', {
        correlationId: 'test-correlation-id',
        sessionId: 'test-session-123'
      });

      expect(mockWhatsAppService.destroySession).toHaveBeenCalledWith('test-session-123');
      expect(mockResponse.status).toHaveBeenCalledWith(200);
      expect(mockResponse.json).toHaveBeenCalledWith({
        success: true,
        data: { sessionId: 'test-session-123' },
        correlationId: 'test-correlation-id',
        timestamp: expect.any(Date)
      });
    });

    it('should handle delete session errors', async () => {
      const error = new Error('Failed to delete session');
      mockWhatsAppService.destroySession.mockRejectedValue(error);

      await sessionController.deleteSession(mockRequest as RequestWithCorrelation, mockResponse as Response);

      expect(mockLogger.error).toHaveBeenCalledWith('Failed to delete session:', error, {
        correlationId: 'test-correlation-id',
        sessionId: 'test-session-123',
        duration: expect.any(Number)
      });

      expect(mockResponse.status).toHaveBeenCalledWith(500);
    });
  });

  describe('getSessions', () => {
    it('should list all sessions successfully', async () => {
      const mockSessions = [
        {
          sessionId: 'session-1',
          status: SessionStatus.AUTHENTICATED,
          phoneNumber: '+628123456789',
          createdAt: new Date(),
          lastActivity: new Date(),
          isActive: true
        },
        {
          sessionId: 'session-2',
          status: SessionStatus.QR_SCAN_REQUIRED,
          createdAt: new Date(),
          lastActivity: new Date(),
          isActive: true
        }
      ];

      mockWhatsAppService.listSessions.mockResolvedValue({
        sessions: mockSessions,
        total: 2
      });

      await sessionController.getSessions(mockRequest as RequestWithCorrelation, mockResponse as Response);

      expect(mockLogger.info).toHaveBeenCalledWith('Get sessions request received', {
        correlationId: 'test-correlation-id',
        page: 1,
        limit: 20
      });

      expect(mockWhatsAppService.listSessions).toHaveBeenCalledWith(1, 20, {});
      expect(mockResponse.status).toHaveBeenCalledWith(200);
      expect(mockResponse.json).toHaveBeenCalledWith({
        success: true,
        data: {
          sessions: [
            {
              sessionId: 'session-1',
              status: 'authenticated',
              createdAt: mockSessions[0].createdAt.toISOString(),
              lastActivity: mockSessions[0].lastActivity.toISOString(),
              isActive: true,
              phoneNumber: '+628123456789'
            },
            {
              sessionId: 'session-2',
              status: 'qr_scan_required',
              createdAt: mockSessions[1].createdAt.toISOString(),
              lastActivity: mockSessions[1].lastActivity.toISOString(),
              isActive: true
            }
          ],
          total: 2,
          page: 1,
          limit: 20,
          totalPages: 1,
          hasNext: false,
          hasPrevious: false
        },
        correlationId: 'test-correlation-id',
        timestamp: expect.any(Date)
      });
    });

    it('should handle empty session list', async () => {
      mockWhatsAppService.listSessions.mockResolvedValue({
        sessions: [],
        total: 0
      });

      await sessionController.getSessions(mockRequest as RequestWithCorrelation, mockResponse as Response);

      expect(mockResponse.status).toHaveBeenCalledWith(200);
      expect(mockResponse.json).toHaveBeenCalledWith({
        success: true,
        data: {
          sessions: [],
          total: 0,
          page: 1,
          limit: 20,
          totalPages: 0,
          hasNext: false,
          hasPrevious: false
        },
        correlationId: 'test-correlation-id',
        timestamp: expect.any(Date)
      });
    });

    it('should handle list sessions errors', async () => {
      const error = new Error('Database query failed');
      mockWhatsAppService.listSessions.mockRejectedValue(error);

      await sessionController.getSessions(mockRequest as RequestWithCorrelation, mockResponse as Response);

      expect(mockLogger.error).toHaveBeenCalledWith('Failed to retrieve sessions:', error, {
        correlationId: 'test-correlation-id',
        duration: expect.any(Number)
      });

      expect(mockResponse.status).toHaveBeenCalledWith(500);
    });
  });

  describe('getSessionQR', () => {
    beforeEach(() => {
      mockRequest.params = { id: 'test-session-123' };
    });

    it('should get QR code successfully', async () => {
      const mockQrCode = 'mock-qr-code-data';
      mockWhatsAppService.getSessionQR.mockResolvedValue(mockQrCode);

      await sessionController.getSessionQR(mockRequest as RequestWithCorrelation, mockResponse as Response);

      expect(mockWhatsAppService.getSessionQR).toHaveBeenCalledWith('test-session-123');
      expect(mockResponse.status).toHaveBeenCalledWith(200);
      expect(mockResponse.json).toHaveBeenCalledWith({
        success: true,
        data: { qrCode: mockQrCode },
        correlationId: 'test-correlation-id',
        timestamp: expect.any(Date)
      });
    });

    it('should handle QR code not available', async () => {
      mockWhatsAppService.getSessionQR.mockResolvedValue(null);

      await sessionController.getSessionQR(mockRequest as RequestWithCorrelation, mockResponse as Response);

      expect(mockResponse.status).toHaveBeenCalledWith(404);
      expect(mockResponse.json).toHaveBeenCalledWith({
        success: false,
        error: 'QR code not available for this session',
        correlationId: 'test-correlation-id',
        timestamp: expect.any(Date)
      });
    });
  });

  describe('getSessionStats', () => {
    it('should get session statistics successfully', async () => {
      // Mock Session.aggregate to return stats by status
      (Session as any).aggregate.mockResolvedValue([
        { _id: SessionStatus.AUTHENTICATED, count: 2 },
        { _id: SessionStatus.QR_SCAN_REQUIRED, count: 1 },
        { _id: SessionStatus.READY, count: 1 },
        { _id: SessionStatus.DISCONNECTED, count: 1 }
      ]);
      
      // Mock Session.countDocuments to return total count
      (Session as any).countDocuments.mockResolvedValue(5);

      await sessionController.getSessionStats(mockRequest as RequestWithCorrelation, mockResponse as Response);

      expect(mockLogger.info).toHaveBeenCalledWith('Session stats request received', {
        correlationId: 'test-correlation-id'
      });

      expect(mockResponse.status).toHaveBeenCalledWith(200);
      expect(mockResponse.json).toHaveBeenCalledWith({
        success: true,
        data: {
          total: 5,
          byStatus: {
            [SessionStatus.INITIALIZING]: 0,
            [SessionStatus.QR_SCAN_REQUIRED]: 1,
            [SessionStatus.AUTHENTICATING]: 0,
            [SessionStatus.AUTHENTICATED]: 2,
            [SessionStatus.READY]: 1,
            [SessionStatus.DISCONNECTED]: 1,
            [SessionStatus.FAILED]: 0
          },
          activeCount: 1
        },
        correlationId: 'test-correlation-id',
        timestamp: expect.any(Date)
      });
    });

    it('should handle stats calculation errors', async () => {
      const error = new Error('Stats calculation failed');
      (Session as any).aggregate.mockRejectedValue(error);

      await sessionController.getSessionStats(mockRequest as RequestWithCorrelation, mockResponse as Response);

      expect(mockLogger.error).toHaveBeenCalledWith('Failed to retrieve session stats:', error, {
        correlationId: 'test-correlation-id',
        duration: expect.any(Number)
      });

      expect(mockResponse.status).toHaveBeenCalledWith(500);
    });
  });
});
