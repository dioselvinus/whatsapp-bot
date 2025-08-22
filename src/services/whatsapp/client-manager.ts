import { Client, LocalAuth, RemoteAuth } from 'whatsapp-web.js';
import { MongoStore } from 'wwebjs-mongo';
import { Session } from '../../models';
import { SessionStatus } from '../../types';
import { SessionDoc } from '../../types/messages';
import { Logger } from '../../utils/logger';
import { getConfig } from '../../config';
import { ClientHandlers } from './client-handlers';
import { EventEmitter } from 'events';
import mongoose from 'mongoose';
import * as fs from 'fs';
import * as path from 'path';

export interface ClientManagerDeps {
  logger: Logger;
  mongoStore: typeof MongoStore | null;
  emitter: EventEmitter;
}

export class ClientManager {
  private logger: Logger;
  private mongoStore: typeof MongoStore | null;
  private emitter: EventEmitter;
  private config = getConfig();
  private clients: Map<string, Client> = new Map();
  private handlers: ClientHandlers;

  constructor(deps: ClientManagerDeps) {
    this.logger = deps.logger;
    this.mongoStore = deps.mongoStore;
    this.emitter = deps.emitter;
    this.handlers = new ClientHandlers({ logger: this.logger, emitter: this.emitter, clients: this.clients });
  }

  getClient(sessionId: string): Client | undefined {
    return this.clients.get(sessionId);
  }

  getAllClients(): Map<string, Client> {
    return this.clients;
  }

  async createAndInitClient(sessionId: string): Promise<Client> {
    // Respect mounted writable directories for auth and cache
    const authDir = process.env.AUTH_DIR || path.join(process.cwd(), '.wwebjs_auth');
    const cacheDir = process.env.CACHE_DIR || path.join(process.cwd(), '.wwebjs_cache');

    // Ensure directories exist where possible. If the filesystem is read-only
    // the mkdir will fail — we catch and warn but continue to allow the
    // application to attempt to operate with the provided paths.
    try { fs.mkdirSync(authDir, { recursive: true }); } catch (err) { this.logger.warn('Could not create authDir, continuing', { authDir, err }); }
    try { fs.mkdirSync(cacheDir, { recursive: true }); } catch (err) { this.logger.warn('Could not create cacheDir, continuing', { cacheDir, err }); }

    const authStrategy = this.mongoStore ?
      new RemoteAuth({
        store: this.mongoStore,
        clientId: sessionId,
        dataPath: authDir,
        backupSyncIntervalMs: 300000
      }) :
      new LocalAuth({
        clientId: sessionId,
        dataPath: authDir
      });

    // Build puppeteer options. RemoteAuth is incompatible with a user-supplied
    // userDataDir, so only set userDataDir when we're using LocalAuth.
    const puppeteerOptions: any = {
      headless: this.config.puppeteer.headless,
      args: Array.isArray(this.config.puppeteer.args) ? [...this.config.puppeteer.args] : (this.config.puppeteer.args ? [this.config.puppeteer.args] : [])
    };
    if (!this.mongoStore) {
      // Only set userDataDir for LocalAuth. RemoteAuth manages browser
      // profiles itself and will throw if userDataDir is provided.
      puppeteerOptions.userDataDir = cacheDir;
    }

    // Merge PUPPETEER_ARGS from env (comma-separated) and append container-safe flags.
    const envArgs: string[] = (process.env.PUPPETEER_ARGS || '').split(',').map((s: string) => s.trim()).filter(Boolean);
    const safeArgs = [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--single-process',
      '--no-zygote'
    ];
    puppeteerOptions.args = [...(puppeteerOptions.args || []), ...envArgs, ...safeArgs];

    // Ensure puppeteer uses the Chromium binary available inside the container
    puppeteerOptions.executablePath = process.env.CHROME_BIN || puppeteerOptions.executablePath || '/usr/bin/chromium';

    // Log the final puppeteer options for diagnostics
    this.logger.info('Puppeteer options for session init', { puppeteerOptions: { executablePath: puppeteerOptions.executablePath, args: puppeteerOptions.args } });

    const client = new Client({
      authStrategy,
      puppeteer: puppeteerOptions
    });

    this.setupHandlers(client, sessionId);
    this.clients.set(sessionId, client);

    // Attempt initialize with retries to avoid leaving session stuck in `initializing`.
    const maxAttempts = 3;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        await client.initialize();
        break; // success
      } catch (err: any) {
        this.logger.error('Client.initialize failed', { err, attempt, sessionId });
        // On final attempt, mark session as failed in DB so callers stop returning "initializing"
        if (attempt === maxAttempts) {
          try {
            await Session.findOneAndUpdate({ sessionId }, { status: SessionStatus.FAILED, lastActivity: new Date(), lastError: err?.message || String(err) });
          } catch (dbErr: any) {
            this.logger.error('Failed to update session status to failed', { dbErr });
          }
          // Clean up the client instance
          try { await client.destroy(); } catch (_) { /* ignore */ }
          this.clients.delete(sessionId);
          throw err;
        }
        // wait before retrying
        // eslint-disable-next-line no-await-in-loop
        await new Promise((res) => setTimeout(res, 2000 * attempt));
        try { await client.destroy(); } catch (_) { /* ignore */ }
      }
    }

    return client;
  }

  private setupHandlers(client: Client, sessionId: string): void {
    client.on('qr', async (qr: string) => { this.handlers.handleQrEvent(sessionId, qr); });
    client.on('authenticated', async () => { this.handlers.handleAuthenticated(sessionId); });
    client.on('ready', async () => { this.handlers.handleReady(sessionId); });
    client.on('disconnected', async (reason: string) => { this.handlers.handleDisconnected(sessionId, reason); });
  }

  async restoreActiveSessions(): Promise<void> {
    // Ensure mongoose is connected before running any queries to avoid
    // "buffering timed out" errors when the connection is still being
    // established or has transiently dropped.
    const maxWaitMs = 20000; // total time to wait for connection
    const intervalMs = 500; // poll interval
    const start = Date.now();
    while (mongoose.connection.readyState !== 1 && Date.now() - start < maxWaitMs) {
      this.logger.info('Waiting for mongoose connection before restoring sessions', { readyState: mongoose.connection.readyState });
      // small sleep
      // eslint-disable-next-line no-await-in-loop
      await new Promise((resolve) => setTimeout(resolve, intervalMs));
    }

    if (mongoose.connection.readyState !== 1) {
      this.logger.warn('Mongoose not connected after wait; skipping restoreActiveSessions', { readyState: mongoose.connection.readyState });
      return;
    }

    const active = await Session.find({ isActive: true, status: { $in: [SessionStatus.READY, SessionStatus.AUTHENTICATED] } }).exec();
    for (const s of active) {
      try { await this.createAndInitClient((s as SessionDoc).sessionId); } catch (e) { this.logger.error('Restore failed', e); }
    }
  }

  async logout(sessionId: string): Promise<void> {
    const client = this.clients.get(sessionId);
    if (client) {
      try { await client.logout(); await client.destroy(); } catch (e) { this.logger.error('Logout error', e); }
      this.clients.delete(sessionId);
    }
    await Session.findOneAndUpdate({ sessionId }, { status: SessionStatus.DISCONNECTED, lastActivity: new Date(), isActive: false });
  }

  async destroy(sessionId: string): Promise<void> {
    await this.logout(sessionId);
    await Session.findOneAndDelete({ sessionId });
  }
}
