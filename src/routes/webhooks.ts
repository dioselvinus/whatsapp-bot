import { Router, Request, Response } from 'express';
import { verifyIncomingWebhook } from '../utils/webhook';

const router = Router();

// Simple receiver endpoint for external webhooks (example)
router.post('/receiver', verifyIncomingWebhook, (req: Request, res: Response) => {
  // Use req to avoid unused parameter lint/TS errors
  void req;
  return res.status(200).json({ success: true });
});

export { router as webhookRoutes };
