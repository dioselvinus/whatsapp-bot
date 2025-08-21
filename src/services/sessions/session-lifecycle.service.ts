import { createSessionDoc, findSessionBySessionId, countActiveSessions } from '../../repositories/session.repository';
import { SessionStatus, SessionInfo } from '../../types';
import { SessionDoc } from '../../types/messages';
import { v4 as uuidv4 } from 'uuid';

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
    if (existing) throw new Error(`Session with ID ${id} already exists`);
    const activeCount = await countActiveSessions();
    if (activeCount >= this.maxSessions) throw new Error(`Maximum session limit (${this.maxSessions}) reached`);

    const doc = createSessionDoc({
      sessionId: id,
      status: SessionStatus.INITIALIZING,
      isActive: false,
      metadata: metadata || {},
      createdAt: new Date(),
      lastActivity: new Date()
    });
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
