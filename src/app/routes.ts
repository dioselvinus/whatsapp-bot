import { Router } from 'express';
import { apiRoutes } from '../routes/api';

const router = Router();

// Mount the composed API router under a single prefix so domain route
// modules remain small and focused in `src/routes/*` and the app only
// needs to mount the composed router once.
router.use('/api/v1', apiRoutes);

export default router;
