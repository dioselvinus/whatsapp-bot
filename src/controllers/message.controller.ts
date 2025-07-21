/**
 * Message Controller
 * 
 * @fileoverview Express controllers for message-related API endpoints.
 * Handles sending messages, retrieving message history, and message status updates.
 */

import { Response } from 'express';
import { PipelineStage } from 'mongoose';
import { WhatsAppService, SendMessageOptions } from '../services/whatsapp.service';
import { Message } from '../models/index';
import { Logger } from '../utils/logger';
import { 
  SendMessageRequestDto,
  GetMessageHistoryResponseDto
} from '../dto/index';
import { RequestWithCorrelation, MessageFilters, SortOptions, DateFilter, MatchStage, MessageHistoryQuery } from '../types/index';
import {
  ApiResponse,
  MessageStatus,
  MessageAck 
} from '../types/index';

export class MessageController {
  private whatsappService: WhatsAppService;
  private logger: Logger;

  constructor() {
    this.whatsappService = WhatsAppService.getInstance();
    this.logger = Logger.getInstance();
  }

  /**
   * Send a private message
   * POST /api/v1/messages/send
   */
  public sendMessage = async (req: RequestWithCorrelation, res: Response): Promise<void> => {
    const correlationId = req.correlationId;
    const startTime = Date.now();

    try {
      this.logger.info('Sending message request received', {
        correlationId,
        to: req.body.to,
        sessionId: req.body.sessionId,
        hasTemplate: !!req.body.templateId
      });

      const messageData: SendMessageRequestDto = req.body;

      // Send the message through WhatsApp service  
      const options: SendMessageOptions = {};
      if (messageData.sessionId) options.sessionId = messageData.sessionId;
      if (correlationId) options.correlationId = correlationId;
      if (messageData.templateId) options.templateId = messageData.templateId;
      if (messageData.templateVariables) options.templateVariables = messageData.templateVariables;

      const result = await this.whatsappService.sendMessage(
        messageData.to,
        messageData.text,
        options
      );

      this.logger.info('Message sent successfully', {
        correlationId,
        messageId: result.messageId,
        sessionId: result.sessionId,
        to: result.to,
        duration: Date.now() - startTime
      });

      const response: ApiResponse<typeof result> = {
        success: true,
        data: result,
        correlationId,
        timestamp: new Date()
      };

      res.status(200).json(response);
    } catch (error) {
      this.logger.error('Failed to send message:', error, {
        correlationId,
        to: req.body.to,
        sessionId: req.body.sessionId,
        duration: Date.now() - startTime
      });

      const response: ApiResponse<null> = {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to send message',
        correlationId,
        timestamp: new Date()
      };

      res.status(500).json(response);
    }
  };

  /**
   * Get message history
   * GET /api/v1/messages/history
   */
  public getMessageHistory = async (req: RequestWithCorrelation, res: Response): Promise<void> => {
    const correlationId = req.correlationId;
    const startTime = Date.now();

    try {
      const {
        sessionId,
        to,
        status,
        startDate,
        endDate,
        page: pageStr = '1',
        limit: limitStr = '20',
        sortBy = 'sentAt',
        sortOrder = 'desc'
      } = req.query as MessageHistoryQuery;

      // Convert string query params to numbers
      const page = parseInt(pageStr, 10) || 1;
      const limit = parseInt(limitStr, 10) || 20;

      this.logger.info('Message history request received', {
        correlationId,
        ...(sessionId && { sessionId }),
        ...(to && { to }),
        ...(status && { status }),
        page,
        limit
      });

      // Build query filters
      const filters: MessageFilters = {};
      
      if (sessionId) filters.sessionId = sessionId;
      if (to) filters.to = to;
      if (status) filters.status = status;
      
      if (startDate || endDate) {
        filters.sentAt = {};
        if (startDate) filters.sentAt.$gte = new Date(startDate);
        if (endDate) filters.sentAt.$lte = new Date(endDate);
      }

      // Build sort options
      const sortOptions: SortOptions = {};
      sortOptions[sortBy] = sortOrder === 'asc' ? 1 : -1;

      // Calculate pagination
      const skip = (page - 1) * limit;

      // Execute queries
      const [messages, totalCount] = await Promise.all([
        Message.find(filters)
          .sort(sortOptions)
          .skip(skip)
          .limit(limit)
          .lean()
          .exec(),
        Message.countDocuments(filters)
      ]);

      // Calculate pagination info
      const totalPages = Math.ceil(totalCount / limit);
      const hasNextPage = page < totalPages;
      const hasPrevPage = page > 1;

      const response: ApiResponse<GetMessageHistoryResponseDto> = {
        success: true,
        data: {
          messages: messages.map(msg => ({
            messageId: msg._id.toString(),
            to: msg.to,
            text: msg.text,
            status: msg.status as MessageStatus,
            ack: msg.ack as MessageAck,
            sessionId: msg.sessionId,
            sentAt: msg.sentAt.toISOString(),
            ...(msg.deliveredAt && { deliveredAt: msg.deliveredAt.toISOString() }),
            ...(msg.readAt && { readAt: msg.readAt.toISOString() }),
            ...(msg.correlationId && { correlationId: msg.correlationId })
          })),
          total: totalCount,
          page: page,
          limit: limit,
          totalPages: totalPages,
          hasNext: hasNextPage,
          hasPrevious: hasPrevPage
        },
        correlationId,
        timestamp: new Date()
      };

      this.logger.info('Message history retrieved successfully', {
        correlationId,
        messageCount: messages.length,
        totalCount,
        page,
        duration: Date.now() - startTime
      });

      res.status(200).json(response);
    } catch (error) {
      this.logger.error('Failed to retrieve message history:', error, {
        correlationId,
        duration: Date.now() - startTime
      });

      const response: ApiResponse<null> = {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to retrieve message history',
        correlationId,
        timestamp: new Date()
      };

      res.status(500).json(response);
    }
  };

  /**
   * Get message status by ID
   * GET /api/v1/messages/:id/status
   */
  public getMessageStatus = async (req: RequestWithCorrelation, res: Response): Promise<void> => {
    const correlationId = req.correlationId;
    const startTime = Date.now();

    try {
      const { id } = req.params;

      this.logger.info('Message status request received', {
        correlationId,
        messageId: id
      });

      const message = await Message.findById(id).lean().exec();

      if (!message) {
        const response: ApiResponse<null> = {
          success: false,
          error: 'Message not found',
          correlationId,
          timestamp: new Date()
        };

        res.status(404).json(response);
        return;
      }

      const response: ApiResponse<{
        id: string;
        status: MessageStatus;
        ack: MessageAck;
        sentAt: string;
        deliveredAt?: string;
        readAt?: string;
        errorMessage?: string;
        retryCount: number;
      }> = {
        success: true,
        data: {
          id: message._id.toString(),
          status: message.status as MessageStatus,
          ack: message.ack as MessageAck,
          sentAt: message.sentAt.toISOString(),
          ...(message.deliveredAt && { deliveredAt: message.deliveredAt.toISOString() }),
          ...(message.readAt && { readAt: message.readAt.toISOString() }),
          ...(message.error?.message && { errorMessage: message.error.message }),
          retryCount: 0 // Default value since it's not in the schema
        },
        correlationId,
        timestamp: new Date()
      };

      this.logger.info('Message status retrieved successfully', {
        correlationId,
        messageId: id,
        status: message.status,
        duration: Date.now() - startTime
      });

      res.status(200).json(response);
    } catch (error) {
      this.logger.error('Failed to retrieve message status:', error, {
        correlationId,
        messageId: req.params.id,
        duration: Date.now() - startTime
      });

      const response: ApiResponse<null> = {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to retrieve message status',
        correlationId,
        timestamp: new Date()
      };

      res.status(500).json(response);
    }
  };

  /**
   * Retry failed message
   * POST /api/v1/messages/:id/retry
   */
  public retryMessage = async (req: RequestWithCorrelation, res: Response): Promise<void> => {
    const correlationId = req.correlationId;
    const startTime = Date.now();

    try {
      const { id } = req.params;

      this.logger.info('Message retry request received', {
        correlationId,
        messageId: id
      });

      const message = await Message.findById(id);

      if (!message) {
        const response: ApiResponse<null> = {
          success: false,
          error: 'Message not found',
          correlationId,
          timestamp: new Date()
        };

        res.status(404).json(response);
        return;
      }

      if (message.status !== MessageStatus.FAILED) {
        const response: ApiResponse<null> = {
          success: false,
          error: 'Only failed messages can be retried',
          correlationId,
          timestamp: new Date()
        };

        res.status(400).json(response);
        return;
      }

      // Retry the message
      const result = await this.whatsappService.sendMessage(
        message.to,
        message.text,
        { sessionId: message.sessionId }
      );

      this.logger.info('Message retry successful', {
        correlationId,
        originalMessageId: id,
        newMessageId: result.messageId,
        duration: Date.now() - startTime
      });

      const response: ApiResponse<typeof result> = {
        success: true,
        data: result,
        correlationId,
        timestamp: new Date()
      };

      res.status(200).json(response);
    } catch (error) {
      this.logger.error('Failed to retry message:', error, {
        correlationId,
        messageId: req.params.id,
        duration: Date.now() - startTime
      });

      const response: ApiResponse<null> = {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to retry message',
        correlationId,
        timestamp: new Date()
      };

      res.status(500).json(response);
    }
  };

  /**
   * Get message statistics
   * GET /api/v1/messages/stats
   */
  public getMessageStats = async (req: RequestWithCorrelation, res: Response): Promise<void> => {
    const correlationId = req.correlationId;
    const startTime = Date.now();

    try {
      const {
        sessionId,
        startDate,
        endDate
      } = req.query as { sessionId?: string; startDate?: string; endDate?: string };

      this.logger.info('Message stats request received', {
        correlationId,
        ...(sessionId && { sessionId }),
        ...(startDate && { startDate }),
        ...(endDate && { endDate })
      });

      // Build date filter
      const dateFilter: DateFilter = {};
      if (startDate || endDate) {
        if (startDate) dateFilter.$gte = new Date(startDate);
        if (endDate) dateFilter.$lte = new Date(endDate);
      }

      // Build aggregation pipeline
      const pipeline: PipelineStage[] = [];

      if (sessionId || Object.keys(dateFilter).length > 0) {
        const matchStage: MatchStage = {};
        if (sessionId) matchStage.sessionId = sessionId;
        if (Object.keys(dateFilter).length > 0) matchStage.sentAt = dateFilter;
        pipeline.push({ $match: matchStage });
      }

      pipeline.push({
        $group: {
          _id: '$status',
          count: { $sum: 1 },
          avgRetryCount: { $avg: { $ifNull: ['$retryCount', 0] } }
        }
      });

      const [stats, totalCount] = await Promise.all([
        Message.aggregate(pipeline),
        Message.countDocuments(sessionId ? { sessionId } : {})
      ]);

      // Format the response
      const formattedStats = {
        total: totalCount,
        byStatus: Object.values(MessageStatus).reduce((acc, status) => {
          const stat = stats.find(s => s._id === status);
          acc[status] = {
            count: stat?.count || 0,
            avgRetryCount: stat?.avgRetryCount || 0
          };
          return acc;
        }, {} as Record<string, { count: number; avgRetryCount: number }>),
        successRate: totalCount > 0 ? 
          ((stats.find(s => s._id === MessageStatus.DELIVERED)?.count || 0) / totalCount * 100).toFixed(2) + '%' :
          '0%'
      };

      const response: ApiResponse<typeof formattedStats> = {
        success: true,
        data: formattedStats,
        correlationId,
        timestamp: new Date()
      };

      this.logger.info('Message stats retrieved successfully', {
        correlationId,
        totalMessages: totalCount,
        duration: Date.now() - startTime
      });

      res.status(200).json(response);
    } catch (error) {
      this.logger.error('Failed to retrieve message stats:', error, {
        correlationId,
        duration: Date.now() - startTime
      });

      const response: ApiResponse<null> = {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to retrieve message stats',
        correlationId,
        timestamp: new Date()
      };

      res.status(500).json(response);
    }
  };
}
