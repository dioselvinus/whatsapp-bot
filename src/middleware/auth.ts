import { Request, Response, NextFunction } from 'express';

export const requireApiKey = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    // Lazy import config and logger to avoid import-time side-effects
    const { getConfig } = await import('../config');
    const { Logger } = await import('../utils/logger');

    const configuredHeader = getConfig()?.rateLimit?.headerName || 'x-client-id';
    const candidateNames = [configuredHeader, configuredHeader.toLowerCase(), 'x-api-key', 'x-client-id'];

    let apiKey: string | undefined;
    for (const hn of candidateNames) {
      const val = req.headers[hn as keyof typeof req.headers] as string | string[] | undefined;
      if (val) {
        apiKey = Array.isArray(val) ? val[0] : String(val);
        break;
      }
    }

    const configuredKey = process.env.API_KEY || '';

    if (!configuredKey) {
      try {
        Logger.getInstance().warn('API_KEY not configured; rejecting request to protected endpoint');
      } catch (e) {
        // eslint-disable-next-line no-console
        console.warn('API_KEY not configured (logger unavailable)');
      }
      if (!res.headersSent) {
        res.status(401).json({ success: false, error: 'API key is not configured on server' });
      }
      return;
    }

    if (!apiKey || apiKey !== configuredKey) {
      if (!res.headersSent) {
        res.status(401).json({ success: false, error: 'Invalid API key' });
      }
      return;
    }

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
