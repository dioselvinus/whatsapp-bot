import { Router, Request, Response } from 'express';

const router = Router();

router.get('/', (_req: Request, res: Response) => {
  res.status(200).json({ success: true, message: 'Debug webhook endpoint' });
});

export const debugWebhookRoutes = router;
export default debugWebhookRoutes;
