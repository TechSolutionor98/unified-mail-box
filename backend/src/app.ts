import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { env } from './config/env';
import { authRoutes } from './modules/auth/auth.routes';
import { adminRoutes } from './modules/admin/admin.routes';
import { accountRoutes } from './modules/accounts/accounts.routes';
import { emailRoutes } from './modules/emails/emails.routes';
import { hostingerRoutes } from './modules/hostinger/hostinger.routes';
import { packageRoutes } from './modules/packages/packages.routes';
import { errorHandler } from './middleware/error.middleware';
import { rateLimit } from './middleware/rate-limit.middleware';

// Enable global JSON serialization for BigInt values
(BigInt.prototype as any).toJSON = function () {
  return this.toString();
};

export const createApp = () => {
  const app = express();

  // CORS allows the main client URL plus any extra live origins
  // (e.g. the mail + admin subdomains) listed in ALLOWED_ORIGINS.
  const allowedOrigins = [
    env.CLIENT_URL,
    ...env.ALLOWED_ORIGINS.split(',').map((o) => o.trim())
  ].filter(Boolean);

  app.use(helmet());
  app.use(
    cors({
      origin: allowedOrigins,
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Reauth-Token']
    })
  );

  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ extended: true, limit: '10mb' }));
  app.use(rateLimit(300, 60 * 1000));

  app.get('/health', (_req, res) => {
    res.status(200).json({
      status: 'healthy',
      timestamp: new Date().toISOString(),
      service: 'email-hub-backend',
      environment: env.NODE_ENV
    });
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api/accounts', accountRoutes);
  app.use('/api/emails', emailRoutes);
  app.use('/api/hostinger', hostingerRoutes);
  app.use('/api/packages', packageRoutes);

  app.use((_req, res) => {
    res.status(404).json({ success: false, error: 'Endpoint not found' });
  });

  app.use(errorHandler);
  return app;
};

export const app = createApp();
