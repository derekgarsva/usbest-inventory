import { Router } from 'express';

const router = Router();

router.get('/', (_req, res) => {
  res.json({ sales: [], message: 'Endpoint de ventas - pendiente de implementación' });
});

router.post('/', (_req, res) => {
  res.status(501).json({ error: 'No implementado aún' });
});

export default router;
