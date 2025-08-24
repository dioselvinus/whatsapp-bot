import { Request, Response, NextFunction } from 'express';
import fs from 'fs';
import crypto from 'crypto';

// Cached key hashes to avoid reading/parsing on every request
let cachedKeyHashes: Buffer[] | null = null;

function loadKeyHashes(): Buffer[] {
  if (cachedKeyHashes) return cachedKeyHashes;

  const envSingle = process.env.API_KEY || '';
  const envMulti = process.env.API_KEYS || ''; // comma-separated list
  const keyFile = process.env.API_KEY_FILE || '';

  const keys: string[] = [];

  if (envMulti) {
    keys.push(...envMulti.split(',').map(k => k.trim()).filter(Boolean));
  }
  if (envSingle) {
    keys.push(envSingle.trim());
  }
  if (keyFile) {
    try {
      const content = fs.readFileSync(keyFile, 'utf8');
      content.split(/\r?\n/).forEach(line => {
        const v = line.trim();
        if (v) keys.push(v);
      });
    } catch (err) {
      // Defer logging to caller; swallow here so middleware can report properly
    }
  }

  const unique = Array.from(new Set(keys));
  cachedKeyHashes = unique.map(k => crypto.createHash('sha256').update(k).digest());
  return cachedKeyHashes;
}

function getProvidedApiKey(req: Request): string | undefined {
  // Lazily read configured header name from runtime config to avoid import-time side-effects
  // We'll import inside the function where needed.
  const headerCandidates = ['x-api-key', 'x-client-id', 'authorization'];

  for (const hn of headerCandidates) {
    const raw = req.headers[hn as keyof typeof req.headers] as string | string[] | undefined;
    if (raw) {
      let val = Array.isArray(raw) ? raw[0] : raw;
      if (!val) continue;
      // support Authorization: Bearer <key>
      if (hn === 'authorization' && val.toLowerCase().startsWith('bearer ')) {
        val = val.slice(7).trim();
      }
      return String(val).trim();
    }
  }

  // fallback: query param (useful for testing)
  if (req.query && (req.query.api_key || req.query.apiKey)) {
    return String(req.query.api_key || req.query.apiKey);
  }

  return undefined;
}

export const requireApiKey = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { getConfig } = await import('../config');
    const { Logger } = await import('../utils/logger');
    const logger = Logger.getInstance();

    // Prefer headerName from config for detection, but we still check common headers
    const configuredHeader = getConfig()?.rateLimit?.headerName;
    if (configuredHeader) {
      // put configured header at front of candidates by temporarily checking it first
      const configuredVal = req.headers[configuredHeader as keyof typeof req.headers] as string | string[] | undefined;
      if (configuredVal) {
        const val = Array.isArray(configuredVal) ? configuredVal[0] : configuredVal;
        if (val) {
          // normalize and proceed to verification below
          req.headers['x-api-key'] = val as any; // allow getProvidedApiKey to pick it up
        }
      }
    }

    const keyHashes = loadKeyHashes();

    // Respect API_AUTH_ENABLED environment/config flag:
    // - 'false'  -> skip API auth entirely
    // - 'true'   -> force API auth (reject if no keys configured)
    // - unset    -> default: enforce only when keys are configured (skip if no keys)
    const apiAuthEnv = process.env.API_AUTH_ENABLED ? String(process.env.API_AUTH_ENABLED).toLowerCase() : undefined;
    if (apiAuthEnv === 'false') {
      logger.info('API auth disabled by API_AUTH_ENABLED=false');
      return next();
    }
    const forceEnable = apiAuthEnv === 'true';

    if (!keyHashes || keyHashes.length === 0) {
      if (!forceEnable) {
        // No keys configured and not forced -> skip auth (default behavior)
        logger.info('No API keys configured and API auth not forced; skipping authentication');
        return next();
      }

      // Forced enable but no keys configured -> treat as misconfiguration
      logger.warn('API key(s) not configured; rejecting request to protected endpoint');
      if (!res.headersSent) {
        res.status(401).json({ success: false, error: 'API key is not configured on server' });
      }
      return;
    }

    const provided = getProvidedApiKey(req);
    if (!provided) {
      if (!res.headersSent) {
        res.status(401).json({ success: false, error: 'API key required' });
      }
      return;
    }

    // Hash provided key with SHA-256 (fixed length) and compare against precomputed hashes using timingSafeEqual
    const providedHash = crypto.createHash('sha256').update(String(provided)).digest();

    let matched = false;
    for (const h of keyHashes) {
      // both are SHA-256 digests of length 32, so safe to use timingSafeEqual
      try {
        if (crypto.timingSafeEqual(h, providedHash)) {
          matched = true;
          break;
        }
      } catch (e) {
        // timingSafeEqual throws if buffers differ in length; ignore and continue
      }
    }

    if (!matched) {
      logger.warn('Invalid API key presented', { ip: req.ip, path: req.path });
      if (!res.headersSent) {
        res.status(401).json({ success: false, error: 'Invalid API key' });
      }
      return;
    }

    // Attach the validated key to the request for downstream handlers (don't log the key)
    (req as any).apiKey = provided;

    return next();
  } catch (err) {
    try {
      const { Logger } = await import('../utils/logger');
      Logger.getInstance().error('requireApiKey middleware failed', err as Error);
    } catch (e) {
      // eslint-disable-next-line no-console
      console.error('requireApiKey middleware error and logger unavailable', err);
    }

    if (!res.headersSent) {
      res.status(500).json({ success: false, error: 'Internal server error' });
    }
    return;
  }
};
