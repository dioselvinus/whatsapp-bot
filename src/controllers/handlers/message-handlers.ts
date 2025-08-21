import { Response } from 'express';
import { RequestWithCorrelation, ApiResponse, MessageStatus as MessageStatusEnum } from '../../types';
import { WhatsAppService } from '../../services/whatsapp.service';
import { Logger } from '../../utils/logger';
import { SendMessageOptions } from '../../types/service';
import { GetMessageHistoryResponseDto } from '../../dto';
import { SendMessageRequestDto } from '../../dto/messages';
import { PrivateMessage } from '../../types';
import { MessageHistoryQueryOptions, MessageHistoryService } from '../../services/messages/message-history.service';
import { MessageStatsService } from '../../services/messages/message-stats.service';
import { MessageStatsFilters } from '../../repositories/message.repository';
import { mapMessageToStatusDto } from '../helpers/message-mapper';
import { handleControllerError } from '../helpers/session-mapper';
import { Message } from '../../models';
import { mapMessageToDto } from '../../services/messages/helpers/map-lean-to-dto';

const historyService = new MessageHistoryService();
const statsService = new MessageStatsService();

export async function sendMessageHandler(req: RequestWithCorrelation, res: Response, whatsappService: WhatsAppService, logger: Logger): Promise<void> {
  const correlationId = req.correlationId;
  const startTime = Date.now();

  try {
    const body = req.body as unknown as SendMessageRequestDto;
    const logMeta = {
      correlationId,
      to: body.to,
      sessionId: body.sessionId as string | undefined,
      hasTemplate: !!body.templateId
    } as const;

    logger.info('Sending message request received', logMeta as unknown as Record<string, unknown>);

    const messageData: SendMessageRequestDto = body;

    const options: SendMessageOptions = {};
    if (messageData.sessionId) options.sessionId = messageData.sessionId;
    if (correlationId) options.correlationId = correlationId;
    if (messageData.templateId) options.templateId = messageData.templateId;
    if (messageData.templateVariables) options.templateVariables = messageData.templateVariables;

    const result = await whatsappService.sendMessage(
      messageData.to,
      messageData.text,
      options
    );

    logger.info('Message sent successfully', {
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
    const body = req.body as unknown as Record<string, unknown>;
    const errMeta: Record<string, unknown> = {
      correlationId,
      duration: Date.now() - startTime
    };
    if (typeof body?.['to'] === 'string') errMeta.to = body['to'];
    if (typeof body?.['sessionId'] === 'string') errMeta.sessionId = body['sessionId'];

    logger.error('Failed to send message:', error, errMeta);

    const response: ApiResponse<null> = {
      success: false,
      error: error instanceof Error ? error.message : 'Failed to send message',
      correlationId,
      timestamp: new Date()
    };

    res.status(500).json(response);
  }
}

export async function getMessageHistoryHandler(req: RequestWithCorrelation, res: Response, logger: Logger): Promise<void> {
  const correlationId = req.correlationId;
  const startTime = Date.now();

  try {
    const q = req.query as Record<string, string | undefined>;
    const sessionId = q.sessionId;
    const to = q.to;
    const status = q.status as MessageStatusEnum | undefined;
    const startDate = q.startDate ? new Date(q.startDate) : undefined;
    const endDate = q.endDate ? new Date(q.endDate) : undefined;
    const page = q.page ? parseInt(q.page, 10) || 1 : 1;
    const limit = q.limit ? parseInt(q.limit, 10) || 20 : 20;
    const sortBy = q.sortBy || 'sentAt';
    const sortOrder = (q.sortOrder === 'asc' ? 'asc' : 'desc') as 'asc' | 'desc';

    logger.info('Message history request received', {
      correlationId,
      ...(sessionId && { sessionId }),
      ...(to && { to }),
      ...(status && { status }),
      page,
      limit
    });

    const historyInput: MessageHistoryQueryOptions = { page, limit, sortBy, sortOrder };
    if (sessionId) historyInput.sessionId = sessionId;
    if (to) historyInput.to = to;
    if (status) historyInput.status = status;
    if (startDate) historyInput.startDate = startDate;
    if (endDate) historyInput.endDate = endDate;
    const history = await historyService.getHistory(historyInput);

    const response: ApiResponse<GetMessageHistoryResponseDto> = {
      success: true,
      data: {
        messages: history.messages.map((m: PrivateMessage) => mapMessageToDto(m)),
        total: history.total,
        page: history.page,
        limit: history.limit,
        totalPages: history.totalPages,
        hasNext: history.hasNext,
        hasPrevious: history.hasPrevious
      },
      correlationId,
      timestamp: new Date()
    };

    logger.info('Message history retrieved successfully', {
      correlationId,
      messageCount: history.messages.length,
      totalCount: history.total,
      page,
      duration: Date.now() - startTime
    });

    res.status(200).json(response);
  } catch (error) {
    handleControllerError(Logger.getInstance(), error, req.correlationId, startTime, res, 'Failed to retrieve message history');
  }
}

export async function getMessageStatusHandler(req: RequestWithCorrelation, res: Response, logger: Logger): Promise<void> {
  const correlationId = req.correlationId;
  const startTime = Date.now();

  try {
    const { id } = req.params as { id: string };

    logger.info('Message status request received', {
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

    const response: ApiResponse<unknown> = {
      success: true,
      data: mapMessageToStatusDto(message),
      correlationId,
      timestamp: new Date()
    };

    logger.info('Message status retrieved successfully', {
      correlationId,
      messageId: id,
      status: message.status,
      duration: Date.now() - startTime
    });

    res.status(200).json(response);
  } catch (error) {
    handleControllerError(Logger.getInstance(), error, req.correlationId, startTime, res, 'Failed to retrieve message status');
  }
}

export async function retryMessageHandler(req: RequestWithCorrelation, res: Response, whatsappService: WhatsAppService, logger: Logger): Promise<void> {
  const correlationId = req.correlationId;
  const startTime = Date.now();

  try {
    const { id } = req.params as { id: string };

    logger.info('Message retry request received', {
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

    if (message.status !== MessageStatusEnum.FAILED) {
      const response: ApiResponse<null> = {
        success: false,
        error: 'Only failed messages can be retried',
        correlationId,
        timestamp: new Date()
      };

      res.status(400).json(response);
      return;
    }

    // Block retry for certain sensitive categories
    if (message.isSensitive && message.sensitiveCategory) {
      const cfg = (await import('../../config')).getConfig().sensitivity;
      if (cfg && Array.isArray(cfg.blockRetryCategories) && cfg.blockRetryCategories.includes(message.sensitiveCategory)) {
        const response: ApiResponse<null> = {
          success: false,
          error: `Retry blocked for sensitive category: ${message.sensitiveCategory}`,
          correlationId,
          timestamp: new Date()
        };
        res.status(400).json(response);
        return;
      }
    }

    const result = await whatsappService.retryMessage(id);

    logger.info('Message retry successful', {
      correlationId,
      originalMessageId: id,
      newMessageId: result.messageId,
      parentMessageId: result.parentMessageId,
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
    handleControllerError(Logger.getInstance(), error, req.correlationId, startTime, res, 'Failed to retry message');
  }
}

export async function getMessageStatsHandler(req: RequestWithCorrelation, res: Response, logger: Logger): Promise<void> {
  const correlationId = req.correlationId;
  const startTime = Date.now();

  try {
    const rawQuery = req.query as Record<string, string | undefined>;
    const sessionId = rawQuery.sessionId;
    const startDate = rawQuery.startDate ? new Date(rawQuery.startDate) : undefined;
    const endDate = rawQuery.endDate ? new Date(rawQuery.endDate) : undefined;

    logger.info('Message stats request received', {
      correlationId,
      ...(sessionId && { sessionId }),
      ...(startDate && { startDate }),
      ...(endDate && { endDate })
    });

    const statsInput: MessageStatsFilters = {};
    if (sessionId) statsInput.sessionId = sessionId;
    if (startDate) statsInput.startDate = startDate;
    if (endDate) statsInput.endDate = endDate;
    const stats = await statsService.getStats(statsInput);
    const formattedStats = {
      total: stats.total,
      byStatus: stats.byStatus,
      successRate: stats.total ? ((stats.byStatus[MessageStatusEnum.DELIVERED] || 0) / stats.total * 100).toFixed(2) + '%' : '0%'
    };

    const response: ApiResponse<typeof formattedStats> = {
      success: true,
      data: formattedStats,
      correlationId,
      timestamp: new Date()
    };

    logger.info('Message stats retrieved successfully', { correlationId, totalMessages: stats.total, duration: Date.now() - startTime });

    res.status(200).json(response);
  } catch (error) {
    handleControllerError(Logger.getInstance(), error, req.correlationId, startTime, res, 'Failed to retrieve message stats');
  }
}
