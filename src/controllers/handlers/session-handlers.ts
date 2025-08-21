import { Response } from 'express';
import { RequestWithCorrelation, ApiResponse, SessionInfo } from '../../types';
import { SessionDoc } from '../../types/messages';
import { WhatsAppService } from '../../services/whatsapp.service';
import { Logger } from '../../utils/logger';
import { CreateSessionRequestDto, SessionInfoResponseDto } from '../../dto';
import { SessionLifecycleService, SessionConflictError } from '../../services/sessions/session-lifecycle.service';
import { getConfig } from '../../config';
import { mapSessionInfoToDto, handleControllerError } from '../helpers/session-mapper';
import { SessionStatsResult } from '../../services/sessions/session-stats.service';
import { Session } from '../../models';
import { validationSchemas } from '../../utils/validation';
import Joi from 'joi';

const lifecycleService = new SessionLifecycleService({ maxSessions: getConfig().maxSessions });

export async function createSessionHandler(req: RequestWithCorrelation, res: Response, whatsappService: WhatsAppService, logger: Logger): Promise<void> {
  const correlationId = req.correlationId;
  const startTime = Date.now();

  try {
    // Validate optional webhook fields early to avoid creating sessions with invalid webhook configs
    const { error: webhookError, value: webhookValue } = validationSchemas.updateSessionWebhook.validate(req.body, { abortEarly: false, stripUnknown: true, convert: true });
    if (webhookError) {
      const validationErrors = webhookError.details.map((d: Joi.ValidationErrorItem) => ({ field: d.path.join('.'), message: d.message, value: d.context?.value }));
      res.status(400).json({ success: false, error: 'Validation failed', errors: validationErrors, correlationId, timestamp: new Date() });
      return;
    }

    const body = req.body as unknown as Partial<CreateSessionRequestDto>;
    logger.info('Create session request received', {
      correlationId,
      sessionId: body?.sessionId
    });

    const sessionData: CreateSessionRequestDto = body as CreateSessionRequestDto;

    let result;
    try {
      result = await lifecycleService.create(sessionData.sessionId, sessionData.metadata);
    } catch (err) {
      if (err instanceof SessionConflictError) {
        const response: ApiResponse<null> = {
          success: false,
          error: err.message,
          correlationId,
          timestamp: new Date()
        };
        res.status(409).json(response);
        return;
      }
      throw err; // rethrow unknown errors to be handled by outer catch
    }

    // If webhook fields were provided and validated, persist them on the session BEFORE initializing the client
    if (webhookValue && Object.keys(webhookValue).length > 0) {
      const sanitizedSecret = typeof webhookValue.webhookSecret === 'string' && webhookValue.webhookSecret.trim() !== '' ? webhookValue.webhookSecret.trim() : undefined;
      await Session.findOneAndUpdate({ sessionId: result.sessionId }, { webhookUrl: webhookValue.webhookUrl, webhookSecret: sanitizedSecret, webhookEvents: webhookValue.webhookEvents || [] }).exec();
    }
    await whatsappService.initializeClientForSession(result.sessionId);

    logger.info('Session created successfully', {
      correlationId,
      sessionId: result.sessionId,
      status: result.status,
      duration: Date.now() - startTime
    });

    const response: ApiResponse<Record<string, unknown>> = {
      success: true,
      data: {
        sessionId: result.sessionId,
        status: result.status,
        createdAt: result.createdAt.toISOString()
      },
      correlationId,
      timestamp: new Date()
    };

    res.status(201).json(response);
  } catch (error) {
    logger.error('Failed to create session:', error, {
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
}

export async function getSessionsHandler(req: RequestWithCorrelation, res: Response, logger: Logger): Promise<void> {
  const correlationId = req.correlationId;
  const startTime = Date.now();

  try {
    const query = req.query as Record<string, string | undefined>;
    const page = query.page ? parseInt(query.page, 10) || 1 : 1;
    const limit = query.limit ? Math.min(100, Math.max(1, parseInt(query.limit, 10) || 20)) : 20;
    const skip = (page - 1) * limit;

    logger.info('Get sessions request received', { correlationId, page, limit });

    const sessionRepo = await import('../../repositories/session.repository');
    const [sessions, total] = await Promise.all([
      sessionRepo.listSessions({}, skip, limit),
      sessionRepo.countSessions({})
    ]);

    const totalPages = Math.ceil(total / limit);

    const response: ApiResponse<{ sessions: SessionInfoResponseDto[]; total: number; page: number; limit: number; totalPages: number; hasNext: boolean; hasPrevious: boolean }> = {
      success: true,
      data: {
        sessions: sessions.map((s: SessionDoc) => mapSessionInfoToDto(s as unknown as SessionInfo)),
        total,
        page,
        limit,
        totalPages,
        hasNext: page < totalPages,
        hasPrevious: page > 1
      },
      correlationId,
      timestamp: new Date()
    };

    logger.info('Sessions retrieved successfully', { correlationId, sessionCount: sessions.length, totalCount: total, page, duration: Date.now() - startTime });

    res.status(200).json(response);
  } catch (error) {
    handleControllerError(Logger.getInstance(), error, req.correlationId, startTime, res, 'Failed to retrieve sessions');
  }
}

export async function getSessionHandler(req: RequestWithCorrelation, res: Response, logger: Logger): Promise<void> {
  const correlationId = req.correlationId;
  const startTime = Date.now();

  try {
    const { id } = req.params as unknown as { id: string };

    logger.info('Get session request received', { correlationId, sessionId: id });

    const svc = new (await import('../../services/sessions/session-query.service')).SessionQueryService();
    const session = await svc.get(id);

    if (!session) {
      const response: ApiResponse<null> = { success: false, error: 'Session not found', correlationId, timestamp: new Date() };
      res.status(404).json(response);
      return;
    }

    const response: ApiResponse<SessionInfoResponseDto> = { success: true, data: mapSessionInfoToDto(session), correlationId, timestamp: new Date() };

    logger.info('Session retrieved successfully', { correlationId, sessionId: id, status: session.status, duration: Date.now() - startTime });

    res.status(200).json(response);
  } catch (error) {
    handleControllerError(Logger.getInstance(), error, req.correlationId, startTime, res, 'Failed to retrieve session');
  }
}

export async function deleteSessionHandler(req: RequestWithCorrelation, res: Response, whatsappService: WhatsAppService, logger: Logger): Promise<void> {
  const correlationId = req.correlationId;
  const startTime = Date.now();

  try {
    const { id } = req.params as unknown as { id: string };

    logger.info('Delete session request received', { correlationId, sessionId: id });

    await whatsappService.destroySession(id);

    logger.info('Session deleted successfully', { correlationId, sessionId: id, duration: Date.now() - startTime });

    const response: ApiResponse<{ sessionId: string }> = { success: true, data: { sessionId: id }, correlationId, timestamp: new Date() };

    res.status(200).json(response);
  } catch (error) {
    handleControllerError(Logger.getInstance(), error, req.correlationId, startTime, res, 'Failed to delete session');
  }
}

export async function getSessionQRHandler(req: RequestWithCorrelation, res: Response, whatsappService: WhatsAppService, logger: Logger): Promise<void> {
  const correlationId = req.correlationId;
  const startTime = Date.now();

  try {
    const { id } = req.params as unknown as { id: string };

    logger.info('Get session QR request received', { correlationId, sessionId: id });

    const qrCode = await whatsappService.getSessionQR(id);

    if (!qrCode) {
      const response: ApiResponse<null> = { success: false, error: 'QR code not available for this session', correlationId, timestamp: new Date() };
      res.status(404).json(response);
      return;
    }

    const response: ApiResponse<{ qrCode: string }> = { success: true, data: { qrCode }, correlationId, timestamp: new Date() };

    logger.info('Session QR retrieved successfully', { correlationId, sessionId: id, duration: Date.now() - startTime });

    res.status(200).json(response);
  } catch (error) {
    handleControllerError(Logger.getInstance(), error, req.correlationId, startTime, res, 'Failed to retrieve session QR');
  }
}

export async function restartSessionHandler(req: RequestWithCorrelation, res: Response, whatsappService: WhatsAppService, logger: Logger): Promise<void> {
  const correlationId = req.correlationId;
  const startTime = Date.now();

  try {
    const { id } = req.params as unknown as { id: string };

    logger.info('Restart session request received', { correlationId, sessionId: id });

    const sessionInfo = await whatsappService.getSessionInfo(id);

    if (!sessionInfo) {
      const response: ApiResponse<null> = { success: false, error: 'Session not found', correlationId, timestamp: new Date() };
      res.status(404).json(response);
      return;
    }

    await whatsappService.destroySession(id);
    const result = await lifecycleService.create(id);

    await whatsappService.initializeClientForSession(result.sessionId);

    logger.info('Session restarted successfully', { correlationId, sessionId: id, newStatus: result.status, duration: Date.now() - startTime });

    const response: ApiResponse<Record<string, unknown>> = { success: true, data: { sessionId: result.sessionId, status: result.status, createdAt: result.createdAt.toISOString() }, correlationId, timestamp: new Date() };

    res.status(200).json(response);
  } catch (error) {
    handleControllerError(Logger.getInstance(), error, req.correlationId, startTime, res, 'Failed to restart session');
  }
}

export async function getSessionStatsHandler(req: RequestWithCorrelation, res: Response, logger: Logger): Promise<void> {
  const correlationId = req.correlationId;
  const startTime = Date.now();

  try {
    const formattedStats = await (await import('../../services/sessions/session-stats.service')).SessionStatsService.prototype.getStats.call(new (await import('../../services/sessions/session-stats.service')).SessionStatsService());

    const response: ApiResponse<SessionStatsResult> = { success: true, data: formattedStats, correlationId, timestamp: new Date() };

    logger.info('Session stats retrieved successfully', { correlationId, totalSessions: formattedStats.total, duration: Date.now() - startTime });

    res.status(200).json(response);
  } catch (error) {
    handleControllerError(Logger.getInstance(), error, req.correlationId, startTime, res, 'Failed to retrieve session stats');
  }
}

export async function setSessionWebhookHandler(req: RequestWithCorrelation, res: Response, logger: Logger): Promise<void> {
  const correlationId = req.correlationId;
  const startTime = Date.now();

  try {
    const { id } = req.params as unknown as { id: string };
    // validate and sanitize using Joi schema
    const { error, value } = validationSchemas.sessionWebhook.validate(req.body, { abortEarly: false, stripUnknown: true, convert: true });

    if (error) {
      const validationErrors = error.details.map((d: Joi.ValidationErrorItem) => ({ field: d.path.join('.'), message: d.message, value: d.context?.value }));
      res.status(400).json({ success: false, error: 'Validation failed', errors: validationErrors, correlationId, timestamp: new Date() });
      return;
    }

    const body = value as { webhookUrl: string; webhookSecret?: string; webhookEvents?: string[] };

    // normalize secret: empty string => undefined
    const sanitizedSecret = body.webhookSecret && body.webhookSecret.trim() !== '' ? body.webhookSecret.trim() : undefined;

    // build update document including optional TLS fields
    const updateDoc: Record<string, unknown> = {
      webhookUrl: body.webhookUrl,
      webhookSecret: sanitizedSecret,
      webhookEvents: body.webhookEvents || []
    };

    // include optional TLS fields if provided
    if (typeof (body as any).webhookCaPem === 'string') updateDoc.webhookCaPem = (body as any).webhookCaPem.trim() === '' ? undefined : (body as any).webhookCaPem;
    if (typeof (body as any).webhookSslSkipVerify === 'boolean') updateDoc.webhookSslSkipVerify = (body as any).webhookSslSkipVerify;

    await Session.findOneAndUpdate(
      { sessionId: id },
      updateDoc,
      { upsert: false }
    ).exec();

    logger.info('Session webhook set', { correlationId, sessionId: id, webhookUrl: body.webhookUrl });

    res.status(200).json({ success: true, data: { sessionId: id, webhookUrl: body.webhookUrl }, correlationId, timestamp: new Date() });
  } catch (err) {
    handleControllerError(logger, err, correlationId, startTime, res, 'Failed to set session webhook');
  }
}

export async function updateSessionWebhookHandler(req: RequestWithCorrelation, res: Response, logger: Logger): Promise<void> {
  const correlationId = req.correlationId;
  const startTime = Date.now();

  try {
    const { id } = req.params as unknown as { id: string };
    const { error, value } = validationSchemas.updateSessionWebhook.validate(req.body, { abortEarly: false, stripUnknown: true, convert: true });

    if (error) {
      const validationErrors = error.details.map((d: Joi.ValidationErrorItem) => ({ field: d.path.join('.'), message: d.message, value: d.context?.value }));
      res.status(400).json({ success: false, error: 'Validation failed', errors: validationErrors, correlationId, timestamp: new Date() });
      return;
    }

    const body = value as { webhookUrl?: string; webhookSecret?: string; webhookEvents?: string[]; webhookCaPem?: string; webhookSslSkipVerify?: boolean };

    if (!body || Object.keys(body).length === 0) {
      res.status(400).json({ success: false, error: 'Nothing to update', correlationId, timestamp: new Date() });
      return;
    }

    const update: Record<string, unknown> = {};
    if (typeof body.webhookUrl === 'string') update.webhookUrl = body.webhookUrl;
    if (typeof body.webhookSecret === 'string') update.webhookSecret = body.webhookSecret.trim() === '' ? undefined : body.webhookSecret.trim();
    if (Array.isArray(body.webhookEvents)) update.webhookEvents = body.webhookEvents;
    if (typeof body.webhookCaPem === 'string') update.webhookCaPem = body.webhookCaPem.trim() === '' ? undefined : body.webhookCaPem;
    if (typeof body.webhookSslSkipVerify === 'boolean') update.webhookSslSkipVerify = body.webhookSslSkipVerify;

    // Remove undefined fields before update
    Object.keys(update).forEach(k => update[k] === undefined && delete update[k]);

    await Session.findOneAndUpdate({ sessionId: id }, { $set: update }).exec();

    logger.info('Session webhook updated', { correlationId, sessionId: id, update });

    res.status(200).json({ success: true, data: { sessionId: id }, correlationId, timestamp: new Date() });
  } catch (err) {
    handleControllerError(logger, err, correlationId, startTime, res, 'Failed to update session webhook');
  }
}

export async function clearSessionWebhookHandler(req: RequestWithCorrelation, res: Response, logger: Logger): Promise<void> {
  const correlationId = req.correlationId;
  const startTime = Date.now();

  try {
    const { id } = req.params as unknown as { id: string };

    await Session.findOneAndUpdate({ sessionId: id }, { $unset: { webhookUrl: 1, webhookSecret: 1, webhookEvents: 1, webhookCaPem: 1, webhookSslSkipVerify: 1 } }).exec();

    logger.info('Session webhook cleared', { correlationId, sessionId: id });

    res.status(200).json({ success: true, data: { sessionId: id }, correlationId, timestamp: new Date() });
  } catch (err) {
    handleControllerError(logger, err, correlationId, startTime, res, 'Failed to clear session webhook');
  }
}
