import type { NextFunction, Request, Response } from 'express';

interface Bucket {
  count: number;
  resetAt: number;
}

export interface RateLimitOptions {
  /** Logical bucket namespace, e.g. 'reasoning' or 'auth' */
  name: string;
  /** Window duration in milliseconds */
  windowMs: number;
  /** Maximum requests allowed per window per client key */
  max: number;
  /** User-facing message returned on 429 */
  message?: string;
}

const stores = new Map<string, Map<string, Bucket>>();

function getClientKey(req: Request): string {
  if (req.user?.id) return `u:${req.user.id}`;
  const fwd = req.headers['x-forwarded-for'];
  const rawIp =
    (typeof fwd === 'string' ? fwd.split(',')[0]?.trim() : Array.isArray(fwd) ? fwd[0]?.trim() : '') ||
    req.socket.remoteAddress ||
    'unknown';
  return `ip:${rawIp}`;
}

export function createRateLimiter(opts: RateLimitOptions) {
  let store = stores.get(opts.name);
  if (!store) {
    store = new Map<string, Bucket>();
    stores.set(opts.name, store);
  }
  const bucketStore = store;

  return function rateLimitMiddleware(req: Request, res: Response, next: NextFunction) {
    // Allow automated node:test runs without hitting local IP limits
    if (process.env.NODE_ENV === 'test') {
      next();
      return;
    }

    const now = Date.now();
    // Periodic opportunistic pruning when store grows
    if (bucketStore.size > 1000) {
      for (const [k, v] of bucketStore.entries()) {
        if (v.resetAt <= now) bucketStore.delete(k);
      }
    }

    const key = getClientKey(req);
    const existing = bucketStore.get(key);
    if (!existing || existing.resetAt <= now) {
      bucketStore.set(key, { count: 1, resetAt: now + opts.windowMs });
      next();
      return;
    }

    if (existing.count >= opts.max) {
      const retrySec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retrySec));
      res.status(429).json({
        error: opts.message || `请求过于频繁，请 ${retrySec} 秒后再试`,
        retryAfterSeconds: retrySec,
      });
      return;
    }

    existing.count += 1;
    next();
  };
}
