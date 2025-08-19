/**
 * Logging utility for WhatsApp Private Messaging Service
 * 
 * @fileoverview Centralized logging using Winston with structured logging,
 * correlation IDs, and different log levels for development and production.
 */

import winston from 'winston';
import { Request, Response, NextFunction } from 'express';
import { RequestWithCorrelation } from '../types';
import { isDevelopment } from '../config/index';

/**
 * Log levels for the application
 */
export enum LogLevel {
  ERROR = 'error',
  WARN = 'warn',
  INFO = 'info',
  HTTP = 'http',
  VERBOSE = 'verbose',
  DEBUG = 'debug',
  SILLY = 'silly'
}

/**
 * Interface for structured log metadata
 */
export interface LogMetadata {
  correlationId?: string | undefined;
  sessionId?: string | undefined;
  messageId?: string | undefined;
  userId?: string | undefined;
  operation?: string | undefined;
  duration?: number | undefined;
  [key: string]: unknown;
}

/**
 * Logger class wrapper around Winston
 */
export class Logger {
  private static instance: Logger;
  private logger: winston.Logger;

  private constructor() {
    this.logger = this.createLogger();
  }

  /**
   * Get singleton instance
   */
  public static getInstance(): Logger {
    if (!Logger.instance) {
      Logger.instance = new Logger();
    }
    return Logger.instance;
  }

  /**
   * Create Winston logger instance
   */
  private createLogger(): winston.Logger {
    // Console format for development
    const consoleFormat = winston.format.combine(
      winston.format.timestamp(),
      winston.format.errors({ stack: true }),
      winston.format.colorize(),
      winston.format.printf(({ timestamp, level, message, ...meta }) => {
        const metaStr = Object.keys(meta).length ? JSON.stringify(meta, null, 2) : '';
        return `${timestamp} [${level}]: ${message} ${metaStr}`;
      })
    );

    // JSON format for production
    const jsonFormat = winston.format.combine(
      winston.format.timestamp(),
      winston.format.errors({ stack: true }),
      winston.format.json()
    );

    const transports: winston.transport[] = [];

    // Console transport
    transports.push(
      new winston.transports.Console({
        level: isDevelopment() ? LogLevel.DEBUG : LogLevel.INFO,
        format: isDevelopment() ? consoleFormat : jsonFormat
      })
    );

    // File transports for production
    if (!isDevelopment()) {
      transports.push(
        new winston.transports.File({
          filename: 'logs/error.log',
          level: LogLevel.ERROR,
          format: jsonFormat,
          maxsize: 5242880, // 5MB
          maxFiles: 5
        }),
        new winston.transports.File({
          filename: 'logs/combined.log',
          format: jsonFormat,
          maxsize: 5242880, // 5MB
          maxFiles: 5
        })
      );
    }

    return winston.createLogger({
      level: isDevelopment() ? LogLevel.DEBUG : LogLevel.INFO,
      transports,
      exitOnError: false,
      // Handle uncaught exceptions and rejections
      exceptionHandlers: [
        new winston.transports.File({ filename: 'logs/exceptions.log' })
      ],
      rejectionHandlers: [
        new winston.transports.File({ filename: 'logs/rejections.log' })
      ]
    });
  }

  /**
   * Log error message
   */
  public error(message: string, error?: Error | unknown, metadata: LogMetadata = {}): void {
    this.logger.error(message, {
      ...metadata,
      error: error instanceof Error ? {
        name: error.name,
        message: error.message,
        stack: error.stack
      } : error
    });
  }

  /**
   * Log warning message
   */
  public warn(message: string, metadata: LogMetadata = {}): void {
    this.logger.warn(message, metadata);
  }

  /**
   * Log info message
   */
  public info(message: string, metadata: LogMetadata = {}): void {
    this.logger.info(message, metadata);
  }

  /**
   * Log HTTP request/response
   */
  public http(message: string, metadata: LogMetadata = {}): void {
    this.logger.http(message, metadata);
  }

  /**
   * Log verbose message
   */
  public verbose(message: string, metadata: LogMetadata = {}): void {
    this.logger.verbose(message, metadata);
  }

  /**
   * Log debug message
   */
  public debug(message: string, metadata: LogMetadata = {}): void {
    this.logger.debug(message, metadata);
  }

  /**
   * Log with custom level
   */
  public log(level: LogLevel, message: string, metadata: LogMetadata = {}): void {
    this.logger.log(level, message, metadata);
  }

  /**
   * Create a child logger with default metadata
   */
  public child(defaultMetadata: LogMetadata): Logger {
    const childLogger = new Logger();
    childLogger.logger = this.logger.child(defaultMetadata);
    return childLogger;
  }

  /**
   * Start timing an operation
   */
  public startTimer(): winston.Profiler {
    return this.logger.startTimer();
  }

  /**
   * Create correlation ID for request tracking
   */
  public static createCorrelationId(): string {
    return `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
  }

  /**
   * Log the start of an operation
   */
  public logOperationStart(operation: string, metadata: LogMetadata = {}): winston.Profiler {
    this.info(`Starting ${operation}`, { ...metadata, operation });
    return this.startTimer();
  }

  /**
   * Log the completion of an operation
   */
  public logOperationComplete(
    timer: winston.Profiler, 
    operation: string, 
    metadata: LogMetadata = {}
  ): void {
    timer.done({
      message: `Completed ${operation}`,
      operation,
      ...metadata
    });
  }

  /**
   * Log the failure of an operation
   */
  public logOperationError(
    operation: string, 
    error: Error | unknown, 
    metadata: LogMetadata = {}
  ): void {
    this.error(`Failed ${operation}`, error, { ...metadata, operation });
  }
}

/**
 * Express middleware for request logging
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
