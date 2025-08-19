/**
 * Database models for WhatsApp Private Messaging Service
 * 
 * @fileoverview Mongoose schemas and models for managing sessions,
 * messages, and templates in MongoDB.
 */

import mongoose, { Schema, Document, Model } from 'mongoose';
import { Logger } from '../utils/logger';
import { 
  SessionStatus, 
  MessageStatus, 
  MessageAck, 
  SessionInfo, 
  PrivateMessage, 
  MessageTemplate 
} from '../types/index';

// Logger instance
const logger = Logger.getInstance();

/**
 * Static methods for Session model
 */
interface SessionMethods {
  updateActivity(): void;
  setQrCode(qrCode: string): void;
  setAuthenticated(phoneNumber?: string): void;
  setReady(): void;
  setDisconnected(): void;
  setFailed(): void;
}

interface SessionStatics {
  findBySessionId(sessionId: string): Promise<SessionDocument | null>;
  findActiveSessions(): Promise<SessionDocument[]>;
  findByPhoneNumber(phoneNumber: string): Promise<SessionDocument | null>;
  countActiveSessions(): Promise<number>;
}

interface MessageMethods {
  updateStatus(status: MessageStatus, ack?: MessageAck): void;
  setError(code: string, message: string, retryable?: boolean): void;
}

interface MessageStatics {
  findByMessageId(messageId: string): Promise<MessageDocument | null>;
  findBySessionId(sessionId: string, options?: {
    page?: number;
    limit?: number;
    sortBy?: string;
    sortOrder?: 'asc' | 'desc';
  }): Promise<MessageDocument[]>;
  findByRecipient(to: string, options?: {
    page?: number;
    limit?: number;
    sortBy?: string;
    sortOrder?: 'asc' | 'desc';
  }): Promise<MessageDocument[]>;
  findByCorrelationId(correlationId: string): Promise<MessageDocument[]>;
  findPendingMessages(): Promise<MessageDocument[]>;
  findFailedMessages(retryable?: boolean): Promise<MessageDocument[]>;
}

interface TemplateStatics {
  findByTemplateId(templateId: string): Promise<TemplateDocument | null>;
  findByCategory(category: string): Promise<TemplateDocument[]>;
  findActiveTemplates(): Promise<TemplateDocument[]>;
  findByName(name: string): Promise<TemplateDocument | null>;
}

/**
 * Session document interface extending MongoDB Document
 */
export interface SessionDocument extends Document, Omit<SessionInfo, 'sessionId'>, SessionMethods {
  sessionId: string;
}

/**
 * Message document interface extending MongoDB Document
 */
export interface MessageDocument extends Document, Omit<PrivateMessage, 'messageId'>, MessageMethods {
  messageId: string;
}

/**
 * Template document interface extending MongoDB Document
 */
export interface TemplateDocument extends Document, Omit<MessageTemplate, 'templateId'> {
  templateId: string;
}

/**
 * Session schema for WhatsApp sessions
 */
const sessionSchema = new Schema<SessionDocument>({
  sessionId: {
    type: String,
    required: true,
    unique: true,
    index: true
  },
  phoneNumber: {
    type: String,
    sparse: true,
    index: true
  },
  status: {
    type: String,
    enum: Object.values(SessionStatus),
    required: true,
    index: true
  },
  qrCode: {
    type: String,
    default: undefined
  },
  isActive: {
    type: Boolean,
    default: false,
    index: true
  },
  metadata: {
    type: Schema.Types.Mixed,
    default: {}
  },
  createdAt: {
    type: Date,
    default: Date.now,
    index: true
  },
  lastActivity: {
    type: Date,
    default: Date.now,
    index: true
  }
}, {
  timestamps: true,
  versionKey: false
});

/**
 * Message schema for private messages
 */
const messageSchema = new Schema<MessageDocument>({
  messageId: {
    type: String,
    required: true,
    unique: true,
    index: true
  },
  sessionId: {
    type: String,
    required: true,
    index: true
  },
  to: {
    type: String,
    required: true,
    index: true
  },
  text: {
    type: String,
    required: true
  },
  // --- Sensitivity / redaction fields ---
  isSensitive: {
    type: Boolean,
    default: false,
    index: true
  },
  sensitiveCategory: {
    type: String,
    index: true,
    default: undefined
  },
  maskedText: {
    type: String,
    default: undefined
  },
  protectedFragments: [
    {
      originalType: { type: String, required: true },
      placeholder: { type: String, required: true },
      hash: { type: String, default: undefined },
      algo: { type: String, default: undefined },
      createdAt: { type: Date, default: Date.now }
    }
  ],
  // --- end sensitivity fields ---
  status: {
    type: String,
    enum: Object.values(MessageStatus),
    required: true,
    index: true
  },
  ack: {
    type: Number,
    enum: Object.values(MessageAck),
    default: undefined
  },
  sentAt: {
    type: Date,
    default: Date.now,
    index: true
  },
  deliveredAt: {
    type: Date,
    default: undefined
  },
  readAt: {
    type: Date,
    default: undefined
  },
  correlationId: {
    type: String,
    sparse: true,
    index: true
  },
  templateId: {
    type: String,
    sparse: true,
    index: true
  },
  templateVariables: {
    type: Schema.Types.Mixed,
    default: undefined
  },
  error: {
    code: String,
    message: String,
    timestamp: Date,
    retryable: Boolean
  },
  retryCount: {
    type: Number,
    default: 0,
    index: true
  },
  parentMessageId: {
    type: String,
    index: true,
    sparse: true
  },
  lastRetryAt: {
    type: Date,
    default: undefined
  }
}, {
  timestamps: true,
  versionKey: false
});

/**
 * Template schema for message templates
 */
const templateSchema = new Schema<TemplateDocument>({
  templateId: {
    type: String,
    required: true,
    unique: true,
    index: true
  },
  name: {
    type: String,
    required: true,
    index: true
  },
  content: {
    type: String,
    required: true
  },
  description: {
    type: String,
    default: undefined
  },
  category: {
    type: String,
    required: true,
    index: true
  },
  variables: [{
    name: {
      type: String,
      required: true
    },
    type: {
      type: String,
      enum: ['string', 'number', 'date'],
      required: true
    },
    required: {
      type: Boolean,
      required: true
    },
    description: String,
    defaultValue: String,
    pattern: String
  }],
  isActive: {
    type: Boolean,
    default: true,
    index: true
  }
}, {
  timestamps: true,
  versionKey: false
});

// Indexes for optimal query performance
sessionSchema.index({ status: 1, isActive: 1 });
sessionSchema.index({ lastActivity: 1 });
sessionSchema.index({ createdAt: -1 });

messageSchema.index({ sessionId: 1, sentAt: -1 });
messageSchema.index({ to: 1, sentAt: -1 });
messageSchema.index({ status: 1, sentAt: -1 });
messageSchema.index({ correlationId: 1 });
messageSchema.index({ templateId: 1 });
messageSchema.index({ sensitiveCategory: 1 });

templateSchema.index({ category: 1, isActive: 1 });
templateSchema.index({ name: 1 });

/**
 * Session model methods
 */
sessionSchema.methods.updateActivity = function(): void {
  this.lastActivity = new Date();
};

sessionSchema.methods.setQrCode = function(qrCode: string): void {
  this.qrCode = qrCode;
  this.status = SessionStatus.QR_SCAN_REQUIRED;
};

sessionSchema.methods.setAuthenticated = function(phoneNumber?: string): void {
  this.status = SessionStatus.AUTHENTICATED;
  this.isActive = true;
  if (phoneNumber) {
    this.phoneNumber = phoneNumber;
  }
  this.qrCode = undefined;
  this.updateActivity();
};

sessionSchema.methods.setReady = function(): void {
  this.status = SessionStatus.READY;
  this.isActive = true;
  this.updateActivity();
};

sessionSchema.methods.setDisconnected = function(): void {
  this.status = SessionStatus.DISCONNECTED;
  this.isActive = false;
  this.updateActivity();
};

sessionSchema.methods.setFailed = function(): void {
  this.status = SessionStatus.FAILED;
  this.isActive = false;
  this.updateActivity();
};

/**
 * Message model methods
 */
messageSchema.methods.updateStatus = function(status: MessageStatus, ack?: MessageAck): void {
  this.status = status;
  if (ack !== undefined) {
    this.ack = ack;
  }
  
  const now = new Date();
  switch (status) {
    case MessageStatus.DELIVERED:
      this.deliveredAt = now;
      break;
    case MessageStatus.READ:
      this.readAt = now;
      break;
  }
};

messageSchema.methods.setError = function(code: string, message: string, retryable = false): void {
  this.status = MessageStatus.FAILED;
  this.error = {
    code,
    message,
    timestamp: new Date(),
    retryable
  };
};

/**
 * Static methods for Session model - Optimized with query builders
 */
sessionSchema.statics.findBySessionId = function(sessionId: string): Promise<SessionDocument | null> {
  return this.findOne({ sessionId }).lean();
};

sessionSchema.statics.findActiveSessions = function(): Promise<SessionDocument[]> {
  return this.find({ 
    isActive: true, 
    status: { $in: [SessionStatus.READY, SessionStatus.AUTHENTICATED] } 
  }).lean();
};

sessionSchema.statics.findByPhoneNumber = function(phoneNumber: string): Promise<SessionDocument | null> {
  return this.findOne({ phoneNumber, isActive: true }).lean();
};

sessionSchema.statics.countActiveSessions = function(): Promise<number> {
  return this.countDocuments({ isActive: true });
};

/**
 * Static methods for Message model - Optimized with aggregation
 */
messageSchema.statics.findByMessageId = function(messageId: string): Promise<MessageDocument | null> {
  return this.findOne({ messageId }).lean();
};

messageSchema.statics.findBySessionId = function(sessionId: string, options: {
  page?: number;
  limit?: number;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
} = {}): Promise<MessageDocument[]> {
  const { page = 1, limit = 20, sortBy = 'sentAt', sortOrder = 'desc' } = options;
  const skip = (page - 1) * limit;
  const sort = { [sortBy]: sortOrder === 'desc' ? -1 : 1 };
  
  return this.find({ sessionId })
    .sort(sort)
    .skip(skip)
    .limit(limit)
    .lean();
};

messageSchema.statics.findByRecipient = function(to: string, options: {
  page?: number;
  limit?: number;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
} = {}): Promise<MessageDocument[]> {
  const { page = 1, limit = 20, sortBy = 'sentAt', sortOrder = 'desc' } = options;
  const skip = (page - 1) * limit;
  const sort = { [sortBy]: sortOrder === 'desc' ? -1 : 1 };
  
  return this.find({ to })
    .sort(sort)
    .skip(skip)
    .limit(limit)
    .lean();
};

messageSchema.statics.findByCorrelationId = function(correlationId: string): Promise<MessageDocument[]> {
  return this.find({ correlationId }).lean();
};

messageSchema.statics.findPendingMessages = function(): Promise<MessageDocument[]> {
  return this.find({ status: MessageStatus.PENDING }).lean();
};

messageSchema.statics.findFailedMessages = function(retryable = true): Promise<MessageDocument[]> {
  return this.find({ 
    status: MessageStatus.FAILED,
    'error.retryable': retryable
  }).lean();
};

/**
 * Static methods for Template model - Optimized with caching considerations
 */
templateSchema.statics.findByTemplateId = function(templateId: string): Promise<TemplateDocument | null> {
  return this.findOne({ templateId }).lean();
};

templateSchema.statics.findByCategory = function(category: string): Promise<TemplateDocument[]> {
  return this.find({ category, isActive: true }).lean();
};

templateSchema.statics.findActiveTemplates = function(): Promise<TemplateDocument[]> {
  return this.find({ isActive: true }).lean();
};

templateSchema.statics.findByName = function(name: string): Promise<TemplateDocument | null> {
  return this.findOne({ name, isActive: true }).lean();
};

/**
 * Export models
 */
export const Session: Model<SessionDocument> & SessionStatics = mongoose.model<SessionDocument, Model<SessionDocument> & SessionStatics>('Session', sessionSchema);
export const Message: Model<MessageDocument> & MessageStatics = mongoose.model<MessageDocument, Model<MessageDocument> & MessageStatics>('Message', messageSchema);
export const Template: Model<TemplateDocument> & TemplateStatics = mongoose.model<TemplateDocument, Model<TemplateDocument> & TemplateStatics>('Template', templateSchema);

/**
 * Database connection management
 */
export class DatabaseManager {
  private static instance: DatabaseManager;
  private isConnected = false;

  private constructor() {}

  public static getInstance(): DatabaseManager {
    if (!DatabaseManager.instance) {
      DatabaseManager.instance = new DatabaseManager();
    }
    return DatabaseManager.instance;
  }

  /**
   * Connect to MongoDB with optimized connection options
   */
  public async connect(mongoUri: string): Promise<void> {
    if (this.isConnected && mongoose.connection.readyState === 1) {
      logger.info('Database already connected');
      return;
    }

    try {
      await mongoose.connect(mongoUri, {
        maxPoolSize: 10,
        minPoolSize: 5,
        serverSelectionTimeoutMS: 5000,
        socketTimeoutMS: 45000,
        family: 4,
        maxIdleTimeMS: 30000,
        waitQueueTimeoutMS: 5000
      });

      this.isConnected = true;
      logger.info('Database connected successfully', {
        readyState: mongoose.connection.readyState,
        host: mongoose.connection.host,
        port: mongoose.connection.port,
        name: mongoose.connection.name
      });

      // Set up connection event listeners for monitoring
      this.setupConnectionListeners();
    } catch (error) {
      this.isConnected = false;
      logger.error('Database connection error:', error);
      throw error;
    }
  }

  /**
   * Setup connection event listeners for better monitoring
   */
  private setupConnectionListeners(): void {
    mongoose.connection.on('error', (error) => {
      logger.error('Database connection error:', error);
      this.isConnected = false;
    });

    mongoose.connection.on('disconnected', () => {
      logger.warn('Database disconnected');
      this.isConnected = false;
    });

    mongoose.connection.on('reconnected', () => {
      logger.info('Database reconnected');
      this.isConnected = true;
    });
  }

  /**
   * Disconnect from MongoDB with graceful shutdown
   */
  public async disconnect(): Promise<void> {
    if (!this.isConnected && mongoose.connection.readyState === 0) {
      logger.info('Database already disconnected');
      return;
    }

    try {
      await mongoose.disconnect();
      this.isConnected = false;
      logger.info('Database disconnected successfully');
    } catch (error) {
      logger.error('Database disconnection error:', error);
      throw error;
    }
  }

  /**
   * Enhanced connection status check
   */
  public isDbConnected(): boolean {
    return this.isConnected && mongoose.connection.readyState === 1;
  }

  /**
   * Get detailed database connection status
   */
  public getConnectionStatus(): string {
    const states: Record<number, string> = {
      0: 'disconnected',
      1: 'connected',
      2: 'connecting',
      3: 'disconnecting'
    };
    
    return states[mongoose.connection.readyState] || 'unknown';
  }

  /**
   * Get database health information
   */
  public async getHealthInfo(): Promise<{
    status: string;
    readyState: number;
    host?: string;
    port?: number;
    name?: string;
    uptime?: number;
  }> {
    const connection = mongoose.connection;
    
    return {
      status: this.getConnectionStatus(),
      readyState: connection.readyState,
      host: connection.host,
      port: connection.port,
      name: connection.name,
      uptime: connection.readyState === 1 ? Date.now() - (connection as unknown as { _startTime: number })._startTime : undefined
    } as {
      status: string;
      readyState: number;
      host?: string;
      port?: number;
      name?: string;
      uptime?: number;
    };
  }
}
