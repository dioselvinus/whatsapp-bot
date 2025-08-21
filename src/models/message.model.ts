import mongoose, { Schema, Document, Model } from 'mongoose';
import { MessageStatus, MessageAck, PrivateMessage } from '../types/index';

export interface MessageMethods {
  updateStatus(status: MessageStatus, ack?: MessageAck): void;
  setError(code: string, message: string, retryable?: boolean): void;
}

export interface MessageStatics {
  findByMessageId(messageId: string): Promise<MessageDocument | null>;
  findBySessionId(sessionId: string, options?: { page?: number; limit?: number; sortBy?: string; sortOrder?: 'asc' | 'desc' }): Promise<MessageDocument[]>;
  findByRecipient(to: string, options?: { page?: number; limit?: number; sortBy?: string; sortOrder?: 'asc' | 'desc' }): Promise<MessageDocument[]>;
  findByCorrelationId(correlationId: string): Promise<MessageDocument[]>;
  findPendingMessages(): Promise<MessageDocument[]>;
  findFailedMessages(retryable?: boolean): Promise<MessageDocument[]>;
}

export interface MessageDocument extends Document, Omit<PrivateMessage, 'messageId'>, MessageMethods {
  messageId: string;
}

const messageSchema = new Schema<MessageDocument>({
  messageId: { type: String, required: true, unique: true, index: true },
  sessionId: { type: String, required: true, index: true },
  to: { type: String, required: true, index: true },
  text: { type: String, required: true },
  isSensitive: { type: Boolean, default: false, index: true },
  sensitiveCategory: { type: String, index: true, default: undefined },
  maskedText: { type: String, default: undefined },
  protectedFragments: [{ originalType: { type: String, required: true }, placeholder: { type: String, required: true }, hash: { type: String, default: undefined }, algo: { type: String, default: undefined }, createdAt: { type: Date, default: Date.now } }],
  status: { type: String, enum: Object.values(MessageStatus), required: true, index: true },
  ack: { type: Number, enum: Object.values(MessageAck), default: undefined },
  sentAt: { type: Date, default: Date.now },
  deliveredAt: { type: Date, default: undefined },
  readAt: { type: Date, default: undefined },
  correlationId: { type: String, sparse: true, index: true },
  templateId: { type: String, sparse: true, index: true },
  templateVariables: { type: Schema.Types.Mixed, default: undefined },
  error: { code: String, message: String, timestamp: Date, retryable: Boolean },
  retryCount: { type: Number, default: 0 },
  parentMessageId: { type: String, sparse: true },
  lastRetryAt: { type: Date, default: undefined }
}, { timestamps: true, versionKey: false });

messageSchema.index({ sessionId: 1, sentAt: -1 });
messageSchema.index({ to: 1, sentAt: -1 });
messageSchema.index({ status: 1, sentAt: -1 });

messageSchema.methods.updateStatus = function(status: MessageStatus, ack?: MessageAck): void {
  this.status = status;
  if (ack !== undefined) this.ack = ack;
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
  this.error = { code, message, timestamp: new Date(), retryable };
};

messageSchema.statics.findByMessageId = function(messageId: string): Promise<MessageDocument | null> {
  return this.findOne({ messageId }).lean();
};

messageSchema.statics.findBySessionId = function(sessionId: string, options: { page?: number; limit?: number; sortBy?: string; sortOrder?: 'asc' | 'desc' } = {}): Promise<MessageDocument[]> {
  const { page = 1, limit = 20, sortBy = 'sentAt', sortOrder = 'desc' } = options;
  const skip = (page - 1) * limit;
  const sort: Record<string, 1 | -1> = { [sortBy]: sortOrder === 'desc' ? -1 : 1 };
  return this.find({ sessionId }).sort(sort).skip(skip).limit(limit).lean();
};

messageSchema.statics.findByRecipient = function(to: string, options: { page?: number; limit?: number; sortBy?: string; sortOrder?: 'asc' | 'desc' } = {}): Promise<MessageDocument[]> {
  const { page = 1, limit = 20, sortBy = 'sentAt', sortOrder = 'desc' } = options;
  const skip = (page - 1) * limit;
  const sort: Record<string, 1 | -1> = { [sortBy]: sortOrder === 'desc' ? -1 : 1 };
  return this.find({ to }).sort(sort).skip(skip).limit(limit).lean();
};

messageSchema.statics.findByCorrelationId = function(correlationId: string): Promise<MessageDocument[]> {
  return this.find({ correlationId }).lean();
};

messageSchema.statics.findPendingMessages = function(): Promise<MessageDocument[]> {
  return this.find({ status: MessageStatus.PENDING }).lean();
};

messageSchema.statics.findFailedMessages = function(retryable = true): Promise<MessageDocument[]> {
  return this.find({ status: MessageStatus.FAILED, 'error.retryable': retryable }).lean();
};

export const Message: Model<MessageDocument> & MessageStatics = (mongoose.models.Message as Model<MessageDocument> & MessageStatics) || mongoose.model<MessageDocument, Model<MessageDocument> & MessageStatics>('Message', messageSchema);
