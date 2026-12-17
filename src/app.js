import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import morgan from 'morgan';
import compression from 'compression';
import rateLimit from 'express-rate-limit';
import path from 'path';
import { fileURLToPath } from 'url';
import { env } from './config/env.js';
import authRoutes from './routes/auth.js';
import publicRoutes, { seoRouter } from './routes/public.js';
import adminRoutes from './routes/admin.js';
import { notFound, errorHandler } from './middleware/misc.js';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  const allowedOrigins = new Set(env.clientUrl.split(',').map((value) => {
    try { return new URL(value.trim()).origin; } catch { return value.trim().replace(/\/$/, ''); }
  }).filter(Boolean));
  app.use(cors({
    origin: (origin, callback) => callback(null, !origin || allowedOrigins.has(origin)),
    credentials: true,
  }));
  app.use(compression());
  app.use(express.json({ limit: '2mb' }));
  app.use(cookieParser());
  if (env.nodeEnv !== 'test') app.use(morgan('dev'));
  // Demo artwork created by `npm run seed` (real uploads go to Cloudinary)
  app.use('/static', express.static(path.join(path.dirname(fileURLToPath(import.meta.url)), '../seed-assets/public'), { maxAge: '7d', immutable: true }));
  app.get('/api/health', (_req, res) => res.json({ success: true, status: 'ok', time: new Date() }));
  app.use(seoRouter);
  app.use('/api/auth', authRoutes);
  app.use('/api/public', rateLimit({ windowMs: 60_000, limit: 600, standardHeaders: true, legacyHeaders: false, skip: () => env.nodeEnv === 'test' }), publicRoutes);
  app.use('/api/admin', adminRoutes);
  app.use(notFound);
  app.use(errorHandler);
  return app;
}
