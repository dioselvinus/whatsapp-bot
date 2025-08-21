import { EventEmitter } from 'events';
import crypto from 'crypto';
import { Logger } from '../../utils/logger';
import { WebhookConfig, WebhookEvent } from '../../types';
import { Session } from '../../models';
import { getConfig } from '../../config';
import https from 'https';
import http from 'http';

export interface WebhookDispatcherDeps {
  webhooks: WebhookConfig[];
  emitter: EventEmitter;
  logger: Logger;
}

export class WebhookDispatcher {
  private webhooks: WebhookConfig[];
  private emitter: EventEmitter;
  private logger: Logger;
  private started = false;

  constructor(deps: WebhookDispatcherDeps) {
    this.webhooks = deps.webhooks || [];
    this.emitter = deps.emitter;
    this.logger = deps.logger;
  }

  start() {
    if (this.started) return;
    this.started = true;

    const events = [
      'session:qr_received',
      'session:authenticated',
      'session:ready',
      'session:disconnected',
      'message:sent',
      'message:failed',
      'message:delivered',
      'message:read',
      'message:received'
    ];

    for (const evt of events) {
      this.emitter.on(evt, (payload: WebhookEvent) => {
        try {
          // payload should already follow WebhookEvent shape in emitters
          this.dispatch(payload).catch(err => this.logger.error('Webhook dispatch error', err));
        } catch (err) {
          this.logger.error('Failed to schedule webhook dispatch', err);
        }
      });
    }

    this.logger.info('WebhookDispatcher started', { configured: this.webhooks.length });
  }

  // helper: normalize user-configured event names (legacy dotted names or aliases)
  private normalizeEventNames(names?: string[] | null): string[] | undefined {
    if (!names || !Array.isArray(names)) return undefined;

    const mapAlias: Record<string, string[]> = {
      // session-level aliases
      'session.status': ['session:authenticated', 'session:ready', 'session:disconnected', 'session:qr_received'],
      'session.qr': ['session:qr_received'],
      'session.auth': ['session:authenticated'],
      'session.ready': ['session:ready'],
      // message-level aliases
      'messages.incoming': ['message:received'],
      'messages.sent': ['message:sent'],
      'messages.failed': ['message:failed'],
      'messages.delivered': ['message:delivered'],
      'messages.read': ['message:read']
    };

    const normalized = new Set<string>();

    for (const n of names) {
      const trimmed = String(n).trim();
      if (!trimmed) continue;
      // if already in internal form (contains ':'), accept directly
      if (trimmed.includes(':')) {
        normalized.add(trimmed);
        continue;
      }
      const lower = trimmed.toLowerCase();
      if (mapAlias[lower]) {
        for (const v of mapAlias[lower]) normalized.add(v);
        continue;
      }
      // fallback: convert dotted to colon form
      const fallback = trimmed.replace(/\./g, ':');
      normalized.add(fallback);
    }

    return Array.from(normalized.values());
  }

  private async dispatch(event: WebhookEvent): Promise<void> {
    if (!event || !event.type) return;

    try {
      // Detailed dispatch start log
      this.logger.info('Dispatching webhook event', { type: event.type, sessionId: event.sessionId, timestamp: new Date().toISOString() });

      // Normalize incoming event type (allow callers to emit dotted or colon forms)
      const normalizedEventType = event.type.includes('.') ? event.type.replace(/\./g, ':') : event.type;

      // Try to use per-session webhook configuration when available
      const sessionId = event.sessionId;
      let targets: WebhookConfig[] = [];

      if (sessionId) {
        const sess = await Session.findOne({ sessionId }).lean().exec();
        this.logger.debug('Loaded session for webhook resolution', { sessionId, session: sess });
        // Also log explicit webhook fields so operators can quickly see what will be used
        try {
          this.logger.info('Session webhook configuration resolved', { sessionId, webhookUrl: sess?.webhookUrl, webhookEvents: sess?.webhookEvents });
        } catch (err) {
          this.logger.debug('Failed to log session webhook fields', { sessionId, error: String(err) });
        }
        if (sess && sess.webhookUrl) {
          const sessEvents: string[] | undefined = Array.isArray(sess.webhookEvents) ? sess.webhookEvents as string[] : undefined;
          const allowedEvents = this.normalizeEventNames(sessEvents) || undefined;
          // Match against normalized event type to handle dotted/colon aliases uniformly
          if (!allowedEvents || allowedEvents.length === 0 || (allowedEvents && allowedEvents.includes(normalizedEventType))) {
            targets.push({
              url: String(sess.webhookUrl),
              secret: sess.webhookSecret as string | undefined,
              caPem: (sess as any).webhookCaPem as string | undefined,
              sslSkipVerify: (sess as any).webhookSslSkipVerify as boolean | undefined,
              events: allowedEvents ? (allowedEvents as any) : [normalizedEventType as any],
              isActive: true,
              maxRetries: 3,
              retryDelay: 1000
            } as WebhookConfig);
          }
        }
      }

      // If no per-session webhook found, fallback to configured global webhooks
      if (!targets.length) {
        const global = this.webhooks && this.webhooks.length ? this.webhooks : (getConfig().webhooks || []);
        // Normalize global webhook event names so config can use dotted aliases like "session.status"
        const normalizedGlobal = (global || []).map(w => {
          const allowed = this.normalizeEventNames(w.events) || (Array.isArray(w.events) ? w.events : []);
          return { ...w, events: allowed } as WebhookConfig;
        });
        // Filter using the normalized event type
        // cast normalizedEventType to any to satisfy strongly-typed event enums in config
        targets = normalizedGlobal.filter(w => w.isActive && (w.events || []).includes(normalizedEventType as any));
      }

      // Log resolved targets for debugging
      try {
        const targetUrls = targets.map(t => t.url).slice(0, 10); // avoid huge lists
        this.logger.info('Resolved webhook targets', { eventType: event.type, normalizedEventType, targetCount: targets.length, targets: targetUrls });
      } catch (logErr) {
        this.logger.warn('Failed to log webhook targets', { error: String(logErr) });
      }

      // If no targets found, try a single short re-check of the session webhook configuration
      if (!targets.length) {
        if (sessionId) {
          this.logger.debug('No webhook targets resolved, re-checking session webhook after brief delay', { sessionId, eventType: event.type });
          // small debounce to allow concurrent request that saved webhook config to complete
          await new Promise(r => setTimeout(r, 120));
          try {
            const reSess = await Session.findOne({ sessionId }).lean().exec();
            this.logger.debug('Re-loaded session for webhook re-check', { sessionId, session: reSess });
            if (reSess && reSess.webhookUrl) {
              const sessEvents2: string[] | undefined = Array.isArray(reSess.webhookEvents) ? reSess.webhookEvents as string[] : undefined;
              const allowedEvents2 = this.normalizeEventNames(sessEvents2) || undefined;
              if (!allowedEvents2 || allowedEvents2.length === 0 || (allowedEvents2 && allowedEvents2.includes(normalizedEventType))) {
                targets.push({
                  url: String(reSess.webhookUrl),
                  secret: reSess.webhookSecret as string | undefined,
                  caPem: (reSess as any).webhookCaPem as string | undefined,
                  sslSkipVerify: (reSess as any).webhookSslSkipVerify as boolean | undefined,
                  events: allowedEvents2 ? (allowedEvents2 as any) : [normalizedEventType as any],
                  isActive: true,
                  maxRetries: 3,
                  retryDelay: 1000
                } as WebhookConfig);
                this.logger.info('Session webhook discovered on requery', { sessionId, webhookUrl: reSess.webhookUrl });
              }
            }
          } catch (err) {
            this.logger.warn('Session webhook re-check failed', { sessionId, error: String(err) });
          }
        }
        if (!targets.length) return;
      }

      for (const wh of targets) {
        // fire-and-forget but with internal retry
        this.postWithRetry(wh, event).catch(err => this.logger.error('Webhook post failed', { url: wh.url, err }));
      }
    } catch (err) {
      this.logger.error('Webhook dispatch general failure', err);
    }
  }

  private async postWithRetry(wh: WebhookConfig, event: WebhookEvent): Promise<void> {
    const body = JSON.stringify(event);
    const maxRetries = typeof wh.maxRetries === 'number' ? wh.maxRetries : 3;
    const baseDelay = typeof wh.retryDelay === 'number' ? wh.retryDelay : 1000;
    const signature = wh.secret ? crypto.createHmac('sha256', String(wh.secret)).update(body).digest('hex') : undefined;

    let attempt = 0;
    let lastError: unknown = null;

    // helper to perform POST using native http/https when custom agent is required
    const doPost = async (urlStr: string, headers: Record<string, string>, data: string, agent?: http.Agent): Promise<{ ok: boolean; status: number; text: () => Promise<string> }> => {
      const urlObj = new URL(urlStr);
      const isHttps = urlObj.protocol === 'https:';

      // If no custom agent needed, prefer fetch for simplicity
      if (!agent) {
        const res = await fetch(urlStr, { method: 'POST', headers, body: data });
        return { ok: res.ok, status: res.status, text: async () => await res.text() };
      }

      return await new Promise((resolve, reject) => {
        const opts: http.RequestOptions = {
          protocol: urlObj.protocol,
          hostname: urlObj.hostname,
          port: urlObj.port || (isHttps ? 443 : 80),
          path: urlObj.pathname + (urlObj.search || ''),
          method: 'POST',
          headers,
          agent
        };

        const client = isHttps ? https : http;
        const req = client.request(opts, (res: http.IncomingMessage) => {
          const chunks: Uint8Array[] = [];
          res.on('data', (chunk: Uint8Array) => chunks.push(chunk));
          res.on('end', () => {
            // concatenate Uint8Array chunks and decode using TextDecoder to avoid Node Buffer dependency
            const totalLen = chunks.reduce((s, c) => s + c.length, 0);
            const out = new Uint8Array(totalLen);
            let offset = 0;
            for (const c of chunks) {
              out.set(c, offset);
              offset += c.length;
            }
            const text = new TextDecoder('utf-8').decode(out);
            resolve({ ok: res.statusCode ? res.statusCode >= 200 && res.statusCode < 300 : false, status: res.statusCode || 0, text: async () => text });
          });
        });

        req.on('error', (err: Error) => reject(err));
        req.write(data);
        req.end();
      });
    };

    while (attempt <= maxRetries) {
      try {
        this.logger.debug('Webhook POST attempt', { url: wh.url, event: event.type, attempt });

        // Build headers
        const headers: Record<string, string> = {
          'content-type': 'application/json',
          ...(signature ? { 'x-signature': signature } : {}),
          'x-event-type': event.type
        };

        // Determine if we need a custom agent (per-webhook ssl settings)
        let agent: http.Agent | undefined;
        try {
          const w = wh as any;
          if (w.caPem || w.sslSkipVerify) {
            // Provide CA as string (PEM) when available. Avoid Buffer to keep TS build simple.
            agent = new https.Agent({
              ca: w.caPem ? String(w.caPem) : undefined,
              rejectUnauthorized: !Boolean(w.sslSkipVerify)
            });
          }
        } catch (e) {
          // ignore agent build errors and fall back to default fetch
          this.logger.debug('Failed to build custom https.Agent for webhook, falling back to default', { url: wh.url, err: String(e) });
          agent = undefined;
        }

        const res = await doPost(wh.url, headers, body, agent);

        if (res.ok) {
          this.logger.info('Webhook delivered', { url: wh.url, event: event.type, status: res.status, attempt });
          return;
        }

        // capture response body for diagnostics when not OK
        const respText = await res.text().catch(() => '<no-body>');
        lastError = new Error(`Unexpected response ${res.status}: ${respText}`);
        this.logger.warn('Webhook non-OK response', { url: wh.url, status: res.status, attempt, body: respText });
      } catch (err) {
        lastError = err;
        this.logger.warn('Webhook request failed', { url: wh.url, attempt, error: (err as Error)?.message || String(err) });
      }

      attempt += 1;
      const delay = baseDelay * attempt;
      this.logger.warn('Webhook delivery attempt failed, will retry', { url: wh.url, event: event.type, attempt, delay, error: (lastError as Error)?.message || String(lastError) });
      await new Promise(r => setTimeout(r, delay));
    }

    this.logger.error('Webhook permanently failed after retries', { url: wh.url, event: event.type, error: (lastError as Error)?.message || String(lastError) });
  }
}
