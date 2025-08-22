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
      args: this.config.puppeteer.args
    };
    if (!this.mongoStore) {
      // Only set userDataDir for LocalAuth. RemoteAuth manages browser
      // profiles itself and will throw if userDataDir is provided.
      puppeteerOptions.userDataDir = cacheDir;
    }

    const client = new Client({
      authStrategy,
      puppeteer: puppeteerOptions
    });

    this.setupHandlers(client, sessionId);
    this.clients.set(sessionId, client);
    await client.initialize();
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
