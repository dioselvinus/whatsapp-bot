import express, { Request } from 'express';
import helmet from 'helmet';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import { Logger } from '../utils/logger';
import { requestLogger } from '../utils/request-logger';
import { AppConfig } from '../types';

export const initializeMiddleware = (app: express.Application, config: AppConfig, logger: Logger): void => {
  logger.debug('Initializing middleware');
  // Security middleware
  app.use(helmet());

  // CORS configuration
  const allowedOrigins = config.corsOrigins;
  app.use(cors({
    origin: (origin: string | undefined, callback: (err: Error | null, allow?: boolean) => void) => {
      if (!origin) return callback(null, true); // allow non-browser requests
      if (allowedOrigins.length === 0) {
        if (config.environment !== 'production') return callback(null, true);
        return callback(new Error('CORS blocked'), false);
      }
      if (allowedOrigins.includes(origin)) return callback(null, true);
      return callback(new Error('CORS blocked'), false);
    },
    credentials: true
  }));

  // Rate limiting
  const rlCfg = config.rateLimit;
  if (rlCfg.trustProxy) { app.set('trust proxy', 1); }
  app.use(rateLimit({
    windowMs: rlCfg.windowMs,
    max: rlCfg.max,
    skipSuccessfulRequests: rlCfg.skipSuccessfulRequests,
    skipFailedRequests: rlCfg.skipFailedRequests,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req: Request): string => {
      const ip = req.ip || (req.headers['x-forwarded-for'] as string)?.toString().split(',')[0].trim() || req.socket.remoteAddress || 'unknown';
      const sessionField = rlCfg.sessionFieldName || 'sessionId';

      const body = req.body as Record<string, unknown> | undefined;
      const query = req.query as Record<string, unknown> | undefined;
      const params = req.params as Record<string, unknown> | undefined;

      const sessionId = (body && typeof body[sessionField] === 'string' ? (body[sessionField] as string) : undefined)
        || (query && typeof query[sessionField] === 'string' ? (query[sessionField] as string) : undefined)
        || (params && typeof params[sessionField] === 'string' ? (params[sessionField] as string) : undefined)
        || undefined;

      const headerVal = rlCfg.headerName ? (req.headers[rlCfg.headerName.toLowerCase()] as string | undefined) : undefined;
      switch (rlCfg.keyStrategy) {
        case 'header': return headerVal || ip;
        case 'session': return sessionId || ip;
        case 'ip+session': return `${ip}:${sessionId || 'none'}`;
        case 'header+session': return `${headerVal || 'nohdr'}:${sessionId || 'none'}`;
        case 'ip':
        default:
          return ip;
      }
    }
  }));

  // Body parsing
  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ extended: true, limit: '10mb' }));

  // Request logging
  app.use(requestLogger);
};
