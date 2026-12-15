import { orderRoutes } from './routes/orders.js';
import { createMailer } from './services/mail.js';
import { cartRoutes } from './routes/cart.js';
import { catalogue } from './routes/catalogue.js';
import { authRoutes } from './routes/auth.js';
import express from 'express';
import { pingDatabase } from './config/database.js';

export function createApp({ jwtSecret, checkDatabase = pingDatabase, sendConfirmation = createMailer() }) {
  const app = express();
  app.disable('x-powered-by');

  app.get('/api/health', async (_req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
      if (await checkDatabase()) {
        return res.json({ status: 'ok', database: 'connected' });
      }
    } catch {
      // A failed ping is a readiness failure. Keep driver details private.
    }
    res.status(503).json({ status: 'unavailable', database: 'disconnected' });
  });

  app.use(express.json({ limit: '100kb' }));
  app.use('/api/auth', authRoutes(jwtSecret));
  app.use('/api/cart', cartRoutes(jwtSecret));
  app.use('/api/orders', orderRoutes(jwtSecret, sendConfirmation));
  app.use('/api', catalogue);

  app.use((_req, res) => {
    res.status(404).json({ success: false, code: 'NOT_FOUND', message: 'Route not found.' });
  });

  app.use((error, _req, res, next) => {
    if (res.headersSent) return next(error);
    if (error.type === 'entity.parse.failed') {
      return res.status(400).json({ success: false, code: 'INVALID_JSON', message: 'Invalid JSON.' });
    }
    if (error.type === 'entity.too.large') {
      return res.status(413).json({ success: false, code: 'TOO_LARGE', message: 'Request too large.' });
    }
    res.status(500).json({ success: false, code: 'INTERNAL_ERROR', message: 'Unexpected server error.' });
  });
  return app;
}
