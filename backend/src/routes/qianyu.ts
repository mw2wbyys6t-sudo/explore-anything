import { Router, type Request, type Response } from 'express';
import {
  fetchQianyuTaskResult,
  getQianyuStatus,
  qianyuBrandSearch,
  qianyuDirection,
  qianyuGeo,
  qianyuIpLocation,
  qianyuPersonalMap,
  qianyuPoiCategoryStats,
  qianyuRegeocode,
  qianyuTextSearch,
  refreshQianyuTask,
  submitGridTrafficTask,
  submitIsochroneTask,
  submitSingleLocationProfileTask,
  type QianyuArea,
} from '../amap/qianyuClient.js';
import { getAmapGeocode, getAmapIpLocation, getAmapRegeo, parseRectangleCenter } from '../amap/client.js';
import { isAmapLiveEnabled } from '../config.js';
import { getQianyuTask, listQianyuTasks } from '../db.js';
import { createRateLimiter } from '../middleware/rateLimit.js';

export const qianyuRouter = Router();

function safeTrim(val: unknown): string {
  if (typeof val === 'string') return val.trim();
  if (Array.isArray(val)) return val.map((v) => String(v ?? '').trim()).filter(Boolean).join(',');
  return '';
}

const ipLocationRateLimit = createRateLimiter({
  name: 'ip_location',
  windowMs: 60_000,
  max: 30,
  message: '定位请求过于频繁，请稍后再试',
});

function requireUser(req: Request, res: Response): number | null {
  if (!req.user?.id) {
    res.status(401).json({ error: '请先登录后再使用该空间分析功能' });
    return null;
  }
  return req.user.id;
}

function handleErr(res: Response, err: unknown, fallback: string) {
  const raw = err instanceof Error ? err.message : '';
  console.error(`[qianyu] ${fallback}:`, raw.replace(/(key|token|secret)=[^&\s]+/gi, '$1=[redacted]').slice(0, 300));
  const safe = raw && raw.length <= 120 && !/https?:\/\/|sk-|key=|token=/i.test(raw) ? raw : fallback;
  res.status(502).json({ error: safe });
}

function isValidArea(area: unknown): area is QianyuArea {
  if (!area || typeof area !== 'object') return false;
  const a = area as Record<string, unknown>;
  return Boolean(a.location || a.poiId || a.polygon || a.geojson || a.adcode);
}

function isPrivateIpv4(ip: string): boolean {
  return /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|::1$|localhost$)/.test(ip);
}

qianyuRouter.get('/status', async (_req, res) => {
  try {
    res.json(await getQianyuStatus());
  } catch (err) {
    handleErr(res, err, '空间服务状态探测失败');
  }
});

qianyuRouter.post('/geo', ipLocationRateLimit, async (req, res) => {
  const body = (req.body || {}) as { address?: unknown; city?: unknown; requestId?: string };
  const address = safeTrim(body.address);
  const city = safeTrim(body.city) || undefined;
  if (!address) {
    res.status(400).json({ error: '请输入待定位的地址' });
    return;
  }
  try {
    res.json(await qianyuGeo(address, city, body.requestId));
    return;
  } catch (err) {
    if (isAmapLiveEnabled()) {
      try {
        const hit = await getAmapGeocode(address, city);
        if (hit) {
          res.json({
            ok: true,
            source: 'amap',
            data: {
              count: 1,
              geocodes: [
                {
                  coordinate: { longitude: hit.lng, latitude: hit.lat },
                  location: `${hit.lng},${hit.lat}`,
                  formattedAddress: hit.formattedAddress,
                },
              ],
            },
          });
          return;
        }
      } catch {
        // fall through to original error handler
      }
    }
    handleErr(res, err, '地址定位失败');
  }
});

qianyuRouter.post('/regeocode', ipLocationRateLimit, async (req, res) => {
  const body = (req.body || {}) as {
    longitude?: number;
    latitude?: number;
    locations?: Array<{ longitude: number; latitude: number }>;
    withAoi?: boolean;
    requestId?: string;
  };
  try {
    res.json(await qianyuRegeocode(body));
    return;
  } catch (err) {
    const lng = Number(body.longitude ?? body.locations?.[0]?.longitude);
    const lat = Number(body.latitude ?? body.locations?.[0]?.latitude);
    if (isAmapLiveEnabled() && Number.isFinite(lng) && Number.isFinite(lat)) {
      try {
        const regeo = await getAmapRegeo(lng, lat);
        res.json({
          ok: true,
          source: 'amap',
          data: {
            count: 1,
            results: [
              {
                coordinate: { longitude: lng, latitude: lat },
                address: {
                  formattedAddress: regeo.formattedAddress,
                  province: regeo.province,
                  city: regeo.city,
                  district: regeo.district,
                  adcode: regeo.adcode,
                  aois: regeo.businessArea ? [{ name: regeo.businessArea }] : [],
                },
              },
            ],
          },
        });
        return;
      } catch {
        // fall through
      }
    }
    res.status(400).json({ error: err instanceof Error ? err.message : '片区查询参数无效' });
  }
});

qianyuRouter.post('/search', async (req, res) => {
  const uid = requireUser(req, res);
  if (!uid) return;
  const body = (req.body || {}) as {
    keywords?: string;
    city?: string;
    queries?: Array<{ keywords: string; city?: string }>;
    cityLimit?: boolean;
    extensions?: 'base' | 'all';
    page?: number;
    offset?: number;
    requestId?: string;
  };
  if (!body.keywords && !(Array.isArray(body.queries) && body.queries.length > 0)) {
    res.status(400).json({ error: '请输入搜索关键词' });
    return;
  }
  try {
    res.json(await qianyuTextSearch(body));
  } catch (err) {
    handleErr(res, err, '地点搜索失败');
  }
});

qianyuRouter.post('/direction', async (req, res) => {
  const uid = requireUser(req, res);
  if (!uid) return;
  const body = (req.body || {}) as {
    mode?: 'walking' | 'driving' | 'transit' | 'bicycling';
    origin?: string;
    destination?: string;
    city?: string;
    cityd?: string;
    requestId?: string;
  };
  if (!body.mode || !body.origin || !body.destination) {
    res.status(400).json({ error: '请提供出行方式与起终点' });
    return;
  }
  try {
    res.json(
      await qianyuDirection({
        mode: body.mode,
        origin: body.origin,
        destination: body.destination,
        city: body.city,
        cityd: body.cityd,
        requestId: body.requestId,
      })
    );
  } catch (err) {
    handleErr(res, err, '路线规划失败');
  }
});

qianyuRouter.post('/ip-location', ipLocationRateLimit, async (req, res) => {
  const body = (req.body || {}) as { ip?: string; requestId?: string };
  const explicitIp = body.ip?.trim() || '';
  const detectedIp =
    explicitIp ||
    String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() ||
    req.socket.remoteAddress?.replace(/^::ffff:/, '') ||
    '';
  const ip = detectedIp || '';

  const enrichCenter = (d: Record<string, unknown>) => {
    const rect = typeof d.rectangle === 'string' ? d.rectangle : '';
    const existingLng = typeof d.lng === 'number' ? d.lng : undefined;
    const existingLat = typeof d.lat === 'number' ? d.lat : undefined;
    if (existingLng !== undefined && existingLat !== undefined) return d;
    const center = parseRectangleCenter(rect);
    if (!center) return d;
    return { ...d, lng: center.lng, lat: center.lat };
  };

  // Private / localhost access: attempt Amap egress IP lookup without passing ip param
  if (!ip || (isPrivateIpv4(ip) && !explicitIp)) {
    if (isAmapLiveEnabled()) {
      try {
        const amap = await getAmapIpLocation();
        if (amap.city || amap.province) {
          res.json({
            ok: true,
            isPrivateIp: false,
            source: 'amap-ip',
            ip,
            data: enrichCenter(amap as Record<string, unknown>),
          });
          return;
        }
      } catch {
        // fall through to graceful local response
      }
    }
    res.json({
      ok: true,
      isPrivateIp: true,
      source: 'local',
      ip,
      data: {
        province: '',
        city: '',
        adcode: '',
        message: '当前网络未能识别国内城市，已保持当前城市视角。',
      },
    });
    return;
  }

  if (isPrivateIpv4(ip)) {
    res.json({
      ok: true,
      isPrivateIp: true,
      source: 'local',
      ip,
      data: {
        province: '',
        city: '',
        adcode: '',
        message: '输入的是内网地址，请使用公网 IP 或直接自动定城。',
      },
    });
    return;
  }

  // Public IP: try Qianyu first, fall back to Amap Web Service /v3/ip
  try {
    const qRes = await qianyuIpLocation(ip, body.requestId);
    const data = enrichCenter((qRes.data || {}) as Record<string, unknown>);
    if (data.city || data.province) {
      res.json({ ...qRes, data, ip, isPrivateIp: false, source: 'qianyu' });
      return;
    }
  } catch {
    // fall through to Amap Web Service
  }

  if (isAmapLiveEnabled()) {
    try {
      const amap = await getAmapIpLocation(ip);
      res.json({
        ok: true,
        ip,
        isPrivateIp: false,
        source: 'amap-ip',
        data: enrichCenter(amap as Record<string, unknown>),
      });
      return;
    } catch (err) {
      handleErr(res, err, '所在城市识别失败');
      return;
    }
  }

  res.status(502).json({ error: '所在城市识别失败，请稍后重试' });
});

qianyuRouter.post('/personal-map', async (req, res) => {
  const uid = requireUser(req, res);
  if (!uid) return;
  const body = (req.body || {}) as {
    orgName?: string;
    city?: string;
    lineList?: Array<{
      title: string;
      pointInfoList: Array<{ name: string; lon: number; lat: number; poiId: string }>;
    }>;
    sceneType?: number;
    requestId?: string;
  };
  if (!body.orgName?.trim() || !Array.isArray(body.lineList) || body.lineList.length === 0) {
    res.status(400).json({ error: '请提供路线名称与点位列表' });
    return;
  }
  try {
    const resolvedLines = await Promise.all(
      body.lineList.slice(0, 20).map(async (line) => {
        const pts = await Promise.all(
          (line.pointInfoList || []).slice(0, 16).map(async (pt) => {
            const looksSynthetic =
              !pt.poiId || /^(hz|sh|cd|bj|gz|sz|demo|manual|stop)-/i.test(pt.poiId) || pt.poiId.length < 6;
            if (!looksSynthetic) return pt;
            try {
              const s = await qianyuTextSearch({ keywords: pt.name, city: body.city, offset: 1 });
              const raw = (s.data || {}) as Record<string, unknown>;
              const arr = Array.isArray(raw.pois) ? (raw.pois as Array<Record<string, unknown>>) : [];
              const hit = arr[0];
              if (hit?.id) {
                const coord = (hit.coordinate || {}) as { longitude?: number; latitude?: number };
                const locStr = typeof hit.location === 'string' ? hit.location : '';
                const [lngS, latS] = locStr.split(',');
                const lon = typeof coord.longitude === 'number' ? coord.longitude : Number(lngS);
                const lat = typeof coord.latitude === 'number' ? coord.latitude : Number(latS);
                return {
                  name: pt.name,
                  lon: Number.isFinite(lon) ? lon : pt.lon,
                  lat: Number.isFinite(lat) ? lat : pt.lat,
                  poiId: String(hit.id),
                };
              }
            } catch {
              // keep original point
            }
            return pt;
          })
        );
        return { title: line.title, pointInfoList: pts };
      })
    );

    res.json(
      await qianyuPersonalMap({
        orgName: body.orgName.trim(),
        lineList: resolvedLines,
        sceneType: body.sceneType,
        requestId: body.requestId,
      })
    );
  } catch (err) {
    handleErr(res, err, '生成分享路线图失败');
  }
});

qianyuRouter.post('/brands/search', async (req, res) => {
  const uid = requireUser(req, res);
  if (!uid) return;
  const body = (req.body || {}) as { brandNames?: unknown; requestId?: string };
  const brandNames = safeTrim(body.brandNames);
  if (!brandNames) {
    res.status(400).json({ error: '请输入至少一个品牌名称' });
    return;
  }
  try {
    res.json(await qianyuBrandSearch(brandNames, body.requestId));
  } catch (err) {
    handleErr(res, err, '品牌检索失败');
  }
});

qianyuRouter.post('/stats/poi-category', async (req, res) => {
  const uid = requireUser(req, res);
  if (!uid) return;
  const body = (req.body || {}) as {
    area?: QianyuArea;
    categoryIds?: string;
    nameKeywords?: string;
    requestId?: string;
  };
  if (!isValidArea(body.area) || (!body.categoryIds && !body.nameKeywords)) {
    res.status(400).json({ error: '请提供有效商圈范围及业态关键词' });
    return;
  }
  const origRadius = typeof body.area.radius === 'number' && Number.isFinite(body.area.radius) ? body.area.radius : 0;
  const tryRadii = origRadius > 600 ? [origRadius, 600, 350] : origRadius > 350 ? [origRadius, 350] : [origRadius];
  let lastErr: unknown = null;
  for (let i = 0; i < tryRadii.length; i += 1) {
    const r = tryRadii[i];
    const areaAttempt: QianyuArea = r > 0 ? { ...body.area, radius: r } : body.area;
    try {
      const result = await qianyuPoiCategoryStats(
        { area: areaAttempt, categoryIds: body.categoryIds, nameKeywords: body.nameKeywords },
        i === 0 ? body.requestId : undefined
      );
      res.json({ ...result, effectiveRadius: r || undefined });
      return;
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : '';
      if (!msg.includes('4075') && !msg.includes('10000')) {
        break;
      }
    }
  }
  handleErr(res, lastErr, '周边业态统计失败');
});

qianyuRouter.post('/async/isochrone', async (req, res) => {
  const uid = requireUser(req, res);
  if (!uid) return;
  const body = (req.body || {}) as {
    location?: string;
    travelTimeMinutes?: number;
    transportModeCode?: 1 | 2 | 3 | 4 | 5 | 6;
    calculateMethod?: 1 | 2 | 3;
    smooth?: boolean;
    excludeWater?: boolean;
    originName?: string;
    label?: string;
    requestId?: string;
  };
  const mins = Number(body.travelTimeMinutes);
  if (!body.location || !Number.isFinite(mins) || mins < 1 || mins > 60) {
    res.status(400).json({ error: '请提供中心位置及 1–60 分钟时长' });
    return;
  }
  try {
    res.status(202).json(
      await submitIsochroneTask(
        {
          location: body.location,
          travelTimeMinutes: Math.round(mins),
          transportModeCode: body.transportModeCode ?? 2,
          calculateMethod: body.calculateMethod ?? 3,
          smooth: body.smooth ?? true,
          excludeWater: body.excludeWater ?? true,
          originName: body.originName,
        },
        uid,
        body.label,
        body.requestId
      )
    );
  } catch (err) {
    handleErr(res, err, '出行圈测算提交失败');
  }
});

qianyuRouter.post('/async/grid-traffic', async (req, res) => {
  const uid = requireUser(req, res);
  if (!uid) return;
  const body = (req.body || {}) as {
    area?: QianyuArea;
    startTime?: string;
    endTime?: string;
    holidays?: string;
    label?: string;
    requestId?: string;
  };
  if (!isValidArea(body.area) || !body.startTime || !body.endTime) {
    res.status(400).json({ error: '请提供有效片区与起止日期' });
    return;
  }
  try {
    res.status(202).json(
      await submitGridTrafficTask(
        { area: body.area, startTime: body.startTime, endTime: body.endTime, holidays: body.holidays },
        uid,
        body.label,
        body.requestId
      )
    );
  } catch (err) {
    handleErr(res, err, '片区客流分析提交失败');
  }
});

qianyuRouter.post('/async/profile/single', async (req, res) => {
  const uid = requireUser(req, res);
  if (!uid) return;
  const body = (req.body || {}) as {
    area?: QianyuArea;
    startTime?: string;
    endTime?: string;
    exact?: boolean;
    lowConf?: boolean;
    profileKeys?: string[];
    label?: string;
    requestId?: string;
  };
  if (!isValidArea(body.area) || !body.startTime || !body.endTime) {
    res.status(400).json({ error: '请提供有效范围与起止日期' });
    return;
  }
  try {
    res.status(202).json(
      await submitSingleLocationProfileTask(
        {
          area: body.area,
          startTime: body.startTime,
          endTime: body.endTime,
          exact: body.exact,
          lowConf: body.lowConf,
          profileKeys: body.profileKeys,
        },
        uid,
        body.label,
        body.requestId
      )
    );
  } catch (err) {
    handleErr(res, err, '客群画像分析提交失败');
  }
});

qianyuRouter.get('/tasks', (req, res) => {
  const uid = requireUser(req, res);
  if (!uid) return;
  res.json({ tasks: listQianyuTasks(uid, Number(req.query.limit) || 30) });
});

qianyuRouter.get('/tasks/:taskId', async (req, res) => {
  const uid = requireUser(req, res);
  if (!uid) return;
  const taskId = String(req.params.taskId || '').trim();
  const existing = getQianyuTask(taskId);
  if (!existing || (existing.userId !== uid && req.user?.role !== 'admin')) {
    res.status(404).json({ error: '未找到该分析记录' });
    return;
  }
  try {
    res.json(await refreshQianyuTask(taskId, typeof req.query.taskType === 'string' ? req.query.taskType : undefined));
  } catch (err) {
    handleErr(res, err, '查询分析进度失败');
  }
});

qianyuRouter.get('/tasks/:taskId/result', async (req, res) => {
  const uid = requireUser(req, res);
  if (!uid) return;
  const taskId = String(req.params.taskId || '').trim();
  const existing = getQianyuTask(taskId);
  if (!existing || (existing.userId !== uid && req.user?.role !== 'admin')) {
    res.status(404).json({ error: '未找到该分析记录' });
    return;
  }
  try {
    const result = await fetchQianyuTaskResult(taskId, typeof req.query.taskType === 'string' ? req.query.taskType : undefined);
    res.json({ ok: true, taskId, result });
  } catch (err) {
    handleErr(res, err, '读取分析结果失败');
  }
});
