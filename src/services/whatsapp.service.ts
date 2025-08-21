/// <reference types="node" />
/**
 * WhatsApp Service Manager
 *
 * @fileoverview Core service for managing multiple WhatsApp sessions using
 * whatsapp-web.js with RemoteAuthStrategy and MongoDB persistence.
 */

import {MongoStore} from 'wwebjs-mongo';
import mongoose from 'mongoose';
import {EventEmitter} from 'events';

import { PrivateMessage, SessionFilters, SessionInfo } from '../types/index';
import { Session } from '../models/index';
import {getConfig} from '../config/index';
import {Logger} from '../utils/logger';
import { SendMessageOptions, CreateSessionOptions } from '../types/service';
import { ClientManager } from './whatsapp/client-manager';
import { MessageSender } from './whatsapp/message-sender';
import { RetryWorker } from './whatsapp/retry-worker';
import { SessionManager } from './whatsapp/session-manager';
import { MessageManager } from './whatsapp/message-manager';

/**
 * WhatsApp Service Manager class
 */
 export class WhatsAppService extends EventEmitter {
   private static instance: WhatsAppService;
  private clientManager!: ClientManager; // initialized in readyPromise
  private messageSender!: MessageSender; // initialized in readyPromise
  private sessionManager!: SessionManager;
  private messageManager!: MessageManager;
  private retryWorker: RetryWorker | null = null;
  private logger = Logger.getInstance();
  private config = getConfig();
  private mongoStore: typeof MongoStore | null = null;
  private readyPromise!: Promise<void>;

  private constructor() {
    super();
    this.readyPromise = this.initialize();
  }

  private async initialize(): Promise<void> {
    await this.initializeMongoStore();
    this.clientManager = new ClientManager({ logger: this.logger, mongoStore: this.mongoStore, emitter: this });
    this.messageSender = new MessageSender({
      logger: this.logger,
      emit: (e: string, p?: unknown): boolean => this.emit(e, p),
      getClient: (id: string) => this.clientManager.getClient(id),
      getAvailableSessionId: (): Promise<string | null> => this.getAvailableSessionId(),
      config: this.config
    });

    // Compose managers that provide single-responsibility APIs
    this.sessionManager = new SessionManager(this.clientManager, this.logger);
    this.messageManager = new MessageManager(this.messageSender, this.logger);

    // Start WebhookDispatcher using this service's emitter so session-level webhooks are delivered
    try {
      const { WebhookDispatcher } = await import('./webhooks/dispatcher');
      const dispatcher = new WebhookDispatcher({ webhooks: this.config.webhooks || [], emitter: this, logger: this.logger });
      dispatcher.start();
      this.logger.info('WebhookDispatcher started', { configured: this.config.webhooks ? this.config.webhooks.length : 0 });
    } catch (err) {
      this.logger.error('Failed to start WebhookDispatcher', err);
    }

    await this.clientManager.restoreActiveSessions().catch(err => this.logger.error('Restore active sessions failed', err));
    // Setup retry worker inline
    if (this.config.retryWorker?.enabled) {
      this.retryWorker = new RetryWorker({ logger: this.logger, sender: this.messageSender, config: { retryWorker: this.config.retryWorker, sensitivity: this.config.sensitivity } });
      this.retryWorker.start();
    }
  }

  // Provide explicit typings for event methods to satisfy TypeScript in this class
  public emit(event: string, ...args: unknown[]): boolean {
    // Delegate to EventEmitter implementation
    return (super.emit as unknown as (...a: unknown[]) => boolean)(event, ...args);
  }

  public removeAllListeners(): this {
    super.removeAllListeners();
    return this;
  }

  /**
   * Get singleton instance
   */
  public static getInstance(): WhatsAppService {
    if (!WhatsAppService.instance) {
      WhatsAppService.instance = new WhatsAppService();
    }
    return WhatsAppService.instance;
  }

  /**
   * Initialize MongoDB store for session persistence
   */
  private async initializeMongoStore(): Promise<void> {
    try {
      this.mongoStore = new MongoStore({
        mongoose: mongoose
      });
      this.logger.info('MongoDB store initialized for WhatsApp sessions');
    } catch (error) {
      this.logger.error('Failed to initialize MongoDB store:', error);
      throw error;
    }
  }

  /**
   * Create a new WhatsApp session
   */
  public async createSession(options: CreateSessionOptions = {}): Promise<SessionInfo> {
    await this.readyPromise;
    return this.sessionManager.createSession(options);
  }

  /**
   * Send a private message
   */
  public async sendMessage(to: string, text: string, options: SendMessageOptions = {}): Promise<PrivateMessage> {
      await this.readyPromise;
      return this.messageSender.send(to, text, options);
    }

  /**
   * Update session status in database
   */
  // updateSessionStatus removed (handled within ClientManager now)

  /**
   * Get an available session ID for sending messages
   */
  private async getAvailableSessionId(): Promise<string | null> {
    const activeSessions = await Session.findActiveSessions();
    if (activeSessions.length === 0) {
      return null;
    }

    // Return the first available session
    return activeSessions[0].sessionId;
  }

  /**
   * Get session information
   */
  public async getSessionInfo(sessionId: string): Promise<SessionInfo | null> {
     return this.sessionManager.getSessionInfo(sessionId);
    }

  /**
   * Initialize WhatsApp client for an existing session document.
   * Allows controllers to create the DB document first then initialize the client
   * without having whatsapp.service create the DB document again.
   */
  public async initializeClientForSession(sessionId: string): Promise<void> {
      await this.readyPromise;
     // delegate to SessionManager which uses ClientManager internally
     await this.sessionManager.initializeClientForSession(sessionId);
    }

  /**
   * List all sessions with optional filtering
   */
  public async listSessions(
    page = 1,
    limit = 20,
    filters: SessionFilters = {}
  ): Promise<{ sessions: SessionInfo[]; total: number }> {
    return this.sessionManager.listSessions(page, limit, filters);
   }

  /**
   * Logout and terminate a session
   */
  public async logoutSession(sessionId: string): Promise<void> {
      await this.readyPromise;
     await this.sessionManager.logout(sessionId);
    }

  /**
   * Destroy/delete a session completely
   */
  public async destroySession(sessionId: string): Promise<void> {
     // First logout the session
     await this.readyPromise;
    await this.sessionManager.destroy(sessionId);
   }

  /**
   * Get session QR code for authentication
   */
  public async getSessionQR(sessionId: string): Promise<string | null> {
    const info = await this.sessionManager.getSessionInfo(sessionId);
    return info?.qrCode ?? null;
   }

  /**
   * Retry a failed message (creates a new message linked to original)
   */
   public async retryMessage(originalId: string): Promise<PrivateMessage> {
    return this.messageManager.retryMessage(originalId);
   }

  /**
   * Shutdown all sessions and cleanup
   */
  public async shutdown(): Promise<void> {
    this.logger.info('Shutting down WhatsApp service...');

    if (this.retryWorker) { this.retryWorker.stop(); }
    await this.readyPromise;
    const logoutPromises = Array.from(this.clientManager.getAllClients().keys()).map(id => this.clientManager.logout(id));
    await Promise.allSettled(logoutPromises);
    this.removeAllListeners();

    this.logger.info('WhatsApp service shutdown complete');
  }
 }
