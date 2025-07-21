/**
 * WhatsApp Service Manager
 *
 * @fileoverview Core service for managing multiple WhatsApp sessions using
 * whatsapp-web.js with RemoteAuthStrategy and MongoDB persistence.
 */

import {Client, LocalAuth, RemoteAuth} from 'whatsapp-web.js';
import {MongoStore} from 'wwebjs-mongo';
import mongoose from 'mongoose';
import QRCode from 'qrcode';
import {v4 as uuidv4} from 'uuid';
import {EventEmitter} from 'events';

import {
  MessageAck,
  MessageError,
  MessageFilters,
  MessageStatus,
  PrivateMessage,
  SessionFilters,
  SessionInfo,
  SessionStatus,
  WebhookEventType
} from '../types/index';
import {Message, Session} from '../models/index';
import {getConfig} from '../config/index';
import {Logger} from '../utils/logger';

/**
 * Interface for message sending options
 */
export interface SendMessageOptions {
  sessionId?: string;
  correlationId?: string;
  templateId?: string;
  templateVariables?: Record<string, string>;
}

/**
 * Interface for session creation options
 */
export interface CreateSessionOptions {
  sessionId?: string;
  webhookUrl?: string;
  metadata?: Record<string, unknown>;
}

/**
 * WhatsApp Service Manager class
 */
export class WhatsAppService extends EventEmitter {
  private static instance: WhatsAppService;
  private clients: Map<string, Client> = new Map();
  private logger = Logger.getInstance();
  private config = getConfig();
  private mongoStore: typeof MongoStore | null = null;

  private constructor() {
    super();
    this.initializeMongoStore();
    this.restoreActiveSessions();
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
   * Restore active sessions from database on startup
   */
  private async restoreActiveSessions(): Promise<void> {
    try {
      const activeSessions = await Session.find({
        isActive: true,
        status: { $in: [SessionStatus.READY, SessionStatus.AUTHENTICATED] }
      });

      this.logger.info(`Restoring ${activeSessions.length} active sessions...`);

      for (const session of activeSessions) {
        try {
          // Create WhatsApp client
          const client = new Client({
            authStrategy: this.mongoStore ?
              new RemoteAuth({
                store: this.mongoStore,
                clientId: session.sessionId,
                dataPath: './.wwebjs_auth',
                backupSyncIntervalMs: 300000 // 5 minutes
              }) :
              new LocalAuth({
                clientId: session.sessionId,
                dataPath: './.wwebjs_auth'
              }),
            puppeteer: {
              headless: this.config.puppeteer.headless,
              args: this.config.puppeteer.args
            }
          });

          // Set up event handlers
          this.setupClientEventHandlers(client, session.sessionId);

          // Store client instance
          this.clients.set(session.sessionId, client);

          // Initialize client
          await client.initialize();

          this.logger.info(`Restored session: ${session.sessionId}`);
        } catch (error) {
          this.logger.error(`Failed to restore session ${session.sessionId}:`, error);
          // Mark session as disconnected if restoration fails
          await Session.findOneAndUpdate(
            { sessionId: session.sessionId },
            {
              status: SessionStatus.DISCONNECTED,
              isActive: false,
              lastActivity: new Date()
            }
          );
        }
      }
    } catch (error) {
      this.logger.error('Failed to restore active sessions:', error);
    }
  }

  /**
   * Create a new WhatsApp session
   */
  public async createSession(options: CreateSessionOptions = {}): Promise<SessionInfo> {
    const sessionId = options.sessionId || uuidv4();

    // Check if session already exists
    const existingSession = await Session.findBySessionId(sessionId);
    if (existingSession) {
      throw new Error(`Session with ID ${sessionId} already exists`);
    }

    // Check session limit
    const activeSessionCount = await Session.countActiveSessions();
    if (activeSessionCount >= this.config.maxSessions) {
      throw new Error(`Maximum session limit (${this.config.maxSessions}) reached`);
    }

    try {
      // Create session document
      const sessionDoc = new Session({
        sessionId,
        status: SessionStatus.INITIALIZING,
        isActive: false,
        metadata: options.metadata || {},
        createdAt: new Date(),
        lastActivity: new Date()
      });

      await sessionDoc.save();

      // Create WhatsApp client
      const client = new Client({
        authStrategy: this.mongoStore ?
          new RemoteAuth({
            store: this.mongoStore,
            clientId: sessionId,
            dataPath: './.wwebjs_auth',
            backupSyncIntervalMs: 300000 // 5 minutes
          }) :
          new LocalAuth({
            clientId: sessionId,
            dataPath: './.wwebjs_auth'
          }),
        puppeteer: {
          headless: this.config.puppeteer.headless,
          args: this.config.puppeteer.args
        }
      });

      // Set up event handlers
      this.setupClientEventHandlers(client, sessionId);

      // Store client instance
      this.clients.set(sessionId, client);

      // Initialize client
      await client.initialize();

      this.logger.info(`WhatsApp session created: ${sessionId}`);

      return {
        sessionId,
        status: SessionStatus.INITIALIZING,
        createdAt: sessionDoc.createdAt,
        lastActivity: sessionDoc.lastActivity,
        isActive: false,
        ...(sessionDoc.metadata && {metadata: sessionDoc.metadata})
      };
    } catch (error) {
      this.logger.error(`Failed to create session ${sessionId}:`, error);

      // Cleanup on failure
      await this.cleanupSession(sessionId);

      throw error;
    }
  }

  /**
   * Set up event handlers for WhatsApp client
   */
  private setupClientEventHandlers(client: Client, sessionId: string): void {
    client.on('qr', async (qr: string) => {
      try {
        const qrCode = await QRCode.toDataURL(qr);
        await this.updateSessionStatus(sessionId, SessionStatus.QR_SCAN_REQUIRED, qrCode);

        this.emit('session:qr_received', {
          type: WebhookEventType.SESSION_QR_RECEIVED,
          timestamp: new Date(),
          sessionId,
          data: {
            status: SessionStatus.QR_SCAN_REQUIRED,
            qrCode
          }
        });

        this.logger.info(`QR code generated for session: ${sessionId}`);
      } catch (error) {
        this.logger.error(`Failed to generate QR code for session ${sessionId}:`, error);
      }
    });

    client.on('authenticated', async () => {
      try {
        await this.updateSessionStatus(sessionId, SessionStatus.AUTHENTICATED);
        this.logger.info(`Session authenticated: ${sessionId}`);
      } catch (error) {
        this.logger.error(`Failed to update session status to authenticated ${sessionId}:`, error);
      }
    });

    client.on('auth_failure', async (msg: string) => {
      try {
        await this.updateSessionStatus(sessionId, SessionStatus.FAILED);

        this.emit('session:auth_failure', {
          type: WebhookEventType.SESSION_AUTH_FAILURE,
          timestamp: new Date(),
          sessionId,
          data: {
            status: SessionStatus.FAILED,
            error: msg
          }
        });

        this.logger.error(`Authentication failed for session ${sessionId}: ${msg}`);
      } catch (error) {
        this.logger.error(`Failed to handle auth failure for session ${sessionId}:`, error);
      }
    });

    client.on('ready', async () => {
      try {
        const clientInfo = client.info;
        const phoneNumber = clientInfo?.wid?.user;

        await this.updateSessionStatus(sessionId, SessionStatus.READY, undefined, phoneNumber);

        this.emit('session:ready', {
          type: WebhookEventType.SESSION_READY,
          timestamp: new Date(),
          sessionId,
          data: {
            status: SessionStatus.READY,
            phoneNumber
          }
        });

        this.logger.info(`Session ready: ${sessionId} (${phoneNumber})`);
      } catch (error) {
        this.logger.error(`Failed to handle ready event for session ${sessionId}:`, error);
      }
    });

    client.on('disconnected', async (reason: string) => {
      try {
        await this.updateSessionStatus(sessionId, SessionStatus.DISCONNECTED);

        this.emit('session:disconnected', {
          type: WebhookEventType.SESSION_DISCONNECTED,
          timestamp: new Date(),
          sessionId,
          data: {
            status: SessionStatus.DISCONNECTED,
            reason
          }
        });

        this.logger.warn(`Session disconnected: ${sessionId} - ${reason}`);

        // Remove client from active clients
        this.clients.delete(sessionId);
      } catch (error) {
        this.logger.error(`Failed to handle disconnect event for session ${sessionId}:`, error);
      }
    });

    // Handle message acknowledgments
    client.on('message_ack', async (msg, ack) => {
      try {
        await this.handleMessageAck(msg.id.id, ack);
      } catch (error) {
        this.logger.error(`Failed to handle message ACK for session ${sessionId}:`, error);
      }
    });

    // Handle incoming messages (for webhook notifications)
    client.on('message', async (msg) => {
      try {
        // Only handle direct messages, not group messages
        if (msg.from.includes('@c.us')) {
          this.emit('message:received', {
            type: WebhookEventType.MESSAGE_RECEIVED,
            timestamp: new Date(),
            sessionId,
            data: {
              from: msg.from,
              text: msg.body,
              timestamp: new Date(msg.timestamp * 1000)
            }
          });
        }
      } catch (error) {
        this.logger.error(`Failed to handle incoming message for session ${sessionId}:`, error);
      }
    });
  }

  /**
   * Update session status in database
   */
  private async updateSessionStatus(
    sessionId: string,
    status: SessionStatus,
    qrCode?: string,
    phoneNumber?: string
  ): Promise<void> {
    const updateData: any = {
      status,
      lastActivity: new Date()
    };

    if (qrCode !== undefined) {
      updateData.qrCode = qrCode;
    }

    if (phoneNumber) {
      updateData.phoneNumber = phoneNumber;
    }

    if (status === SessionStatus.READY || status === SessionStatus.AUTHENTICATED) {
      updateData.isActive = true;
      updateData.$unset = {qrCode: 1};
    } else if (status === SessionStatus.DISCONNECTED || status === SessionStatus.FAILED) {
      updateData.isActive = false;
    }

    // Remove the session check that causes the error
    const updatedSession = await Session.findOneAndUpdate(
      {sessionId},
      updateData,
      {new: true}
    );

    if (!updatedSession) {
      throw new Error(`Session not found: ${sessionId}`);
    }
  }

  /**
   * Send a private message
   */
  public async sendMessage(
    to: string,
    text: string,
    options: SendMessageOptions = {}
  ): Promise<PrivateMessage> {
    // Validate recipient format
    if (!to.includes('@c.us')) {
      throw new Error('Invalid recipient format. Must be in format: phoneNumber@c.us');
    }

    // Get session to use
    const sessionId = options.sessionId || await this.getAvailableSessionId();
    if (!sessionId) {
      throw new Error('No available WhatsApp sessions');
    }

    // Use findOne instead of findBySessionId
    const session = await Session.findOne({ sessionId }).exec();
    if (!session) {
      throw new Error(`Session not found in database: ${sessionId}`);
    }

    if (session.status !== SessionStatus.READY || !session.isActive) {
      throw new Error(`Session not ready for messaging: ${sessionId}. Status: ${session.status}, Active: ${session.isActive}`);
    }

    const client = this.clients.get(sessionId);
    if (!client) {
      throw new Error(`WhatsApp client not found for session: ${sessionId}`);
    }

    // Check if client is actually ready
    const clientState = await client.getState();
    if (clientState !== 'CONNECTED') {
      throw new Error(`WhatsApp client not connected for session: ${sessionId}. State: ${clientState}`);
    }

    const messageId = uuidv4();
    const now = new Date();

    // Create message document
    // TODO: history later
    // const messageDoc = new Message({
    //   messageId,
    //   sessionId,
    //   to,
    //   text,
    //   status: MessageStatus.PENDING,
    //   sentAt: now,
    //   correlationId: options.correlationId,
    //   templateId: options.templateId,
    //   templateVariables: options.templateVariables
    // });

    try {
      // await messageDoc.save();

      // Send message via WhatsApp
      await client.sendMessage(to, text);

      // Update message status with WhatsApp message ID
      // messageDoc.status = MessageStatus.SENT;
      // messageDoc.ack = MessageAck.ACK_SERVER;
      // await messageDoc.save();

      this.emit('message:sent', {
        type: WebhookEventType.MESSAGE_SENT,
        timestamp: now,
        sessionId,
        correlationId: options.correlationId,
        data: {
          messageId,
          to,
          text,
          status: MessageStatus.SENT,
          ack: MessageAck.ACK_SERVER,
        }
      });

      this.logger.info(`Message sent: ${messageId} to ${to} via session ${sessionId}`);

      return {
        messageId,
        sessionId,
        to,
        text,
        status: MessageStatus.SENT,
        ack: MessageAck.ACK_SERVER,
        sentAt: now,
        ...(options.correlationId && {correlationId: options.correlationId}),
        ...(options.templateId && {templateId: options.templateId}),
        ...(options.templateVariables && {templateVariables: options.templateVariables})
      };
    } catch (error) {
      this.logger.error(`Failed to send message ${messageId} via session ${sessionId}:`, error);

      // Update message with error
      const errorInfo: MessageError = {
        code: 'SEND_FAILED',
        message: error instanceof Error ? error.message : 'Unknown error',
        timestamp: new Date(),
        retryable: true
      };

      // messageDoc.status = MessageStatus.FAILED;
      // messageDoc.error = errorInfo;
      // await messageDoc.save();

      this.emit('message:failed', {
        type: WebhookEventType.MESSAGE_FAILED,
        timestamp: new Date(),
        sessionId,
        correlationId: options.correlationId,
        data: {
          messageId,
          to,
          text,
          status: MessageStatus.FAILED,
          error: errorInfo
        }
      });

      throw error;
    }
  }

  /**
   * Handle message acknowledgment from WhatsApp
   */
  private async handleMessageAck(messageId: string, ack: MessageAck): Promise<void> {
    try {
      const message = await Message.findOne({'messageId': messageId});
      if (!message) {
        // Message might be from another source, ignore
        return;
      }

      const previousStatus = message.status;
      message.ack = ack;

      switch (ack) {
        case MessageAck.ACK_DEVICE:
          message.status = MessageStatus.DELIVERED;
          message.deliveredAt = new Date();
          break;
        case MessageAck.ACK_READ:
          message.status = MessageStatus.READ;
          message.readAt = new Date();
          break;
        case MessageAck.ACK_ERROR:
          message.status = MessageStatus.FAILED;
          message.error = {
            code: 'ACK_ERROR',
            message: 'Message acknowledgment error',
            timestamp: new Date(),
            retryable: true
          };
          break;
      }

      await message.save();

      // Emit webhook event if status changed
      if (message.status !== previousStatus) {
        const eventType = message.status === MessageStatus.DELIVERED
          ? WebhookEventType.MESSAGE_DELIVERED
          : message.status === MessageStatus.READ
            ? WebhookEventType.MESSAGE_READ
            : WebhookEventType.MESSAGE_FAILED;

        this.emit('message:status_changed', {
          type: eventType,
          timestamp: new Date(),
          sessionId: message.sessionId,
          correlationId: message.correlationId,
          data: {
            messageId: message.messageId,
            to: message.to,
            text: message.text,
            status: message.status,
            ack: message.ack,
            error: message.error
          }
        });
      }
    } catch (error) {
      this.logger.error(`Failed to handle message ACK:`, error);
    }
  }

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
    const session = await Session.findBySessionId(sessionId);
    if (!session) {
      return null;
    }

    return {
      sessionId: session.sessionId,
      status: session.status,
      createdAt: session.createdAt,
      lastActivity: session.lastActivity,
      isActive: session.isActive,
      ...(session.phoneNumber && {phoneNumber: session.phoneNumber}),
      ...(session.qrCode && {qrCode: session.qrCode}),
      ...(session.metadata && {metadata: session.metadata})
    };
  }

  /**
   * List all sessions with optional filtering
   */
  public async listSessions(
    page = 1,
    limit = 20,
    filters: SessionFilters = {}
  ): Promise<{ sessions: SessionInfo[]; total: number }> {
    const skip = (page - 1) * limit;

    const [sessions, total] = await Promise.all([
      Session.find(filters)
        .sort({lastActivity: -1})
        .skip(skip)
        .limit(limit)
        .exec(),
      Session.countDocuments(filters)
    ]);

    return {
      sessions: sessions.map(session => ({
        sessionId: session.sessionId,
        status: session.status,
        createdAt: session.createdAt,
        lastActivity: session.lastActivity,
        isActive: session.isActive,
        ...(session.phoneNumber && {phoneNumber: session.phoneNumber}),
        ...(session.qrCode && {qrCode: session.qrCode}),
        ...(session.metadata && {metadata: session.metadata})
      })),
      total
    };
  }

  /**
   * Logout and terminate a session
   */
  public async logoutSession(sessionId: string): Promise<void> {
    const client = this.clients.get(sessionId);
    if (client) {
      try {
        await client.logout();
        await client.destroy();
      } catch (error) {
        this.logger.error(`Error during client logout for session ${sessionId}:`, error);
      }

      this.clients.delete(sessionId);
    }

    // Update database
    await Session.findOneAndUpdate(
      {sessionId},
      {
        status: SessionStatus.DISCONNECTED,
        isActive: false,
        lastActivity: new Date()
      }
    );

    this.logger.info(`Session logged out: ${sessionId}`);
  }

  /**
   * Destroy/delete a session completely
   */
  public async destroySession(sessionId: string): Promise<void> {
    // First logout the session
    await this.logoutSession(sessionId);

    // Remove from database
    await Session.findOneAndDelete({sessionId});

    this.logger.info(`Session destroyed: ${sessionId}`);
  }

  /**
   * Get session QR code for authentication
   */
  public async getSessionQR(sessionId: string): Promise<string | null> {
    const session = await Session.findBySessionId(sessionId);
    if (!session) {
      return null;
    }

    return session.qrCode || null;
  }

  /**
   * Clean up session resources
   */
  private async cleanupSession(sessionId: string): Promise<void> {
    // Remove client
    const client = this.clients.get(sessionId);
    if (client) {
      try {
        await client.destroy();
      } catch (error) {
        this.logger.error(`Error destroying client for session ${sessionId}:`, error);
      }
      this.clients.delete(sessionId);
    }

    // Remove from database
    await Session.deleteOne({sessionId});
  }

  /**
   * Get message by ID
   */
  public async getMessageById(messageId: string): Promise<PrivateMessage | null> {
    const message = await Message.findByMessageId(messageId);
    if (!message) {
      return null;
    }

    return {
      messageId: message.messageId,
      sessionId: message.sessionId,
      to: message.to,
      text: message.text,
      status: message.status,
      ack: message.ack || MessageAck.ACK_PENDING,
      sentAt: message.sentAt,
      ...(message.deliveredAt && {deliveredAt: message.deliveredAt}),
      ...(message.readAt && {readAt: message.readAt}),
      ...(message.correlationId && {correlationId: message.correlationId}),
      ...(message.templateId && {templateId: message.templateId}),
      ...(message.templateVariables && {templateVariables: message.templateVariables}),
      ...(message.error && {error: message.error})
    };
  }

  /**
   * Get message history with filtering
   */
  public async getMessageHistory(filters: {
    sessionId?: string;
    to?: string;
    status?: MessageStatus;
    startDate?: Date;
    endDate?: Date;
    page?: number;
    limit?: number;
    sortBy?: string;
    sortOrder?: 'asc' | 'desc';
  }): Promise<{
    messages: PrivateMessage[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
    hasNext: boolean;
    hasPrevious: boolean;
  }> {
    const {
      sessionId,
      to,
      status,
      startDate,
      endDate,
      page = 1,
      limit = 20,
      sortBy = 'sentAt',
      sortOrder = 'desc'
    } = filters;

    // Build query
    const query: MessageFilters = {};
    if (sessionId) query.sessionId = sessionId;
    if (to) query.to = to;
    if (status) query.status = status;
    if (startDate || endDate) {
      query.sentAt = {};
      if (startDate) query.sentAt.$gte = startDate;
      if (endDate) query.sentAt.$lte = endDate;
    }

    const skip = (page - 1) * limit;
    const sortObj: Record<string, 1 | -1> = {};
    sortObj[sortBy] = sortOrder === 'desc' ? -1 : 1;

    const [messages, total] = await Promise.all([
      Message.find(query)
        .sort(sortObj)
        .skip(skip)
        .limit(limit)
        .exec(),
      Message.countDocuments(query)
    ]);

    const totalPages = Math.ceil(total / limit);

    return {
      messages: messages.map(msg => ({
        messageId: msg.messageId,
        sessionId: msg.sessionId,
        to: msg.to,
        text: msg.text,
        status: msg.status,
        ack: msg.ack || MessageAck.ACK_PENDING,
        sentAt: msg.sentAt,
        ...(msg.deliveredAt && {deliveredAt: msg.deliveredAt}),
        ...(msg.readAt && {readAt: msg.readAt}),
        ...(msg.correlationId && {correlationId: msg.correlationId}),
        ...(msg.templateId && {templateId: msg.templateId}),
        ...(msg.templateVariables && {templateVariables: msg.templateVariables}),
        ...(msg.error && {error: msg.error})
      })),
      total,
      page,
      limit,
      totalPages,
      hasNext: page < totalPages,
      hasPrevious: page > 1
    };
  }

  /**
   * Shutdown all sessions and cleanup
   */
  public async shutdown(): Promise<void> {
    this.logger.info('Shutting down WhatsApp service...');

    // Logout all active sessions
    const logoutPromises = Array.from(this.clients.keys()).map(sessionId =>
      this.logoutSession(sessionId)
    );

    await Promise.allSettled(logoutPromises);

    this.clients.clear();
    this.removeAllListeners();

    this.logger.info('WhatsApp service shutdown complete');
  }
}
