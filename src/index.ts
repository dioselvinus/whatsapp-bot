/**
 * Main application entry point
 *
 * @fileoverview Entry point for the WhatsApp Private Messaging Service.
 * Sets up the Express server, database connections, middleware, and routing.
 */

console.log('=== Starting WhatsApp Service ===');

import express, { Application, Request, Response } from 'express';
console.log('=== Express imported ===');
import { getConfig } from './config/index';
console.log('=== Config imported ===');
import { DatabaseManager } from './models/index';
console.log('=== DatabaseManager imported ===');
import { Logger } from './utils/logger';
console.log('=== Logger imported ===');
// import { WhatsAppService } from './services/whatsapp.service';
console.log('=== WhatsAppService import skipped ===');
// Try importing the full routes now that auth middleware is fixed
import apiRoutes from './app/routes';
console.log('=== API Routes imported ===');
import { RequestWithCorrelation } from './types';
console.log('=== Types imported ===');
import { initializeMiddleware } from './app/middleware';
console.log('=== Middleware imported ===');

console.log('=== All imports loaded ===');

console.log('=== About to create App instance ===');

/**
 * Application class
 */
class App {
  public app: Application;
  private server?: import('http').Server;
  private logger = Logger.getInstance();
  private config = getConfig();
  private dbManager = DatabaseManager.getInstance();
  // Delay creating the WhatsAppService instance until after DB connect to
  // avoid running initialization logic (which queries the DB) before
  // mongoose is connected.
  private whatsappService?: any;

  constructor() {
    console.log('=== App constructor called ===');
    this.app = express();
    // Centralized middleware initialization (security, cors, rate-limiting, parsers, logging)
    initializeMiddleware(this.app, this.config, this.logger);
    this.initializeRoutes();
    this.initializeErrorHandling();
    console.log('=== App constructor completed ===');
  }

  /**
   * Initialize routes
   */
  private initializeRoutes(): void {
    // Mount the properly composed API routes
    this.app.use('/', apiRoutes);

    // 404 handler for unmatched routes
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
      const correlationId = (req as RequestWithCorrelation).correlationId;
      this.logger.error('Unhandled error in request:', error, {
        correlationId,
        method: req.method,
        url: req.url
      });

      const statusCode = (error as unknown as { statusCode?: number }).statusCode || 500;

      res.status(statusCode).json({
        success: false,
        error: this.config.environment === 'production'
          ? 'Internal server error'
          : error.message,
        correlationId,
        timestamp: new Date().toISOString()
      });
    });

    // Handle uncaught exceptions
    process.on('uncaughtException', (error: Error) => {
      this.logger.error('Uncaught Exception:', error);
      this.gracefulShutdown(1);
    });

    // Handle unhandled promise rejections
    process.on('unhandledRejection', (reason: unknown, promise: Promise<unknown>) => {
      this.logger.error('Unhandled Rejection:', reason, {
        promise: String(promise)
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
    console.log('=== App.start() called ===');

    // Idempotence guard: if server is already running, don't start another listener
    try {
      if (this.server && (this.server as any).listening) {
        this.logger.info('App.start() called but server is already listening; skipping start');
        console.log('=== App.start(): server already listening - skipping ===');
        return;
      }
    } catch (err) {
      // If checking fails, continue with startup and let normal error handling apply
      this.logger.debug('App.start() idempotence check failed, continuing startup', { error: String(err) });
    }

    try {
      // Connect to database
      this.logger.info('Connecting to database...');
      console.log('=== About to check mongoUri ===');
      if (!this.config.mongoUri) {
        throw new Error('MongoDB URI is not configured');
      }

      console.log('=== About to call DatabaseManager.connect ===', { mongoUri: this.config.mongoUri });
      this.logger.info('Calling DatabaseManager.connect', { mongoUri: this.config.mongoUri });
      await this.dbManager.connect(this.config.mongoUri);
      this.logger.info('DatabaseManager.connect resolved');
      console.log('=== DatabaseManager.connect completed ===');

      // Ensure DatabaseManager reports connected state before initializing services
      const maxWait = 10000; // ms
      const interval = 200; // ms
      const start = Date.now();
      while (!this.dbManager.isDbConnected() && Date.now() - start < maxWait) {
        this.logger.info('Waiting for DatabaseManager.isDbConnected', { elapsedMs: Date.now() - start, readyState: this.dbManager.getConnectionStatus() });
        console.log('=== Waiting for DB connected state ===', { elapsedMs: Date.now() - start, readyState: this.dbManager.getConnectionStatus() });
        // eslint-disable-next-line no-await-in-loop
        await new Promise((resolve) => setTimeout(resolve, interval));
      }

      console.log('=== After wait loop, isDbConnected:', this.dbManager.isDbConnected(), 'readyState:', this.dbManager.getConnectionStatus());

      if (!this.dbManager.isDbConnected()) {
        this.logger.warn('Database did not reach connected state in time; aborting startup', { readyState: this.dbManager.getConnectionStatus() });
        throw new Error('Database connection not established');
      }

      // Now that DB is confirmed connected, initialize/start the WhatsApp service
      // which depends on a live mongoose connection during initialization.
      this.logger.info('Database confirmed connected - initializing WhatsAppService');
      console.log('=== About to dynamic import WhatsAppService ===');
      // Dynamic import to avoid import-time initialization
      const { WhatsAppService } = await import('./services/whatsapp.service');
      console.log('=== WhatsAppService module imported ===');
      this.whatsappService = WhatsAppService.getInstance();
      console.log('=== WhatsAppService.getInstance() returned ===');

      this.logger.info('Database connected successfully');

      // Start HTTP server
      console.log('=== About to call app.listen on port', this.config.port, '===');
      const server = this.app.listen(this.config.port, () => {
        this.logger.info(`Server running on port ${this.config.port}`, {
          environment: this.config.environment,
          port: this.config.port
        });
        console.log('=== Server.listen callback executed ===');
      });

      // Store server reference for graceful shutdown
      this.server = server;

      this.logger.info('WhatsApp Private Messaging Service started successfully');
      console.log('=== App.start() completed successfully ===');
    } catch (error) {
      this.logger.error('Failed to start application:', error);
      console.error('=== App.start() error ===', error);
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
      if (this.server) {
        await new Promise<void>((resolve) => {
          this.server!.close(() => {
            this.logger.info('HTTP server closed');
            resolve();
          });
        });
      }

      // Shutdown WhatsApp service if it was initialized
      if (this.whatsappService) {
        await this.whatsappService.shutdown();
      }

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
console.log('=== About to create App instance ===');
const app = new App();
console.log('=== App instance created, calling start() ===');
app.start().catch((error) => {
  console.error('Failed to start application:', error);
  process.exit(1);
});

export default app;
