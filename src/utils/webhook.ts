import crypto from 'crypto';
import { Request, Response, NextFunction } from 'express';
import { getConfig } from '../config';

/**
 * Verify incoming webhook signature.
 * @param rawBody - raw request body as Buffer or string
 * @param sigHeader - signature header value
 * @param secret - optional secret override; if not provided uses config.webhookSecret or first configured webhook secret
 */
export function verifyWebhookSignature(rawBody: string | Buffer, sigHeader?: string, secret?: string): boolean {
  const cfgSecret = secret || getConfig().webhooks?.[0]?.secret || (getConfig() as any).webhookSecret || '';
  if (!cfgSecret) return true; // nothing to verify

  if (!sigHeader) return false;

  let algo = 'sha256';
  let sig = sigHeader;

  if (sigHeader.includes('=')) {
    const parts = sigHeader.split('=', 2);
    algo = parts[0].toLowerCase();
    sig = parts[1];
  }

  if (!['sha256', 'sha1'].includes(algo)) algo = 'sha256';

  const raw = typeof rawBody === 'string' ? Buffer.from(rawBody, 'utf8') : rawBody;
  const hmac = crypto.createHmac(algo, cfgSecret);
  const calculated = hmac.update(raw).digest('hex');

  try {
    const sigBuf = Buffer.from(sig, 'hex');
    const calcBuf = Buffer.from(calculated, 'hex');
    if (sigBuf.length !== calcBuf.length) return false;
    return crypto.timingSafeEqual(sigBuf, calcBuf);
  } catch {
    // fallback for non-hex signatures
    const sigBuf = Buffer.from(sig, 'utf8');
    const calcBuf = Buffer.from(calculated, 'utf8');
    if (sigBuf.length !== calcBuf.length) return false;
    return crypto.timingSafeEqual(sigBuf, calcBuf);
  }
}

/**
 * Express middleware that verifies webhook signature using raw body.
 * Expects raw body to be captured on req.rawBody (Buffer) by body parser verify option.
 */
export function verifyIncomingWebhook(req: Request, res: Response, next: NextFunction): void {
  const rawBody = (req as any).rawBody as Buffer | undefined;
  // prefer the raw buffer; fall back to stringified parsed body
  const bodyToUse = rawBody && rawBody.length ? rawBody : Buffer.from(JSON.stringify(req.body || {}), 'utf8');

  const sigHeader = (req.header('x-hub-signature-256') || req.header('x-hub-signature') || req.header('x-signature') || req.header('x-wa-signature') || '') as string;

  const ok = verifyWebhookSignature(bodyToUse, sigHeader);
  if (!ok) {
    res.status(401).json({ success: false, error: 'Invalid webhook signature' });
    return;
  }

  next();
}
