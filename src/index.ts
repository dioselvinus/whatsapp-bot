/**
 * Main application entry point
 *
 * @fileoverview Entry point for the WhatsApp Private Messaging Service.
 * Sets up the Express server, database connections, middleware, and routing.
 */

import express, { Application, Request, Response } from 'express';
import helmet from 'helmet';
import cors, { CorsOptionsDelegate } from 'cors';
import rateLimit from 'express-rate-limit';

import { getConfig } from './config/index';
import { DatabaseManager } from './models/index';
import { Logger, requestLogger } from './utils/logger';
import { WhatsAppService } from './services/whatsapp.service';

// Import routes
import { apiRoutes } from './routes/index';

/**
 * Application class
 */
class App {
  public app: Application;
  private logger = Logger.getInstance();
  private config = getConfig();
  private dbManager = DatabaseManager.getInstance();
  private whatsappService = WhatsAppService.getInstance();

  constructor() {
    this.app = express();
    this.initializeMiddleware();
    this.initializeRoutes();
    this.initializeErrorHandling();
  }

  /**
   * Initialize middleware
   */
  private initializeMiddleware(): void {
    // Security middleware
    this.app.use(helmet());

    // CORS configuration
    const allowedOrigins = this.config.corsOrigins;
    this.app.use(cors({
      origin: ((origin: string | undefined, callback: (err: Error | null, allow?: boolean) => void) => {
        if (!origin) return callback(null, true); // allow non-browser requests
        if (allowedOrigins.length === 0) {
          // If none configured, allow all in non-production, restrict in production
          if (this.config.environment !== 'production') return callback(null, true);
          return callback(new Error('CORS blocked'), false);
        }
        if (allowedOrigins.includes(origin)) return callback(null, true);
        return callback(new Error('CORS blocked'), false);
      }) as CorsOptionsDelegate,
      credentials: true
    }));

    // Rate limiting
    const rlCfg = this.config.rateLimit;
    if (rlCfg.trustProxy) {
      this.app.set('trust proxy', 1);
    }
    this.app.use(rateLimit({
      windowMs: rlCfg.windowMs,
      max: rlCfg.max,
      skipSuccessfulRequests: rlCfg.skipSuccessfulRequests,
      skipFailedRequests: rlCfg.skipFailedRequests,
      standardHeaders: true,
      legacyHeaders: false,
      keyGenerator: (req: Request): string => {
        const ip = req.ip || (req.headers['x-forwarded-for'] as string)?.toString().split(',')[0].trim() || req.socket.remoteAddress || 'unknown';
        const sessionField = rlCfg.sessionFieldName || 'sessionId';
        const sessionId =
          (req.body && (req.body as any)[sessionField]) ||
          (req.query && (req.query as any)[sessionField]) ||
          (req.params && (req.params as any)[sessionField]) ||
          undefined;
        const headerVal = rlCfg.headerName ? (req.headers[rlCfg.headerName.toLowerCase()] as string) : undefined;
        switch (rlCfg.keyStrategy) {
          case 'header':
            return headerVal || ip;
          case 'session':
            return sessionId || ip;
          case 'ip+session':
            return `${ip}:${sessionId || 'none'}`;
          case 'header+session':
            return `${headerVal || 'nohdr'}:${sessionId || 'none'}`;
          case 'ip':
          default:
            return ip;
        }
      }
    }));

    // Body parsing
    this.app.use(express.json({ limit: '10mb' }));
    this.app.use(express.urlencoded({ extended: true, limit: '10mb' }));

    // Request logging
    this.app.use(requestLogger);
  }

  /**
   * Initialize routes
   */
  private initializeRoutes(): void {
    // Health check endpoint
    this.app.get('/health', (_req: Request, res: Response) => {
      res.json({
        status: 'healthy',
        timestamp: new Date().toISOString(),
        environment: this.config.environment,
        database: this.dbManager.isDbConnected() ? 'connected' : 'disconnected'
      });
    });

    // API version prefix
    const apiV1 = '/api/v1';

    // Routes
    this.app.use(apiV1, apiRoutes);

    // 404 handler
    this.app.use('*', (req: Request, res: Response) => {
      res.status(404).json({
        success: false,
        error: 'Endpoint not found',
        path: req.originalUrl,
        method: req.method
      });
    });
  }

  /**
   * Initialize error handling
   */
  private initializeErrorHandling(): void {
    // Global error handler
    this.app.use((error: Error, req: express.Request, res: express.Response, _next: express.NextFunction) => {
      this.logger.error('Unhandled error in request:', error, {
        correlationId: (req as any).correlationId,
        method: req.method,
        url: req.url
      });

      const statusCode = (error as any).statusCode || 500;

      res.status(statusCode).json({
        success: false,
        error: this.config.environment === 'production'
          ? 'Internal server error'
          : error.message,
        correlationId: (req as any).correlationId,
        timestamp: new Date().toISOString()
      });
    });

    // Handle uncaught exceptions
    process.on('uncaughtException', (error: Error) => {
      this.logger.error('Uncaught Exception:', error);
      this.gracefulShutdown(1);
    });

    // Handle unhandled promise rejections
    process.on('unhandledRejection', (reason: any, promise: Promise<any>) => {
      this.logger.error('Unhandled Rejection:', reason, {
        promise: promise.toString()
      });
      this.gracefulShutdown(1);
    });

    // Handle process termination signals
    process.on('SIGTERM', () => {
      this.logger.info('SIGTERM received, starting graceful shutdown');
      this.gracefulShutdown(0);
    });

    process.on('SIGINT', () => {
      this.logger.info('SIGINT received, starting graceful shutdown');
      this.gracefulShutdown(0);
    });
  }

  /**
   * Start the application
   */
  public async start(): Promise<void> {
    try {
      // Connect to database
      this.logger.info('Connecting to database...');
      if (!this.config.mongoUri) {
        throw new Error('MongoDB URI is not configured');
      }
      await this.dbManager.connect(this.config.mongoUri);
      this.logger.info('Database connected successfully');

      // Start HTTP server
      const server = this.app.listen(this.config.port, () => {
        this.logger.info(`Server running on port ${this.config.port}`, {
          environment: this.config.environment,
          port: this.config.port
        });
      });

      // Store server reference for graceful shutdown
      (this as any).server = server;

      this.logger.info('WhatsApp Private Messaging Service started successfully');
    } catch (error) {
      this.logger.error('Failed to start application:', error);
      process.exit(1);
    }
  }

  /**
   * Graceful shutdown
   */
  private async gracefulShutdown(exitCode: number): Promise<void> {
    this.logger.info('Starting graceful shutdown...');

    try {
      // Close HTTP server
      if ((this as any).server) {
        await new Promise<void>((resolve) => {
          (this as any).server.close(() => {
            this.logger.info('HTTP server closed');
            resolve();
          });
        });
      }

      // Shutdown WhatsApp service
      await this.whatsappService.shutdown();

      // Disconnect from database
      await this.dbManager.disconnect();

      this.logger.info('Graceful shutdown completed');
      process.exit(exitCode);
    } catch (error) {
      this.logger.error('Error during graceful shutdown:', error);
      process.exit(1);
    }
  }
}

// Start the application
const app = new App();
app.start().catch((error) => {
  console.error('Failed to start application:', error);
  process.exit(1);
});

export default app;
