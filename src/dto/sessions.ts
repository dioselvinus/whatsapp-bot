import { SessionStatus } from '../types';

export interface CreateSessionRequestDto {
  sessionId?: string;
  webhookUrl?: string;
  metadata?: Record<string, unknown>;
}

export interface CreateSessionResponseDto {
  sessionId: string;
  status: SessionStatus;
  qrCode?: string;
  createdAt: string;
}

export interface SessionInfoResponseDto {
  sessionId: string;
  phoneNumber?: string;
  status: SessionStatus;
  qrCode?: string;
  createdAt: string;
  lastActivity: string;
  isActive: boolean;
  metadata?: Record<string, unknown>;
}

export interface ListSessionsResponseDto {
  sessions: SessionInfoResponseDto[];
  total: number;
  page: number;
  limit: number;
}
