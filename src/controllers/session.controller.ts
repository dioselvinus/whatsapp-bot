/**
 * Session Controller
 *
 * @fileoverview Express controllers for session-related API endpoints.
 * Handles session creation, management, and status monitoring.
 */

import { Response } from 'express';
import { WhatsAppService, CreateSessionOptions } from '../services/whatsapp.service';
import { Session } from '../models/index';
import { Logger } from '../utils/logger';
import {
  CreateSessionRequestDto,
  CreateSessionResponseDto,
  SessionInfoResponseDto
} from '../dto/index';
import { RequestWithCorrelation, ApiResponse, SessionStatus, SessionsQuery, SessionFilters, SessionInfo } from '../types/index';

export class SessionController {
  private whatsappService: WhatsAppService;
  private logger: Logger;

  constructor() {
    this.whatsappService = WhatsAppService.getInstance();
    this.logger = Logger.getInstance();
  }

  /**
   * Create a new WhatsApp session
   * POST /api/v1/sessions
   */
  public createSession = async (req: RequestWithCorrelation, res: Response): Promise<void> => {
    const correlationId = req.correlationId;
    const startTime = Date.now();

    try {
      const body = req.body as unknown as Partial<CreateSessionRequestDto>;
      this.logger.info('Create session request received', {
        correlationId,
        sessionId: body?.sessionId
      });

      const sessionData: CreateSessionRequestDto = body as CreateSessionRequestDto;

      // Create the session
      const options: CreateSessionOptions = {};
      if (sessionData.sessionId) options.sessionId = sessionData.sessionId;
      if (sessionData.webhookUrl) options.webhookUrl = sessionData.webhookUrl;
      if (sessionData.metadata) options.metadata = sessionData.metadata;

      const result = await this.whatsappService.createSession(options);

      this.logger.info('Session created successfully', {
        correlationId,
        sessionId: result.sessionId,
        status: result.status,
        duration: Date.now() - startTime
      });

      const response: ApiResponse<CreateSessionResponseDto> = {
        success: true,
        data: {
          sessionId: result.sessionId,
          status: result.status,
          createdAt: result.createdAt.toISOString(),
          ...(result.qrCode && { qrCode: result.qrCode })
        },
        correlationId,
        timestamp: new Date()
      };

      res.status(201).json(response);
    } catch (error) {
      this.logger.error('Failed to create session:', error, {
        correlationId,
        sessionId: (req.body as unknown as Partial<CreateSessionRequestDto>)?.sessionId,
        duration: Date.now() - startTime
      });

      const response: ApiResponse<null> = {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to create session',
        correlationId,
        timestamp: new Date()
      };

      res.status(500).json(response);
    }
  };

  /**
   * Get all sessions - Optimized with Promise.all for better performance
   * GET /api/v1/sessions
   */
  public getSessions = async (req: RequestWithCorrelation, res: Response): Promise<void> => {
    const correlationId = req.correlationId;
    const startTime = Date.now();

    try {
      const queryParams = this.parseSessionsQuery(req.query as SessionsQuery);
      const { filters, page, limit } = queryParams;

      this.logger.info('Get sessions request received', {
        correlationId,
        ...filters,
        page,
        limit
      });

      // Use WhatsApp service for consistent data access
      const result = await this.whatsappService.listSessions(page, limit, filters);
      const { sessions, total: totalCount } = result;

      // Calculate pagination info
      const paginationInfo = this.calculatePagination(page, limit, totalCount);

      const response: ApiResponse<{
        sessions: SessionInfoResponseDto[];
        total: number;
        page: number;
        limit: number;
        totalPages: number;
        hasNext: boolean;
        hasPrevious: boolean;
      }> = {
        success: true,
        data: {
          sessions: sessions.map((session: SessionInfo) => this.mapSessionInfoToDto(session)),
          total: totalCount,
          ...paginationInfo
        },
        correlationId,
        timestamp: new Date()
      };

      this.logger.info('Sessions retrieved successfully', {
        correlationId,
        sessionCount: sessions.length,
        totalCount,
        page,
        duration: Date.now() - startTime
      });

      res.status(200).json(response);
    } catch (error) {
      this.handleControllerError(error, correlationId ?? '', startTime, res, 'Failed to retrieve sessions');
    }
  };

  /**
   * Parse and validate session query parameters
   */
  private parseSessionsQuery(query: SessionsQuery): {
    filters: SessionFilters;
    page: number;
    limit: number;
    skip: number;
  } {
    const page = Math.max(1, parseInt(String(query.page), 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(String(query.limit), 10) || 20));
    const skip = (page - 1) * limit;

    const filters: SessionFilters = {};
    if (query.status) filters.status = query.status;
    if (query.isActive !== undefined) filters.isActive = query.isActive === 'true';

    return { filters, page, limit, skip };
  }

  /**
   * Calculate pagination information
   */
  private calculatePagination(page: number, limit: number, totalCount: number): {
    page: number;
    limit: number;
    totalPages: number;
    hasNext: boolean;
    hasPrevious: boolean;
  } {
    const totalPages = Math.ceil(totalCount / limit);
    return {
      page,
      limit,
      totalPages,
      hasNext: page < totalPages,
      hasPrevious: page > 1
    };
  }

  /**
   * Map SessionInfo to DTO
   */
  private mapSessionInfoToDto(session: SessionInfo): SessionInfoResponseDto {
    return {
      sessionId: session.sessionId,
      status: session.status,
      createdAt: session.createdAt.toISOString(),
      lastActivity: session.lastActivity.toISOString(),
      isActive: session.isActive,
      ...(session.phoneNumber && { phoneNumber: session.phoneNumber }),
      ...(session.qrCode && { qrCode: session.qrCode }),
      ...(session.metadata && { metadata: session.metadata })
    };
  }

  /**
   * Centralized error handler for controller methods
   */
  private handleControllerError(
    error: unknown,
    correlationId?: string,
    startTime?: number,
    res?: Response,
    defaultMessage = 'An error occurred',
    statusCode = 500
  ): void {
    // Ensure we can still log with optional fields
    this.logger.error(`${defaultMessage}:`, error, {
      correlationId,
      duration: typeof startTime === 'number' ? Date.now() - startTime : undefined
    });

    const response: ApiResponse<null> = {
      success: false,
      error: error instanceof Error ? error.message : defaultMessage,
      correlationId,
      timestamp: new Date()
    };

    if (res) {
      res.status(statusCode).json(response);
    }
  }

  /**
   * Get session by ID
   * GET /api/v1/sessions/:id
   */
  public getSession = async (req: RequestWithCorrelation, res: Response): Promise<void> => {
    const correlationId = req.correlationId;
    const startTime = Date.now();

    try {
      const { id } = req.params as unknown as { id: string };

      this.logger.info('Get session request received', {
        correlationId,
        sessionId: id
      });

      const session = await this.whatsappService.getSessionInfo(id);

      if (!session) {
        const response: ApiResponse<null> = {
          success: false,
          error: 'Session not found',
          correlationId,
          timestamp: new Date()
        };

        res.status(404).json(response);
        return;
      }

      const response: ApiResponse<SessionInfoResponseDto> = {
        success: true,
        data: this.mapSessionInfoToDto(session),
        correlationId,
        timestamp: new Date()
      };

      this.logger.info('Session retrieved successfully', {
        correlationId,
        sessionId: id,
        status: session.status,
        duration: Date.now() - startTime
      });

      res.status(200).json(response);
    } catch (error) {
      this.logger.error('Failed to retrieve session:', error, {
        correlationId,
        sessionId: req.params.id as string,
        duration: Date.now() - startTime
      });

      const response: ApiResponse<null> = {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to retrieve session',
        correlationId,
        timestamp: new Date()
      };

      res.status(500).json(response);
    }
  };

  /**
   * Delete session by ID
   * DELETE /api/v1/sessions/:id
   */
  public deleteSession = async (req: RequestWithCorrelation, res: Response): Promise<void> => {
    const correlationId = req.correlationId;
    const startTime = Date.now();

    try {
      const { id } = req.params as unknown as { id: string };

      this.logger.info('Delete session request received', {
        correlationId,
        sessionId: id
      });

      // Destroy the WhatsApp session
      await this.whatsappService.destroySession(id);

      this.logger.info('Session deleted successfully', {
        correlationId,
        sessionId: id,
        duration: Date.now() - startTime
      });

      const response: ApiResponse<{ sessionId: string }> = {
        success: true,
        data: { sessionId: id },
        correlationId,
        timestamp: new Date()
      };

      res.status(200).json(response);
    } catch (error) {
      this.logger.error('Failed to delete session:', error, {
        correlationId,
        sessionId: req.params.id as string,
        duration: Date.now() - startTime
      });

      const response: ApiResponse<null> = {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to delete session',
        correlationId,
        timestamp: new Date()
      };

      res.status(500).json(response);
    }
  };

  /**
   * Get session QR code
   * GET /api/v1/sessions/:id/qr
   */
  public getSessionQR = async (req: RequestWithCorrelation, res: Response): Promise<void> => {
    const correlationId = req.correlationId;
    const startTime = Date.now();

    try {
      const { id } = req.params as unknown as { id: string };

      this.logger.info('Get session QR request received', {
        correlationId,
        sessionId: id
      });

      const qrCode = await this.whatsappService.getSessionQR(id);

      if (!qrCode) {
        const response: ApiResponse<null> = {
          success: false,
          error: 'QR code not available for this session',
          correlationId,
          timestamp: new Date()
        };

        res.status(404).json(response);
        return;
      }

      const response: ApiResponse<{ qrCode: string }> = {
        success: true,
        data: { qrCode },
        correlationId,
        timestamp: new Date()
      };

      this.logger.info('Session QR retrieved successfully', {
        correlationId,
        sessionId: id,
        duration: Date.now() - startTime
      });

      res.status(200).json(response);
    } catch (error) {
      this.logger.error('Failed to retrieve session QR:', error, {
        correlationId,
        sessionId: req.params.id as string,
        duration: Date.now() - startTime
      });

      const response: ApiResponse<null> = {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to retrieve session QR',
        correlationId,
        timestamp: new Date()
      };

      res.status(500).json(response);
    }
  };

  /**
   * Restart session
   * POST /api/v1/sessions/:id/restart
   */
  public restartSession = async (req: RequestWithCorrelation, res: Response): Promise<void> => {
    const correlationId = req.correlationId;
    const startTime = Date.now();

    try {
      const { id } = req.params as unknown as { id: string };

      this.logger.info('Restart session request received', {
        correlationId,
        sessionId: id
      });

      // Check if session exists using WhatsApp service
      const sessionInfo = await this.whatsappService.getSessionInfo(id);

      if (!sessionInfo) {
        const response: ApiResponse<null> = {
          success: false,
          error: 'Session not found',
          correlationId,
          timestamp: new Date()
        };

        res.status(404).json(response);
        return;
      }

      // Restart the session
      await this.whatsappService.destroySession(id);
      const result = await this.whatsappService.createSession({ sessionId: id });

      this.logger.info('Session restarted successfully', {
        correlationId,
        sessionId: id,
        newStatus: result.status,
        duration: Date.now() - startTime
      });

      const response: ApiResponse<CreateSessionResponseDto> = {
        success: true,
        data: {
          sessionId: result.sessionId,
          status: result.status,
          createdAt: result.createdAt.toISOString(),
          ...(result.qrCode && {qrCode: result.qrCode})
        },
        correlationId,
        timestamp: new Date()
      };

      res.status(200).json(response);
    } catch (error) {
      this.handleControllerError(error, correlationId ?? '', startTime, res, 'Failed to restart session');
    }
  };

  /**
   * Get session statistics
   * GET /api/v1/sessions/stats
   */
  public getSessionStats = async (req: RequestWithCorrelation, res: Response): Promise<void> => {
    const correlationId = req.correlationId;
    const startTime = Date.now();

    try {
      this.logger.info('Session stats request received', {
        correlationId
      });

      // Get session statistics
      const [sessionStats, totalCount] = await Promise.all([
        Session.aggregate([
          {
            $group: {
              _id: '$status',
              count: { $sum: 1 }
            }
          }
        ]),
        Session.countDocuments({})
      ]);

      // Format the response
      const formattedStats = {
        total: totalCount,
        byStatus: Object.values(SessionStatus).reduce((acc, status) => {
          const stat = sessionStats.find((s: { _id: string; count: number }) => s._id === status);
          acc[status] = stat?.count || 0;
          return acc;
        }, {} as Record<string, number>),
        activeCount: sessionStats.find((s: { _id: string; count: number }) => s._id === SessionStatus.READY)?.count || 0
      };

      const response: ApiResponse<typeof formattedStats> = {
        success: true,
        data: formattedStats,
        correlationId,
        timestamp: new Date()
      };

      this.logger.info('Session stats retrieved successfully', {
        correlationId,
        totalSessions: totalCount,
        duration: Date.now() - startTime
      });

      res.status(200).json(response);
    } catch (error) {
      this.logger.error('Failed to retrieve session stats:', error, {
        correlationId,
        duration: Date.now() - startTime
      });

      const response: ApiResponse<null> = {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to retrieve session stats',
        correlationId,
        timestamp: new Date()
      };

      res.status(500).json(response);
    }
  };
}
