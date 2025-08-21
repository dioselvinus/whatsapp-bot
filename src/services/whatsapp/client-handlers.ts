import QRCode from 'qrcode';
import { Session } from '../../models';
import { SessionStatus, WebhookEventType } from '../../types';
import { Logger } from '../../utils/logger';
import { EventEmitter } from 'events';
import { Client } from 'whatsapp-web.js';

export interface ClientHandlersDeps {
  logger: Logger;
  emitter: EventEmitter;
  clients: Map<string, Client>;
}

export class ClientHandlers {
  private logger: Logger;
  private emitter: EventEmitter;
  private clients: Map<string, Client>;

  constructor(deps: ClientHandlersDeps) {
    this.logger = deps.logger;
    this.emitter = deps.emitter;
    this.clients = deps.clients;
  }

  public async handleQrEvent(sessionId: string, qr: string): Promise<void> {
    try {
      const qrCode = await QRCode.toDataURL(qr);
      await Session.findOneAndUpdate({ sessionId }, {
        status: SessionStatus.QR_SCAN_REQUIRED,
        qrCode,
        lastActivity: new Date()
      });
      this.emitter.emit('session:qr_received', {
        type: WebhookEventType.SESSION_QR_RECEIVED,
        timestamp: new Date(),
        sessionId,
        data: { status: SessionStatus.QR_SCAN_REQUIRED, qrCode }
      });
    } catch (err) {
      this.logger.error('QR generation failed', err);
    }
  }

  public async handleAuthenticated(sessionId: string): Promise<void> {
    try {
      await Session.findOneAndUpdate({ sessionId }, { status: SessionStatus.AUTHENTICATED, lastActivity: new Date(), isActive: true });
      this.emitter.emit('session:authenticated', { sessionId });
    } catch (err) {
      this.logger.error('Auth update failed', err);
    }
  }

  public async handleReady(sessionId: string): Promise<void> {
    try {
      const client = this.clients.get(sessionId);
      // whatsapp-web.js Client.info may be populated when ready; use optional chaining to access safely
      const clientInfo = client && (client as unknown as { info?: { pushname?: string } }).info;
      const deviceId = clientInfo?.pushname || undefined;
      await Session.findOneAndUpdate({ sessionId }, { status: SessionStatus.READY, lastActivity: new Date(), isActive: true, deviceId, $unset: { qrCode: 1 } });
      this.emitter.emit('session:ready', {
        type: WebhookEventType.SESSION_READY,
        timestamp: new Date(),
        sessionId,
        data: { status: SessionStatus.READY, deviceId }
      });
    } catch (err) {
      this.logger.error('Ready update failed', err);
    }
  }

  public async handleDisconnected(sessionId: string, reason: string): Promise<void> {
    try {
      await Session.findOneAndUpdate({ sessionId }, { status: SessionStatus.DISCONNECTED, lastActivity: new Date(), isActive: false });
      this.clients.delete(sessionId);
      this.emitter.emit('session:disconnected', {
        type: WebhookEventType.SESSION_DISCONNECTED,
        timestamp: new Date(),
        sessionId,
        data: { status: SessionStatus.DISCONNECTED, reason }
      });
    } catch (err) {
      this.logger.error('Disconnect handling failed', err);
    }
  }
}
