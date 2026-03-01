import { Router } from 'express';
import { identifyHandler } from '../controllers/identifyController';

const router = Router();

/**
 * POST /identify
 * Body: { email?: string, phoneNumber?: string }
 */
router.post('/identify', identifyHandler);

export default router;
