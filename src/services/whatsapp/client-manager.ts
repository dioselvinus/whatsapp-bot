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

// If build environment lacks @types/node, provide a minimal ambient declaration
// so references to `process` (env, cwd, chdir) don't cause a type error.
declare const process: any;

export interface ClientManagerDeps {
  logger: Logger;
  mongoStore: typeof MongoStore | null;
  emitter: EventEmitter;
}

export class ClientManager {
  private readonly logger: Logger;
  private readonly mongoStore: typeof MongoStore | null;
  private readonly emitter: EventEmitter;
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

    // Determine whether the auth directory is writable. Some container setups
    // mount only specific paths as writable while the container root is read-only.
    // If authDir is not writable we must disable RemoteAuth's periodic backup to
    // disk (which attempts to write a ZIP into the working directory) to avoid
    // uncaught EROFS exceptions that crash the process.
    let authDirWritable: boolean;
    try {
      fs.accessSync(authDir, fs.constants.W_OK);
      authDirWritable = true;
    } catch (_err) {
      authDirWritable = false;
    }

    // RemoteAuth data path: prefer host-mounted authDir but fall back to a writable
    // ephemeral path under /tmp when the configured authDir is read-only. This
    // prevents the library from attempting to write backups into the container
    // root and crashing with EROFS.
    const remoteAuthDataPath = this.mongoStore
      ? (authDirWritable ? authDir : path.join('/tmp', `.wwebjs_remote_${sessionId}`))
      : undefined;

    if (!authDirWritable && this.mongoStore) {
      try {
        fs.mkdirSync(remoteAuthDataPath as string, { recursive: true });
        this.logger.warn('Auth directory not writable; using ephemeral /tmp path for RemoteAuth data (non-persistent)', { authDir, remoteAuthDataPath });
      } catch (mkdirErr) {
        this.logger.warn('Failed to create fallback remote auth data path under /tmp; RemoteAuth may still attempt writes', { remoteAuthDataPath, mkdirErr });
      }

    }

    const authStrategy = this.mongoStore ?
      new RemoteAuth({
        store: this.mongoStore,
        clientId: sessionId,
        dataPath: remoteAuthDataPath || authDir,
        // If the authDir is not writable, disable periodic backup to disk to
        // avoid 'EROFS: read-only file system' errors coming from the
        // library attempting to write a zip file into the container's cwd.
        ...(authDirWritable ? { backupSyncIntervalMs: 300000 } : {})
      }) :
      new LocalAuth({
        clientId: sessionId,
        dataPath: authDir
      });

    if (!authDirWritable && this.mongoStore) {
      this.logger.warn('Auth directory not writable; RemoteAuth on-disk backups disabled to avoid EROFS', { authDir });
    }

    // Build puppeteer options. RemoteAuth is incompatible with a user-supplied
    // userDataDir, so only set userDataDir when we're using LocalAuth.
    const puppeteerOptions: any = {
      // prefer the new headless mode when a headless run is requested; this
      // avoids errors with modern Chromium builds that reject certain
      // combinations ("Multiple targets are not supported in headless mode").
      headless: (this.config.puppeteer.headless || String(this.config.puppeteer.headless) === 'true') ? 'new' : this.config.puppeteer.headless,
      args: Array.isArray(this.config.puppeteer.args) ? [...this.config.puppeteer.args] : (this.config.puppeteer.args ? [this.config.puppeteer.args] : [])
    };
    if (!this.mongoStore) {
      // Only set userDataDir for LocalAuth. RemoteAuth manages browser
      // profiles itself and will throw if userDataDir is provided.
      puppeteerOptions.userDataDir = cacheDir;
    }

    // Merge PUPPETEER_ARGS from env (allow comma-separated list). Some values
    // like --window-size=1280,720 contain a comma which naïve splitting breaks
    // into two tokens; handle that by joining numeric tokens back onto the
    // previous token. Also filter out flags known to be incompatible with the
    // new Chromium headless mode.
    const rawEnvArgs = String(process.env.PUPPETEER_ARGS || '');
    const parsedEnvArgs: string[] = [];
    if (rawEnvArgs) {
      const parts = rawEnvArgs.split(',').map(p => String(p).trim()).filter(Boolean);
      for (const p of parts) {
        // If a token is purely numeric it's likely the second half of a
        // comma-separated window-size value (e.g. "1280,720"). Attach it
        // to the previous token instead of treating it as a standalone arg.
        if (/^\d+$/.test(p) && parsedEnvArgs.length) {
          parsedEnvArgs[parsedEnvArgs.length - 1] = `${parsedEnvArgs[parsedEnvArgs.length - 1]},${p}`;
        } else {
          parsedEnvArgs.push(p);
        }
      }
    }

    // Remove flags that are known to be incompatible with modern headless
    // Chromium implementations.
    const incompatible = new Set(['--single-process', '--no-zygote']);
    const filteredEnvArgs = parsedEnvArgs.filter(a => !incompatible.has(a));

    const safeArgs = [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--disable-gpu'
    ];

    // Merge and deduplicate args, keeping original order where possible.
    puppeteerOptions.args = Array.from(new Set([...(puppeteerOptions.args || []), ...filteredEnvArgs, ...safeArgs]));

    // Ensure puppeteer uses the Chromium binary available inside the container
    // Resolve executable path from environment or common locations. Avoid
    // symlink loops by attempting to realpath candidates and falling back
    // to the first reachable path. This prevents spawn ELOOP caused by
    // accidental circular symlinks inside the image.
    const candidates = [] as string[];
    if (process.env.CHROME_BIN) candidates.push(String(process.env.CHROME_BIN));
    candidates.push('/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/chromium-browser-stable', '/snap/bin/chromium');
    let resolvedExe: string | undefined;
    for (const c of candidates) {
      if (!c) continue;
      try {
        if (fs.existsSync(c)) {
          try {
            resolvedExe = fs.realpathSync(c);
          } catch (e) {
            // realpathSync may fail (ELOOP); fall back to the candidate path
            resolvedExe = c;
          }
          if (resolvedExe) break;
        }
      } catch (_e) {
        // ignore and try next
      }
    }
    puppeteerOptions.executablePath = resolvedExe || (process.env.CHROME_BIN as string) || puppeteerOptions.executablePath || '/usr/bin/chromium';

    // Remove stray numeric-only tokens that may have been produced by poor
    // argument splitting (e.g. splitting "--window-size=1280,720" into
    // "--window-size=1280","720"). These numeric tokens are invalid as
    // standalone Chromium args and can cause unexpected behaviour.
    puppeteerOptions.args = (puppeteerOptions.args || []).filter((a: string) => !/^\d+$/.test(String(a)));

    // Log the final puppeteer options for diagnostics
    this.logger.info('Puppeteer options for session init', { puppeteerOptions: { executablePath: puppeteerOptions.executablePath, args: puppeteerOptions.args } });

    const client = new Client({
      authStrategy,
      puppeteer: puppeteerOptions
    });

    this.setupHandlers(client, sessionId);
    this.clients.set(sessionId, client);

    // Keep original cwd so we can restore it after initialization. Some
    // libraries attempt to write backup zips into the process cwd which may
    // be read-only in production container setups; temporarily switching to a
    // writable directory avoids uncaught EROFS exceptions.
    const originalCwd = process.cwd();
    const initCwd = (!authDirWritable && this.mongoStore) ? (remoteAuthDataPath as string) : originalCwd;

    // Attempt to initialize with retries to avoid leaving session stuck in `initializing`.
    const maxAttempts = 3;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      // If required, switch cwd to a writable location before initialization.
      if (initCwd !== originalCwd) {
        try { process.chdir(initCwd); } catch (chErr) { this.logger.warn('Failed to switch cwd before initialization', { initCwd, chErr }); }
      }

      try {
        await client.initialize();
        // restore cwd after successful init
        if (initCwd !== originalCwd) {
          try { process.chdir(originalCwd); } catch (chErr) { this.logger.warn('Failed to restore original cwd after initialization', { originalCwd, chErr }); }
        }
        break; // success
      } catch (err: any) {
        // restore cwd on error before handling
        if (initCwd !== originalCwd) {
          try { process.chdir(originalCwd); } catch (chErr) { this.logger.warn('Failed to restore original cwd after failed initialization', { originalCwd, chErr }); }
        }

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
