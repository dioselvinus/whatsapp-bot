import { createSessionDoc, findSessionBySessionId, countActiveSessions } from '../../repositories/session.repository';
import { SessionStatus, SessionInfo } from '../../types';
import { SessionDoc } from '../../types/messages';
import { v4 as uuidv4 } from 'uuid';
import { getConfig } from '../../config';

// New error class used to indicate create-time conflicts
export class SessionConflictError extends Error {
  constructor(sessionId?: string) {
    super(sessionId ? `Session with ID ${sessionId} already exists` : 'Session already exists');
    this.name = 'SessionConflictError';
  }
}

export interface SessionLifecycleDeps {
  maxSessions: number;
}

export class SessionLifecycleService {
  private maxSessions: number;

  constructor(deps: SessionLifecycleDeps) {
    this.maxSessions = deps.maxSessions;
  }

  async create(sessionId?: string, metadata?: Record<string, unknown>): Promise<{ sessionId: string; status: SessionStatus; createdAt: Date; lastActivity: Date; isActive: boolean; metadata?: Record<string, unknown> }> {
    const id = sessionId || uuidv4();
    const existing = await findSessionBySessionId(id);
    // Throw a typed error so callers can return HTTP 409
    if (existing) throw new SessionConflictError(id);
    const activeCount = await countActiveSessions();
    if (activeCount >= this.maxSessions) throw new Error(`Maximum session limit (${this.maxSessions}) reached`);

    // Build payload and optionally inherit global webhook config when per-session values not provided
    const cfg = getConfig();
    const globalWebhook = Array.isArray(cfg.webhooks) && cfg.webhooks.length ? cfg.webhooks[0] : undefined;

    const payload: Record<string, unknown> = {
      sessionId: id,
      status: SessionStatus.INITIALIZING,
      isActive: false,
      metadata: metadata || {},
      createdAt: new Date(),
      lastActivity: new Date()
    };

    // prefer explicit webhook fields from metadata
    const metaUrl = metadata && (metadata as any).webhookUrl;
    const metaSecret = metadata && (metadata as any).webhookSecret;
    const metaEvents = metadata && (metadata as any).webhookEvents;

    if (metaUrl) payload.webhookUrl = String(metaUrl);
    if (metaSecret) payload.webhookSecret = String(metaSecret);
    if (Array.isArray(metaEvents)) payload.webhookEvents = (metaEvents as unknown as string[]);

    // fallback to first global webhook if none provided
    if (!payload.webhookUrl && globalWebhook) {
      payload.webhookUrl = globalWebhook.url;
      if (globalWebhook.secret) payload.webhookSecret = String(globalWebhook.secret);
      if (Array.isArray(globalWebhook.events)) payload.webhookEvents = globalWebhook.events.map(e => String(e));
    }

    const doc = createSessionDoc(payload);
    await doc.save();
    return {
      sessionId: id,
      status: SessionStatus.INITIALIZING,
      createdAt: doc.createdAt,
      lastActivity: doc.lastActivity,
      isActive: false,
      ...(doc.metadata && { metadata: doc.metadata })
    };
  }

  mapToInfo(s: SessionDoc): SessionInfo {
    return {
      sessionId: s.sessionId,
      status: s.status as SessionStatus,
      createdAt: s.createdAt,
      lastActivity: s.lastActivity,
      isActive: s.isActive,
      ...(s.phoneNumber && { phoneNumber: s.phoneNumber }),
      ...(s.qrCode && { qrCode: s.qrCode }),
      ...(s.metadata && { metadata: s.metadata })
    };
  }
}
