import { Request, Response, NextFunction } from 'express';
import { RequestWithCorrelation } from '../types';
import { Logger } from './logger';

/**
 * Express middleware for request logging (extracted from logger to keep Logger class minimal)
 */
export const requestLogger = (req: Request, res: Response, next: NextFunction): void => {
  const logger = Logger.getInstance();
  const headerCorrelationId = req.headers['x-correlation-id'];
  const correlationId = (Array.isArray(headerCorrelationId) ? headerCorrelationId[0] : headerCorrelationId) || Logger.createCorrelationId();
  
  // Set correlation ID in request for downstream use
  (req as RequestWithCorrelation).correlationId = correlationId;
  
  // Add correlation ID to response headers
  res.setHeader('X-Correlation-ID', correlationId);

  const startTime = Date.now();
  
  logger.http('HTTP Request', {
    correlationId,
    method: req.method,
    url: req.url,
    userAgent: req.get('User-Agent'),
    ip: req.ip
  });

  // Log response when finished
  res.on('finish', () => {
    const duration = Date.now() - startTime;
    logger.http('HTTP Response', {
      correlationId,
      method: req.method,
      url: req.url,
      statusCode: res.statusCode,
      duration
    });
  });

  next();
};
