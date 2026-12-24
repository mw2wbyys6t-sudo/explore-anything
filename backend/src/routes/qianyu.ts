import { Router, type Request, type Response } from 'express';
import {
  fetchQianyuTaskResult,
  getQianyuStatus,
  qianyuBrandSearch,
  qianyuDirection,
  qianyuGeo,
  qianyuGridPoiBrandStats,
  qianyuGridPoiCategoryStats,
  qianyuIpLocation,
  qianyuPersonalMap,
  qianyuPoiBrandStats,
  qianyuPoiCategoryStats,
  qianyuRegeocode,
  qianyuSchemaNavi,
  qianyuSchemaTakeTaxi,
  qianyuTextSearch,
  refreshQianyuTask,
  submitAreaSelectTask,
  submitCrowdAggregateProfileTask,
  submitCrowdBatchProfileTask,
  submitCrowdSetCountTask,
  submitGridTrafficTask,
  submitIsochroneTask,
  submitRoadTrafficTask,
  submitSingleLocationProfileTask,
  submitStayStatisticsTask,
  type QianyuArea,
} from '../amap/qianyuClient.js';
import { getQianyuTask, listQianyuTasks } from '../db.js';

export const qianyuRouter = Router();

function requireUser(req: Request, res: Response): number | null {
  if (!req.user?.id) {
    res.status(401).json({ error: '请先登录后再调用空间大数据分析能力' });
    return null;
  }
  return req.user.id;
}

function handleErr(res: Response, err: unknown, fallback: string) {
  const msg = err instanceof Error ? err.message : fallback;
  res.status(502).json({ error: msg });
}

function isValidArea(area: unknown): area is QianyuArea {
  if (!area || typeof area !== 'object') return false;
  const a = area as Record<string, unknown>;
  return Boolean(a.location || a.poiId || a.polygon || a.geojson || a.adcode);
}

// =========================================================================
// Free Capability Status & Introspection
// =========================================================================

qianyuRouter.get('/status', async (_req, res) => {
  try {
    const status = await getQianyuStatus();
    res.json(status);
  } catch (err) {
    handleErr(res, err, '空间引擎状态探测失败');
  }
});

// =========================================================================
// Free App Deep-Links (schema_navi / schema_take_taxi)
// =========================================================================

qianyuRouter.post('/schema-navi', async (req, res) => {
  const body = (req.body || {}) as { lon?: number; lat?: number; lng?: number; requestId?: string };
  const lon = Number(body.lon ?? body.lng);
  const lat = Number(body.lat);
  if (!Number.isFinite(lon) || !Number.isFinite(lat)) {
    res.status(400).json({ error: '请提供有效的经纬度坐标' });
    return;
  }
  try {
    const r = await qianyuSchemaNavi(lon, lat, body.requestId);
    res.json({ ok: true, schemaUrl: r.data?.schemaUrl || '', cached: r.cached });
  } catch (err) {
    handleErr(res, err, '生成导航唤起链接失败');
  }
});

qianyuRouter.post('/schema-taxi', async (req, res) => {
  const body = (req.body || {}) as {
    dlon?: number;
    dlat?: number;
    dname?: string;
    slon?: number;
    slat?: number;
    sname?: string;
    requestId?: string;
  };
  const dlon = Number(body.dlon);
  const dlat = Number(body.dlat);
  const dname = String(body.dname || '').trim();
  if (!Number.isFinite(dlon) || !Number.isFinite(dlat) || !dname) {
    res.status(400).json({ error: '请提供目的地经纬度与名称' });
    return;
  }
  try {
    const r = await qianyuSchemaTakeTaxi({
      dlon,
      dlat,
      dname,
      slon: typeof body.slon === 'number' ? body.slon : undefined,
      slat: typeof body.slat === 'number' ? body.slat : undefined,
      sname: body.sname,
      requestId: body.requestId,
    });
    res.json({ ok: true, schemaUrl: r.data?.schemaUrl || '', cached: r.cached });
  } catch (err) {
    handleErr(res, err, '生成打车唤起链接失败');
  }
});

// =========================================================================
// Foundation LBS (geo / regeocode / text_search / direction / ip_location / personal_map)
// =========================================================================

qianyuRouter.post('/geo', async (req, res) => {
  const uid = requireUser(req, res);
  if (!uid) return;
  const body = (req.body || {}) as { address?: string; city?: string; requestId?: string };
  if (!body.address?.trim()) {
    res.status(400).json({ error: '请输入待编码的结构化地址' });
    return;
  }
  try {
    res.json(await qianyuGeo(body.address.trim(), body.city?.trim(), body.requestId));
  } catch (err) {
    handleErr(res, err, '地理编码调用失败');
  }
});

qianyuRouter.post('/regeocode', async (req, res) => {
  const uid = requireUser(req, res);
  if (!uid) return;
  const body = (req.body || {}) as {
    longitude?: number;
    latitude?: number;
    locations?: Array<{ longitude: number; latitude: number }>;
    withAoi?: boolean;
    requestId?: string;
  };
  try {
    res.json(await qianyuRegeocode(body));
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : '逆地理编码参数无效' });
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
    res.status(400).json({ error: '请提供 keywords 或批量 queries' });
    return;
  }
  try {
    res.json(await qianyuTextSearch(body));
  } catch (err) {
    handleErr(res, err, '千舆关键词检索失败');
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
    res.status(400).json({ error: '请提供 mode、origin 和 destination' });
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
    handleErr(res, err, '路径规划调用失败');
  }
});

function isPrivateIpv4(ip: string): boolean {
  return /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|::1$|localhost$)/.test(ip);
}

qianyuRouter.post('/ip-location', async (req, res) => {
  const uid = requireUser(req, res);
  if (!uid) return;
  const body = (req.body || {}) as { ip?: string; requestId?: string };
  const ip =
    body.ip?.trim() ||
    String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() ||
    req.socket.remoteAddress?.replace(/^::ffff:/, '') ||
    '';
  if (!ip) {
    res.status(400).json({ error: '请提供待定位的公网 IPv4' });
    return;
  }
  if (isPrivateIpv4(ip)) {
    res.json({
      ok: true,
      isPrivateIp: true,
      ip,
      data: {
        province: '',
        city: '',
        adcode: '',
        message: '当前为本地/内网 IP，可输入公网 IPv4 测试城市归属查询（如部署到公网后将自动识别访客城市）。',
      },
    });
    return;
  }
  try {
    res.json({ ...(await qianyuIpLocation(ip, body.requestId)), ip, isPrivateIp: false });
  } catch (err) {
    handleErr(res, err, 'IP 城市定位调用失败');
  }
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
    res.status(400).json({ error: '请提供地图标题与至少一条路线点位' });
    return;
  }
  try {
    // Auto-resolve demo or missing poiId via text_search so shareable maps always work seamlessly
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
              // keep original pt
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
    handleErr(res, err, '生成个人分享地图失败');
  }
});

// =========================================================================
// Sync Spatial & Brand Stats (5 tools)
// =========================================================================

qianyuRouter.post('/brands/search', async (req, res) => {
  const uid = requireUser(req, res);
  if (!uid) return;
  const body = (req.body || {}) as { brandNames?: string; requestId?: string };
  if (!body.brandNames?.trim()) {
    res.status(400).json({ error: '请输入至少一个品牌名称' });
    return;
  }
  try {
    res.json(await qianyuBrandSearch(body.brandNames.trim(), body.requestId));
  } catch (err) {
    handleErr(res, err, '品牌编码检索失败');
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
    res.status(400).json({ error: '请提供有效围栏 area 以及 categoryIds 或 nameKeywords' });
    return;
  }
  try {
    res.json(
      await qianyuPoiCategoryStats(
        {
          area: body.area,
          categoryIds: body.categoryIds,
          nameKeywords: body.nameKeywords,
        },
        body.requestId
      )
    );
  } catch (err) {
    handleErr(res, err, '围栏品类统计失败');
  }
});

qianyuRouter.post('/stats/poi-brand', async (req, res) => {
  const uid = requireUser(req, res);
  if (!uid) return;
  const body = (req.body || {}) as { area?: QianyuArea; brandCodes?: string; requestId?: string };
  if (!isValidArea(body.area) || !body.brandCodes?.trim()) {
    res.status(400).json({ error: '请提供有效围栏 area 与品牌编码 brandCodes' });
    return;
  }
  try {
    res.json(await qianyuPoiBrandStats({ area: body.area, brandCodes: body.brandCodes.trim() }, body.requestId));
  } catch (err) {
    handleErr(res, err, '围栏品牌统计失败');
  }
});

qianyuRouter.post('/stats/grid-category', async (req, res) => {
  const uid = requireUser(req, res);
  if (!uid) return;
  const body = (req.body || {}) as {
    area?: QianyuArea;
    categoryIds?: string;
    nameKeywords?: string;
    gridSize?: 100 | 500;
    requestId?: string;
  };
  if (!isValidArea(body.area) || (!body.categoryIds && !body.nameKeywords)) {
    res.status(400).json({ error: '请提供有效围栏 area 以及 categoryIds 或 nameKeywords' });
    return;
  }
  try {
    res.json(
      await qianyuGridPoiCategoryStats(
        {
          area: body.area,
          categoryIds: body.categoryIds,
          nameKeywords: body.nameKeywords,
          gridSize: body.gridSize === 100 ? 100 : 500,
        },
        body.requestId
      )
    );
  } catch (err) {
    handleErr(res, err, '网格品类统计失败');
  }
});

qianyuRouter.post('/stats/grid-brand', async (req, res) => {
  const uid = requireUser(req, res);
  if (!uid) return;
  const body = (req.body || {}) as {
    area?: QianyuArea;
    brandCodes?: string;
    gridSize?: 100 | 500;
    requestId?: string;
  };
  if (!isValidArea(body.area) || !body.brandCodes?.trim()) {
    res.status(400).json({ error: '请提供有效围栏 area 与品牌编码 brandCodes' });
    return;
  }
  try {
    res.json(
      await qianyuGridPoiBrandStats(
        {
          area: body.area,
          brandCodes: body.brandCodes.trim(),
          gridSize: body.gridSize === 100 ? 100 : 500,
        },
        body.requestId
      )
    );
  } catch (err) {
    handleErr(res, err, '网格品牌统计失败');
  }
});

// =========================================================================
// Async Spatio-Temporal & Crowd Analytics (9 submitters)
// =========================================================================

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
    res.status(400).json({ error: '请提供中心坐标 location（lng,lat）及 1–60 分钟时长' });
    return;
  }
  try {
    const out = await submitIsochroneTask(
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
    );
    res.status(202).json(out);
  } catch (err) {
    handleErr(res, err, '等时圈任务提交失败');
  }
});

qianyuRouter.post('/async/area-select', async (req, res) => {
  const uid = requireUser(req, res);
  if (!uid) return;
  const body = (req.body || {}) as {
    busLines?: Array<{ citycode: string; keyName: string; bufferRadius?: number }>;
    label?: string;
    requestId?: string;
  };
  if (!Array.isArray(body.busLines) || body.busLines.length === 0) {
    res.status(400).json({ error: '请提供至少一条公交线路 busLines' });
    return;
  }
  try {
    res.status(202).json(await submitAreaSelectTask({ busLines: body.busLines }, uid, body.label, body.requestId));
  } catch (err) {
    handleErr(res, err, '公交圈选任务提交失败');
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
    res.status(400).json({ error: '请提供有效范围 area 及起止日期 startTime / endTime' });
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
    handleErr(res, err, '网格客流任务提交失败');
  }
});

qianyuRouter.post('/async/road-traffic', async (req, res) => {
  const uid = requireUser(req, res);
  if (!uid) return;
  const body = (req.body || {}) as {
    area?: QianyuArea;
    startTime?: string;
    endTime?: string;
    label?: string;
    requestId?: string;
  };
  if (!isValidArea(body.area) || !body.startTime || !body.endTime) {
    res.status(400).json({ error: '请提供有效范围 area 及起止日期 startTime / endTime' });
    return;
  }
  try {
    res.status(202).json(
      await submitRoadTrafficTask(
        { area: body.area, startTime: body.startTime, endTime: body.endTime },
        uid,
        body.label,
        body.requestId
      )
    );
  } catch (err) {
    handleErr(res, err, '道路车流任务提交失败');
  }
});

qianyuRouter.post('/async/stay-stats', async (req, res) => {
  const uid = requireUser(req, res);
  if (!uid) return;
  const body = (req.body || {}) as {
    poiId?: string;
    startTime?: string;
    endTime?: string;
    hourly?: boolean;
    includeProfile?: boolean;
    profileKeys?: string[];
    label?: string;
    requestId?: string;
  };
  if (!body.poiId?.trim() || !body.startTime || !body.endTime) {
    res.status(400).json({ error: '请提供 poiId、startTime 和 endTime' });
    return;
  }
  try {
    res.status(202).json(
      await submitStayStatisticsTask(
        {
          poiId: body.poiId.trim(),
          startTime: body.startTime,
          endTime: body.endTime,
          hourly: body.hourly,
          includeProfile: body.includeProfile,
          profileKeys: body.profileKeys,
        },
        uid,
        body.label,
        body.requestId
      )
    );
  } catch (err) {
    handleErr(res, err, '驻留人数任务提交失败');
  }
});

qianyuRouter.post('/async/crowd-set-count', async (req, res) => {
  const uid = requireUser(req, res);
  if (!uid) return;
  const body = (req.body || {}) as { query?: Record<string, unknown>; label?: string; requestId?: string };
  if (!body.query || typeof body.query !== 'object') {
    res.status(400).json({ error: '请提供集合表达式 query' });
    return;
  }
  try {
    res.status(202).json(await submitCrowdSetCountTask({ query: body.query }, uid, body.label, body.requestId));
  } catch (err) {
    handleErr(res, err, '人群集合计数任务提交失败');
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
    res.status(400).json({ error: '请提供有效范围 area 及起止日期 startTime / endTime' });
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
    handleErr(res, err, '单地点画像任务提交失败');
  }
});

qianyuRouter.post('/async/profile/aggregate', async (req, res) => {
  const uid = requireUser(req, res);
  if (!uid) return;
  const body = (req.body || {}) as {
    locations?: QianyuArea[];
    startTime?: string;
    endTime?: string;
    profileKeys?: string[];
    label?: string;
    requestId?: string;
  };
  if (!Array.isArray(body.locations) || body.locations.length === 0 || !body.startTime || !body.endTime) {
    res.status(400).json({ error: '请提供 1–200 个地点 locations 及起止日期' });
    return;
  }
  try {
    res.status(202).json(
      await submitCrowdAggregateProfileTask(
        {
          locations: body.locations,
          startTime: body.startTime,
          endTime: body.endTime,
          profileKeys: body.profileKeys,
        },
        uid,
        body.label,
        body.requestId
      )
    );
  } catch (err) {
    handleErr(res, err, '多地点聚合画像任务提交失败');
  }
});

qianyuRouter.post('/async/profile/batch', async (req, res) => {
  const uid = requireUser(req, res);
  if (!uid) return;
  const body = (req.body || {}) as {
    ranges?: Array<{ label: string; area: QianyuArea }>;
    startTime?: string;
    endTime?: string;
    profileKeys?: string[];
    label?: string;
    requestId?: string;
  };
  if (!Array.isArray(body.ranges) || body.ranges.length < 5 || !body.startTime || !body.endTime) {
    res.status(400).json({ error: '多地点对比画像需提供 5–40 个候选范围 ranges 及起止日期' });
    return;
  }
  try {
    res.status(202).json(
      await submitCrowdBatchProfileTask(
        {
          ranges: body.ranges,
          startTime: body.startTime,
          endTime: body.endTime,
          profileKeys: body.profileKeys,
        },
        uid,
        body.label,
        body.requestId
      )
    );
  } catch (err) {
    handleErr(res, err, '多地点对比画像任务提交失败');
  }
});

// =========================================================================
// Task Tracking & Free Polling (get_task_status / get_task_result)
// =========================================================================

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
  if (existing && existing.userId !== uid && req.user?.role !== 'admin') {
    res.status(404).json({ error: '未找到该任务记录' });
    return;
  }
  try {
    const out = await refreshQianyuTask(taskId, typeof req.query.taskType === 'string' ? req.query.taskType : undefined);
    res.json(out);
  } catch (err) {
    handleErr(res, err, '查询异步任务进度失败');
  }
});

qianyuRouter.get('/tasks/:taskId/result', async (req, res) => {
  const uid = requireUser(req, res);
  if (!uid) return;
  const taskId = String(req.params.taskId || '').trim();
  const existing = getQianyuTask(taskId);
  if (existing && existing.userId !== uid && req.user?.role !== 'admin') {
    res.status(404).json({ error: '未找到该任务记录' });
    return;
  }
  try {
    const result = await fetchQianyuTaskResult(taskId, typeof req.query.taskType === 'string' ? req.query.taskType : undefined);
    res.json({ ok: true, taskId, result });
  } catch (err) {
    handleErr(res, err, '读取异步任务结果失败');
  }
});
