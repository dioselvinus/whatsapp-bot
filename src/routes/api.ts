/**
 * Composed API router
 *
 * This file replaces `routes/index.ts` to make intent clearer: it composes
 * domain route modules and exports a single `apiRoutes` router for the app to
 * mount.
 */

import { Router, Request, Response, NextFunction } from 'express';
import { messageRoutes } from './messages';
import { sessionRoutes } from './sessions';
import debugWebhookRoutes from './debug-webhook';
import { DatabaseManager } from '../models/database-manager';

const router = Router();

// API info
router.get('/', (_req: Request, res: Response) => {
  res.status(200).json({ success: true, data: { service: 'WhatsApp Private Messaging Service', version: '1.0.0' } });
});

// Liveness probe: fast, deterministic, lightweight
router.get('/health', (_req: Request, res: Response) => {
  const version = process.env.VERSION || '1.0.0';
  return res.status(200).json({ success: true, data: { service: 'WhatsApp Private Messaging Service', version, uptime: Math.floor(process.uptime()) } });
});

// Readiness probe: quick checks for essential dependencies (DB)
router.get('/health/ready', async (_req: Request, res: Response) => {
  try {
    const dbMgr = DatabaseManager.getInstance();
    const info = await dbMgr.getHealthInfo();
    const ok = info && info.status === 'connected';
    return res.status(ok ? 200 : 503).json({ success: ok, data: info });
  } catch (err) {
    return res.status(503).json({ success: false, error: 'readiness check failed' });
  }
});

// Local debug webhook (public) to assist development and CI troubleshooting
router.use('/debug-webhook', debugWebhookRoutes);

// Runtime wrapper to load API key middleware on-demand to avoid import-time side-effects
let _cachedRequireApiKey: ((req: Request, res: Response, next: NextFunction) => Promise<void>) | null = null;
const getRequireApiKey = async (): Promise<((req: Request, res: Response, next: NextFunction) => Promise<void>) | null> => {
  if (_cachedRequireApiKey) return _cachedRequireApiKey;
  try {
    const mod = await import('../middleware/auth');
    const candidate = (mod as any).requireApiKey ?? (mod as any).default ?? (mod as any).default?.requireApiKey ?? null;
    if (candidate && typeof candidate === 'function') {
      _cachedRequireApiKey = async (req: Request, res: Response, next: NextFunction) => {
        // Ensure any thrown error or rejected promise bubbles up to the caller
        await Promise.resolve(candidate(req, res, next));
      };
      return _cachedRequireApiKey;
    }
    return null;
  } catch (err) {
    // If import fails, return null so caller can handle the error
    return null;
  }
};

// Middleware adapter that ensures the async middleware is called correctly
router.use(async (req: Request, res: Response, next: NextFunction) => {
  try {
    const fn = await getRequireApiKey();
    if (!fn || typeof fn !== 'function') {
      // Fail-safe: if middleware isn't available, reject with 500 so caller sees an error
      return next(new Error('Authentication middleware unavailable'));
    }

    // Call the middleware and await any returned promise. If the middleware ends the
    // response (e.g. sends 401), it may not call next(); that's expected.
    await Promise.resolve(fn(req, res, next));
  } catch (err) {
    // Forward errors to Express error handling
    next(err);
  }
});

// Message routes
router.use('/messages', messageRoutes);

// Session routes
router.use('/sessions', sessionRoutes);

export { router as apiRoutes };
export default router;
