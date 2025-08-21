import { Router, Request, Response } from 'express';

const router = Router();

// Simple GET to verify route availability
router.get('/', (_req: Request, res: Response) => {
  res.status(200).json({ success: true, message: 'Debug webhook endpoint' });
});

// Echo webhook POST for debugging formatting, headers and signature
router.post('/', (req: Request, res: Response) => {
  const signature = req.get('x-signature') || req.get('x-signature-256') || null;
  const eventType = req.get('x-event-type') || null;

  res.status(200).json({
    success: true,
    received: {
      headers: {
        'x-signature': signature,
        'x-event-type': eventType,
        all: req.headers
      },
      body: req.body
    }
  });
});

export const debugWebhookRoutes = router;
export default debugWebhookRoutes;
