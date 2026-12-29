import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors());
app.use(express.json());

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', service: 'ucbs-api', time: new Date().toISOString() });
});

// Rutas (placeholder - se implementan en siguientes pasos)
app.get('/api/ping', (_req, res) => {
  res.json({ message: 'UCBS API online' });
});

app.listen(PORT, () => {
  console.log(`UCBS API listening on http://localhost:${PORT}`);
});
