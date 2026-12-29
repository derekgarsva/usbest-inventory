import { Router } from 'express';

const router = Router();

router.get('/health', (_req, res) => {
  res.json({ status: 'ok', service: 'ucbs-api' });
});

router.get('/ping', (_req, res) => {
  res.json({ message: 'pong' });
});

export default router;
