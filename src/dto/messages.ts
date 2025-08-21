import { MessageStatus, MessageAck } from '../types';

export interface MessageInfoResponseDto {
  messageId: string;
  sessionId: string;
  to: string;
  text: string;
  status: MessageStatus;
  ack?: MessageAck;
  sentAt: string;
  deliveredAt?: string;
  readAt?: string;
  correlationId?: string;
  templateId?: string;
  templateVariables?: Record<string, string>;
  error?: {
    code: string;
    message: string;
    timestamp: string;
    retryable: boolean;
  };
}

export interface GetMessageHistoryResponseDto {
  messages: MessageInfoResponseDto[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  hasNext: boolean;
  hasPrevious: boolean;
}

export interface SendMessageRequestDto {
  to: string;
  text: string;
  sessionId?: string;
  correlationId?: string;
  templateId?: string;
  templateVariables?: Record<string, string>;
}

export interface SendMessageResponseDto {
  messageId: string;
  sessionId: string;
  to: string;
  text: string;
}
