import type { Request, Response } from 'express';
import { getConfig } from '../config.js';

export async function handleAmapSecurityProxy(req: Request, res: Response): Promise<void> {
  const { amapJsSecret } = getConfig();
  if (!amapJsSecret) {
    res.status(503).json({
      error: 'AMAP_JS_SECRET is not configured on backend proxy.',
    });
    return;
  }

  // req.url is the path relative to /_AMapService
  const rawUrl = req.url.startsWith('/') ? req.url : `/${req.url}`;
  const [pathname, queryPart = ''] = rawUrl.split('?');

  let upstreamBase = 'https://restapi.amap.com';
  if (pathname.startsWith('/v4/map/styles')) {
    upstreamBase = 'https://webapi.amap.com';
  } else if (pathname.startsWith('/v3/vectormap')) {
    upstreamBase = 'https://fmap01.amap.com';
  }

  const params = new URLSearchParams(queryPart);
  params.set('jscode', amapJsSecret);
  const targetUrl = `${upstreamBase}${pathname}?${params.toString()}`;

  try {
    const upstreamRes = await fetch(targetUrl, {
      method: req.method,
      headers: {
        'User-Agent': 'ExploreAnything-AMapProxy/1.0',
        Accept: req.headers.accept || '*/*',
      },
    });

    res.status(upstreamRes.status);
    const contentType = upstreamRes.headers.get('content-type');
    if (contentType) {
      res.setHeader('Content-Type', contentType);
    }
    const cacheControl = upstreamRes.headers.get('cache-control');
    if (cacheControl) {
      res.setHeader('Cache-Control', cacheControl);
    }

    const arrayBuffer = await upstreamRes.arrayBuffer();
    res.send(Buffer.from(arrayBuffer));
  } catch (err) {
    res.status(502).json({
      error: 'Failed to proxy request to Amap upstream',
      detail: err instanceof Error ? err.message : String(err),
    });
  }
}
