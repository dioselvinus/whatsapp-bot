import { listSessions, countSessions, findSessionBySessionId } from '../../repositories/session.repository';
import { SessionFilters, SessionInfo, SessionStatus } from '../../types';
import { SessionDoc } from '../../types/messages';

export class SessionQueryService {
  async list(page = 1, limit = 20, filters: SessionFilters = {}): Promise<{ sessions: SessionInfo[]; total: number }> {
    const skip = (page - 1) * limit;
    const rawFilters = filters as unknown as Record<string, unknown>;
    const [sessions, total] = await Promise.all([
      listSessions(filters, skip, limit),
      countSessions(rawFilters)
    ]);
    return {
      sessions: sessions.map((s: SessionDoc) => this.mapDoc(s)),
      total
    };
  }

  async get(sessionId: string): Promise<SessionInfo | null> {
    const session = await findSessionBySessionId(sessionId);
    if (!session) return null;
    return this.mapDoc(session as SessionDoc);
  }

  private mapDoc(s: SessionDoc): SessionInfo {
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
