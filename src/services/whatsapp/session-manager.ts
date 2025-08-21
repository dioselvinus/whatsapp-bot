import { v4 as uuidv4 } from 'uuid';
import { Logger } from '../../utils/logger';
import { getConfig } from '../../config';
import { SessionStatus } from '../../types';
import { ClientManager } from './client-manager';
import { Session } from '../../models';
import { CreateSessionOptions } from '../../types/service';

export class SessionManager {
  private clientManager: ClientManager;
  private logger: Logger;
  private config = getConfig();

  constructor(clientManager: ClientManager, logger: Logger) {
    this.clientManager = clientManager;
    this.logger = logger;
  }

  async createSession(options: CreateSessionOptions = {}) {
    const sessionId = options.sessionId || uuidv4();

    const existing = await Session.findBySessionId(sessionId);
    if (existing) throw new Error(`Session with ID ${sessionId} already exists`);

    const activeCount = await Session.countActiveSessions();
    if (activeCount >= this.config.maxSessions) throw new Error(`Maximum session limit (${this.config.maxSessions}) reached`);

    const sessionDoc = new Session({
      sessionId,
      status: SessionStatus.INITIALIZING,
      isActive: false,
      metadata: options.metadata || {},
      createdAt: new Date(),
      lastActivity: new Date()
    });

    await sessionDoc.save();

    // helper to safely stringify/format unknown error objects
    const formatErr = (e: unknown): string => {
      if (!e) return '';
      if (typeof e === 'string') return e;
      if (e instanceof Error) return e.stack || e.message;
      try { return JSON.stringify(e); } catch { return String(e); }
    };

    // Start client initialization in the background so HTTP request is not blocked
    // by puppeteer/whatsapp-web.js startup failures. Any lifecycle updates (qr,
    // authenticated, ready, disconnected) will be handled by event handlers.
    // On failure, persist an error state so the session doesn't stay stuck.
    (async () => {
      try {
        await this.clientManager.createAndInitClient(sessionId);
        this.logger.info(`Background client init succeeded for session ${sessionId}`);
      } catch (err: unknown) {
        const errMsg = err instanceof Error ? err.message : String(err);
        this.logger.error(`Background client init failed for session ${sessionId}`, { error: formatErr(err) });
        try {
          await Session.updateOne({ sessionId }, {
            status: SessionStatus.DISCONNECTED,
            isActive: false,
            lastActivity: new Date(),
            'metadata.initError': errMsg
          }).exec();
        } catch (updateErr: unknown) {
          // best-effort — don't throw from background task
          this.logger.error(`Failed to persist init error for session ${sessionId}`, { error: formatErr(updateErr) });
        }
      }
    })();

    // Watchdog: if no QR/auth/ready events arrive within a short window,
    // promote the session to QR_SCAN_REQUIRED so clients can poll/observe state.
    const QR_WAIT_MS = 30_000; // 30 seconds
    setTimeout(async () => {
      try {
        const s = await Session.findBySessionId(sessionId);
        if (!s) return;
        if (s.status === SessionStatus.INITIALIZING) {
          await Session.updateOne({ sessionId }, { status: SessionStatus.QR_SCAN_REQUIRED, lastActivity: new Date() }).exec();
          this.logger.info(`Session ${sessionId} status moved to QR_SCAN_REQUIRED by watchdog`);
        }
      } catch (watchErr: unknown) {
        this.logger.error(`QR watchdog error for session ${sessionId}`, { error: formatErr(watchErr) });
      }
    }, QR_WAIT_MS);

    this.logger.info(`Session created: ${sessionId}`);

    return {
      sessionId,
      status: SessionStatus.INITIALIZING,
      createdAt: sessionDoc.createdAt,
      lastActivity: sessionDoc.lastActivity,
      isActive: false,
      ...(sessionDoc.metadata && { metadata: sessionDoc.metadata })
    };
  }

  async getAvailableSessionId(): Promise<string | null> {
    const active = await Session.findActiveSessions();
    if (!active || active.length === 0) return null;
    return active[0].sessionId;
  }

  async getSessionInfo(sessionId: string) {
    const s = await Session.findBySessionId(sessionId);
    if (!s) return null;
    return {
      sessionId: s.sessionId,
      status: s.status,
      createdAt: s.createdAt,
      lastActivity: s.lastActivity,
      isActive: s.isActive,
      ...(s.phoneNumber && { phoneNumber: s.phoneNumber }),
      ...(s.qrCode && { qrCode: s.qrCode }),
      ...(s.metadata && { metadata: s.metadata })
    };
  }

  async initializeClientForSession(sessionId: string): Promise<void> {
    await this.clientManager.createAndInitClient(sessionId);
  }

  async listSessions(page = 1, limit = 20, filters = {}) {
    const skip = (page - 1) * limit;
    const [sessions, total] = await Promise.all([
      Session.find(filters).sort({ lastActivity: -1 }).skip(skip).limit(limit).exec(),
      Session.countDocuments(filters)
    ]);

    return {
      sessions: sessions.map((s: import('../../types/messages').SessionDoc) => ({
        sessionId: s.sessionId,
        status: s.status as import('../../types').SessionStatus,
        createdAt: s.createdAt,
        lastActivity: s.lastActivity,
        isActive: s.isActive,
        ...(s.phoneNumber && { phoneNumber: s.phoneNumber }),
        ...(s.qrCode && { qrCode: s.qrCode }),
        ...(s.metadata && { metadata: s.metadata })
      })),
      total
    };
  }

  async logout(sessionId: string): Promise<void> {
    await this.clientManager.logout(sessionId);
  }

  async destroy(sessionId: string): Promise<void> {
    await this.clientManager.destroy(sessionId);
    this.logger.info(`Session destroyed: ${sessionId}`);
  }

  async cleanupSession(sessionId: string): Promise<void> {
    await this.clientManager.logout(sessionId).catch(() => {});
    await Session.deleteOne({ sessionId }).catch(() => {});
  }

  async restoreActiveSessions(): Promise<void> {
    await this.clientManager.restoreActiveSessions();
  }
}
