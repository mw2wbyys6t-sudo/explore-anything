import cors from 'cors';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getConfig, UPLOADS_DIR } from './config.js';
import { initDatabase } from './db.js';
import { attachOptionalUser } from './auth.js';
import { handleAmapSecurityProxy } from './amap/proxy.js';
import { apiRouter } from './routes/api.js';
import { createV1Router } from './routes/v1.js';
import { startDailyIntelScheduler } from './intelHub.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export function createApp() {
  initDatabase();
  const app = express();
  app.disable('x-powered-by');

  const extraOrigins = (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin) return callback(null, true);
        if (
          extraOrigins.includes(origin) ||
          /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)
        ) {
          return callback(null, true);
        }
        return callback(null, false);
      },
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization'],
    })
  );

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(self), geolocation=(self)');
    next();
  });

  app.use(express.json({ limit: '10mb' }));

  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  app.use(
    '/uploads',
    express.static(UPLOADS_DIR, {
      index: false,
      dotfiles: 'ignore',
      setHeaders(res) {
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
      },
    })
  );

  app.use('/api', attachOptionalUser, (req, res, next) => {
    const start = Date.now();
    res.on('finish', () => {
      console.log(`[api] ${req.method} ${req.originalUrl} -> ${res.statusCode} (${Date.now() - start}ms)`);
    });
    next();
  });

  // Official Amap JS API 2.0 security proxy
  app.use('/_AMapService', handleAmapSecurityProxy);

  // CityMate v1 API routes + legacy /api routes
  app.use('/api/v1', createV1Router());
  app.use('/api', apiRouter);

  // Serve built frontend assets when present
  const frontendDist = path.resolve(__dirname, '../../frontend/dist');
  if (fs.existsSync(frontendDist)) {
    app.use(express.static(frontendDist));
    app.get(/^(?!\/api|\/_AMapService).*/, (_req, res) => {
      res.sendFile(path.join(frontendDist, 'index.html'));
    });
  }

  return app;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.on('unhandledRejection', (reason) => {
    console.error('[explore-anything] Unhandled rejection:', reason instanceof Error ? reason.message : reason);
  });
  const { port } = getConfig();
  const app = createApp();
  app.listen(port, '0.0.0.0', () => {
    console.log(`[explore-anything] Backend listening on http://localhost:${port}`);
    startDailyIntelScheduler();
  });
}
