import mongoose, { Schema, Document, Model } from 'mongoose';
import { SessionStatus, SessionInfo } from '../types/index';

export interface SessionMethods {
  updateActivity(): void;
  setQrCode(qrCode: string): void;
  setAuthenticated(phoneNumber?: string): void;
  setReady(): void;
  setDisconnected(): void;
  setFailed(): void;
}

export interface SessionStatics {
  findBySessionId(sessionId: string): Promise<SessionDocument | null>;
  findActiveSessions(): Promise<SessionDocument[]>;
  findByPhoneNumber(phoneNumber: string): Promise<SessionDocument | null>;
  countActiveSessions(): Promise<number>;
}

export interface SessionDocument extends Document, Omit<SessionInfo, 'sessionId'>, SessionMethods {
  sessionId: string;
  // Optional per-session webhook configuration
  webhookUrl?: string;
  webhookSecret?: string;
  webhookEvents?: string[];
  // Optional per-session TLS configuration for webhook
  webhookCaPem?: string;
  webhookSslSkipVerify?: boolean;
}

const sessionSchema = new Schema<SessionDocument>({
  sessionId: { type: String, required: true, unique: true, index: true },
  phoneNumber: { type: String, sparse: true, index: true },
  status: { type: String, enum: Object.values(SessionStatus), required: true, index: true },
  qrCode: { type: String, default: undefined },
  isActive: { type: Boolean, default: false, index: true },
  metadata: { type: Schema.Types.Mixed, default: {} },
  // per-session webhook configuration (optional). If present these will be used
  // in preference to environment/global webhook configuration.
  webhookUrl: { type: String, default: undefined },
  webhookSecret: { type: String, default: undefined },
  webhookEvents: { type: [String], default: undefined },
  webhookCaPem: { type: String, default: undefined },
  webhookSslSkipVerify: { type: Boolean, default: undefined },
  createdAt: { type: Date, default: Date.now },
  lastActivity: { type: Date, default: Date.now }
}, { timestamps: true, versionKey: false });

sessionSchema.index({ status: 1, isActive: 1 });
sessionSchema.index({ lastActivity: 1 });
sessionSchema.index({ createdAt: -1 });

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
  if (phoneNumber) this.phoneNumber = phoneNumber;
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

sessionSchema.statics.findBySessionId = function(sessionId: string): Promise<SessionDocument | null> {
  return this.findOne({ sessionId }).lean();
};

sessionSchema.statics.findActiveSessions = function(): Promise<SessionDocument[]> {
  return this.find({ isActive: true, status: { $in: [SessionStatus.READY, SessionStatus.AUTHENTICATED] } }).lean();
};

sessionSchema.statics.findByPhoneNumber = function(phoneNumber: string): Promise<SessionDocument | null> {
  return this.findOne({ phoneNumber, isActive: true }).lean();
};

sessionSchema.statics.countActiveSessions = function(): Promise<number> {
  return this.countDocuments({ isActive: true });
};

export const Session: Model<SessionDocument> & SessionStatics = (mongoose.models.Session as Model<SessionDocument> & SessionStatics) || mongoose.model<SessionDocument, Model<SessionDocument> & SessionStatics>('Session', sessionSchema);
