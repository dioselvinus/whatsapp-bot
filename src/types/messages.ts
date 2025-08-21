// Helper types shared by services/controllers for DB-lean results and third-party library events

export type WWebjsMessage = {
  id: { id: string };
  from?: string;
  body?: string;
  timestamp?: number;
};

export type LeanMessage = {
  _id: { toString(): string } | string;
  messageId: string;
  to: string;
  isSensitive?: boolean;
  maskedText?: string;
  text: string;
  status?: string;
  ack?: number;
  sessionId: string;
  sentAt: Date;
  deliveredAt?: Date;
  readAt?: Date;
  correlationId?: string;
  templateId?: string;
  templateVariables?: Record<string, string>;
  error?: {
    code: string;
    message: string;
    timestamp: Date;
    retryable: boolean;
  };
  sensitiveCategory?: string;
  retryCount?: number;
  lastRetryAt?: Date;
};

export type SessionDoc = {
  sessionId: string;
  status: string;
  createdAt: Date;
  lastActivity: Date;
  isActive: boolean;
  phoneNumber?: string;
  qrCode?: string;
  metadata?: Record<string, unknown>;
  // Optional per-session webhook configuration
  webhookUrl?: string;
  webhookSecret?: string;
  webhookEvents?: string[];
};
