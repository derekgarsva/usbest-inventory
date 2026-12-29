import { Router } from 'express';

const router = Router();

router.get('/', (_req, res) => {
  res.json({ products: [], message: 'Endpoint de productos - pendiente de implementación' });
});

router.post('/', (_req, res) => {
  res.status(501).json({ error: 'No implementado aún' });
});

export default router;
