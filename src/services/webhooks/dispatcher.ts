import { EventEmitter } from 'events';
import crypto from 'crypto';
import { Logger } from '../../utils/logger';
import { WebhookConfig, WebhookEvent } from '../../types';
import { Session } from '../../models';
import { getConfig } from '../../config';
import https from 'https';
import http from 'http';

declare const process: any;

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
  // In-memory map of webhook URL -> suppression-until timestamp (ms). When a
  // webhook permanently fails after retries we add it here for a short cooldown
  // to avoid repeated noisy retries. This is intentionally ephemeral and will
  // be reset on process restart.
  private failureSuppressions: Map<string, number> = new Map();
  private webhookCooldownMs = 5 * 60 * 1000; // 5 minutes

  constructor(deps: WebhookDispatcherDeps) {
    this.webhooks = deps.webhooks || [];
    this.emitter = deps.emitter;
    this.logger = deps.logger;
  }

  start() {
    if (this.started) return;
    this.started = true;

    // Start background health-checker that will probe suppressed webhook URLs
    // and automatically clear suppression when the endpoint becomes reachable.
    // This prevents permanently silencing webhooks forever while allowing the
    // system to recover automatically when the remote endpoint comes back up.
    this.startSuppressionHealthChecker();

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

  // Background health-checker state
  private suppressionCheckerInterval: any = null; // keep `any` to avoid node type dependency
  private suppressionProbeIntervalMs = 60 * 1000; // check suppressed URLs every 60s
  // Track whether we've registered process shutdown handlers for the suppression checker
  private suppressionShutdownRegistered: boolean = false;
  private suppressionShutdownHandlers: { sigint?: () => void; sigterm?: () => void; beforeExit?: () => void } = {};

  private startSuppressionHealthChecker(): void {
    // avoid multiple timers
    if (this.suppressionCheckerInterval) return;
    this.suppressionCheckerInterval = setInterval(async () => {
      try {
        const now = Date.now();
        const toProbe: string[] = [];
        for (const [url, until] of this.failureSuppressions.entries()) {
          if (now >= until) toProbe.push(url);
        }

        if (!toProbe.length) return;

        for (const url of toProbe) {
          try {
            const ok = await this.attemptProbe(url);
            if (ok) {
              this.failureSuppressions.delete(url);
              this.logger.info('Webhook suppression cleared after successful probe', { url });
            } else {
              // still failing: extend suppression by configured cooldown
              const newUntil = Date.now() + this.webhookCooldownMs;
              this.failureSuppressions.set(url, newUntil);
              this.logger.warn('Webhook still unhealthy; suppression extended', { url, suppressedUntil: new Date(newUntil).toISOString() });
            }
          } catch (e) {
            // On unexpected errors, extend suppression to avoid flapping
            const newUntil = Date.now() + this.webhookCooldownMs;
            this.failureSuppressions.set(url, newUntil);
            this.logger.debug('Probe failed with error; suppression extended', { url, err: String(e), suppressedUntil: new Date(newUntil).toISOString() });
          }
        }
      } catch (e) {
        this.logger.debug('Suppression health-checker error', { err: String(e) });
      }
    }, this.suppressionProbeIntervalMs);

    // Register process shutdown handlers so we stop the interval cleanly when the
    // process is exiting (SIGINT/SIGTERM/beforeExit). Use `(process as any)` to
    // avoid hard dependency on Node typings in environments where dev types are
    // not available during build.
    try {
      if (!this.suppressionShutdownRegistered && typeof process !== 'undefined') {
        const handler = () => {
          try {
            this.stopSuppressionHealthChecker();
          } catch (e) {
            // swallow errors during shutdown
          }
        };
        (process as any).on && (process as any).on('SIGINT', handler);
        (process as any).on && (process as any).on('SIGTERM', handler);
        (process as any).on && (process as any).on('beforeExit', handler);
        this.suppressionShutdownHandlers = { sigint: handler, sigterm: handler, beforeExit: handler };
        this.suppressionShutdownRegistered = true;
      }
    } catch (e) {
      // Non-fatal: continue without registered handlers
      this.logger.debug('Failed to register suppression shutdown handlers', { err: String(e) });
    }
  }

  private stopSuppressionHealthChecker(): void {
    try {
      if (this.suppressionCheckerInterval) {
        clearInterval(this.suppressionCheckerInterval);
        this.suppressionCheckerInterval = null;
      }
      // If we previously registered shutdown handlers, remove them to avoid
      // leaking listeners when the dispatcher is stopped programmatically.
      try {
        if (this.suppressionShutdownRegistered && typeof process !== 'undefined') {
          const h = this.suppressionShutdownHandlers;
          if (h.sigint) (process as any).removeListener && (process as any).removeListener('SIGINT', h.sigint);
          if (h.sigterm) (process as any).removeListener && (process as any).removeListener('SIGTERM', h.sigterm);
          if (h.beforeExit) (process as any).removeListener && (process as any).removeListener('beforeExit', h.beforeExit);
          this.suppressionShutdownHandlers = {};
          this.suppressionShutdownRegistered = false;
        }
      } catch (e) {
        this.logger.debug('Failed to remove suppression shutdown handlers', { err: String(e) });
      }
    } catch (e) {
      this.logger.debug('Failed to stop suppression health checker', { err: String(e) });
    }
  }

  private async attemptProbe(urlStr: string): Promise<boolean> {
    // Perform a lightweight HEAD request to check reachability. Fall back to GET
    // if HEAD is not allowed. Use the global fetch available in Node 18+.
    try {
      const controller = typeof AbortController !== 'undefined' ? new AbortController() : (undefined as any);
      const timeoutMs = 5000;
      let timer: any = null;
      if (controller) timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const res = await fetch(urlStr, { method: 'HEAD', signal: controller ? controller.signal : undefined });
        if (timer) clearTimeout(timer);
        if (res && res.ok) return true;
        // if HEAD returned non-OK, try GET as some endpoints reject HEAD
        if (res && res.status >= 400) {
          const controller2 = typeof AbortController !== 'undefined' ? new AbortController() : (undefined as any);
          let timer2: any = null;
          if (controller2) timer2 = setTimeout(() => controller2.abort(), timeoutMs);
          try {
            const res2 = await fetch(urlStr, { method: 'GET', signal: controller2 ? controller2.signal : undefined });
            if (timer2) clearTimeout(timer2);
            return Boolean(res2 && res2.ok);
          } catch (e) {
            if (timer2) clearTimeout(timer2);
            return false;
          }
        }
        return false;
      } catch (e) {
        if (timer) clearTimeout(timer);
        return false;
      }
    } catch (e) {
      return false;
    }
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
    // If this webhook URL was recently marked as permanently-failed, skip
    // attempting delivery for the suppression period to avoid log noise and
    // excessive network attempts.
    try {
      const until = this.failureSuppressions.get(wh.url);
      if (until && Date.now() < until) {
        this.logger.warn('Webhook temporarily suppressed due to recent permanent failures', { url: wh.url, suppressedUntil: new Date(until).toISOString() });
        return;
      }
    } catch (e) {
      // Non-fatal; continue with delivery attempts
      this.logger.debug('Failed checking webhook suppression map', { url: wh.url, err: String(e) });
    }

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
    // Suppress further attempts for a cooldown period to avoid noisy repeated retries.
    try {
      const cooldown = this.webhookCooldownMs;
      this.failureSuppressions.set(wh.url, Date.now() + cooldown);
      this.logger.warn('Webhook suppressed after permanent failure', { url: wh.url, cooldownMs: cooldown });
    } catch (e) {
      this.logger.debug('Failed to set webhook suppression', { url: wh.url, err: String(e) });
    }
  }
}
