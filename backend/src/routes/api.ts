import { Router } from 'express';
import {
  generateSessionToken,
  hashPassword,
  verifyPassword,
} from '../auth.js';
import {
  getConfig,
  isAmapLiveEnabled,
  isLlmEnabled,
  updateRuntimeConfig,
} from '../config.js';
import {
  getAmapDirection,
  getAmapInputTips,
  getAmapPoiDetail,
  getAmapRegeo,
  getAmapWeather,
  searchAmapAround,
  searchAmapPolygon,
  searchAmapText,
  validateAmapWebKey,
} from '../amap/client.js';
import { CITY_VECTOR_MAP, DEMO_POIS } from '../data/demoCities.js';
import { CITY_PRESETS, DOMAIN_LIST, DOMAINS, resolveCityPreset } from '../data/domains.js';
import {
  createCollection,
  createSessionRecord,
  createUserAccount,
  deleteCollection,
  deleteFootprint,
  deleteSessionRecord,
  findUserRecordByEmail,
  listCollections,
  listCommercialReports,
  listFootprints,
  saveCommercialReport,
  upsertFootprint,
} from '../db.js';
import { runCommercialAnalysis } from '../engines/commercialEngine.js';
import { analyzeIntent, getDemoPoisForQuery, rerankLivePois } from '../engines/intentEngine.js';
import { scanDomainRadar } from '../engines/radarEngine.js';
import { buildAmapMarkerUri, buildAmapRouteUri, estimateMinutes, haversineMeters } from '../utils/geo.js';
import type { DomainId, UnifiedPoi } from '../types.js';

export const apiRouter = Router();

apiRouter.get('/health', (_req, res) => {
  res.json({
    ok: true,
    mode: isAmapLiveEnabled() ? 'live' : 'demo',
    llmEnabled: isLlmEnabled(),
    timestamp: new Date().toISOString(),
  });
});

// ================== Authentication Endpoints ==================

apiRouter.get('/auth/me', (req, res) => {
  res.json({
    authenticated: Boolean(req.user),
    user: req.user || null,
  });
});

apiRouter.post('/auth/login', (req, res) => {
  const body = (req.body || {}) as {
    email?: string;
    password?: string;
    rememberMe?: boolean;
  };
  const email = (body.email || '').trim().toLowerCase();
  const password = body.password || '';

  if (!email || !password) {
    res.status(400).json({ error: '请输入登录邮箱与密码' });
    return;
  }

  const record = findUserRecordByEmail(email);
  if (!record || !verifyPassword(password, record.passwordHash)) {
    res.status(401).json({ error: '邮箱或密码不正确，请核对后重试' });
    return;
  }

  const token = generateSessionToken();
  const ttlMs = body.rememberMe ? 1000 * 60 * 60 * 24 * 30 : 1000 * 60 * 60 * 24;
  createSessionRecord(token, record.id, ttlMs);

  const { passwordHash: _ignored, ...user } = record;
  res.json({
    ok: true,
    token,
    user,
    message: `欢迎回来，${user.displayName}`,
  });
});

apiRouter.post('/auth/register', (req, res) => {
  const body = (req.body || {}) as {
    email?: string;
    password?: string;
    displayName?: string;
    role?: 'explorer' | 'commercial';
    defaultCity?: string;
  };

  const email = (body.email || '').trim().toLowerCase();
  const displayName = (body.displayName || '').trim();
  const password = body.password || '';
  const role: 'explorer' | 'commercial' = body.role === 'commercial' ? 'commercial' : 'explorer';
  const defaultCity = resolveCityPreset(body.defaultCity).name;

  if (!displayName || displayName.length < 2) {
    res.status(400).json({ error: '请输入至少 2 个字符的昵称或团队名称' });
    return;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    res.status(400).json({ error: '请输入有效的电子邮箱地址' });
    return;
  }
  if (password.length < 6) {
    res.status(400).json({ error: '登录密码长度不能少于 6 位' });
    return;
  }
  if (findUserRecordByEmail(email)) {
    res.status(409).json({ error: '该邮箱已注册，请直接切换到登录页签' });
    return;
  }

  const user = createUserAccount({
    email,
    displayName,
    role,
    passwordHash: hashPassword(password),
    defaultCity,
  });

  const token = generateSessionToken();
  createSessionRecord(token, user.id, 1000 * 60 * 60 * 24 * 30);

  res.status(201).json({
    ok: true,
    token,
    user,
    message: `账号创建成功，欢迎加入千舆觅境`,
  });
});

apiRouter.post('/auth/demo', (req, res) => {
  const body = (req.body || {}) as { persona?: 'explorer' | 'commercial' };
  const targetEmail =
    body.persona === 'commercial' ? 'merchant@qianyu.map' : 'explorer@qianyu.map';
  const record = findUserRecordByEmail(targetEmail);
  if (!record) {
    res.status(404).json({ error: '演示账号未初始化' });
    return;
  }
  const token = generateSessionToken();
  createSessionRecord(token, record.id, 1000 * 60 * 60 * 24 * 7);
  const { passwordHash: _ignored, ...user } = record;
  res.json({
    ok: true,
    token,
    user,
    message: `已进入「${user.displayName}」演示工作台`,
  });
});

apiRouter.post('/auth/logout', (req, res) => {
  if (req.sessionToken) {
    deleteSessionRecord(req.sessionToken);
  }
  res.json({ ok: true });
});

apiRouter.get('/config', (_req, res) => {
  const cfg = getConfig();
  res.json({
    mode: isAmapLiveEnabled() ? 'live' : 'demo',
    amapWebConfigured: cfg.amapWebKey.length > 0,
    amapJsConfigured: cfg.amapJsKey.length > 0,
    amapJsKey: cfg.amapJsKey || '',
    useSecurityProxy: cfg.amapJsSecret.length > 0,
    llmEnabled: isLlmEnabled(),
    llmModel: cfg.llmApiKey ? cfg.llmModel : cfg.deepseekModel,
  });
});

apiRouter.post('/config/runtime', async (req, res) => {
  if (!req.user) {
    res.status(401).json({ error: '请先登录' });
    return;
  }
  if (req.user.role !== 'admin') {
    res.status(403).json({ error: '需要管理员权限' });
    return;
  }
  const body = (req.body || {}) as {
    amapWebKey?: string;
    amapJsKey?: string;
    amapJsSecret?: string;
    llmApiKey?: string;
    llmBaseUrl?: string;
    llmModel?: string;
    resetToDemo?: boolean;
  };

  if (body.resetToDemo) {
    updateRuntimeConfig({ amapWebKey: '', amapJsKey: '', amapJsSecret: '' });
    res.json({ ok: true, mode: 'demo', message: '已切换回演示空间引擎模式。' });
    return;
  }

  if (body.amapWebKey) {
    const check = await validateAmapWebKey(body.amapWebKey.trim());
    if (!check.ok) {
      res.status(400).json({ ok: false, message: check.message });
      return;
    }
  }

  const next = updateRuntimeConfig({
    amapWebKey: body.amapWebKey,
    amapJsKey: body.amapJsKey,
    amapJsSecret: body.amapJsSecret,
    llmApiKey: body.llmApiKey,
    llmBaseUrl: body.llmBaseUrl,
    llmModel: body.llmModel,
  });

  res.json({
    ok: true,
    mode: next.amapWebKey ? 'live' : 'demo',
    amapWebConfigured: Boolean(next.amapWebKey),
    amapJsConfigured: Boolean(next.amapJsKey),
    amapJsKey: next.amapJsKey,
    useSecurityProxy: Boolean(next.amapJsSecret),
    llmEnabled: Boolean(next.llmApiKey),
    message: next.amapWebKey ? '高德服务配置校验成功并已激活。' : '配置已更新。',
  });
});

apiRouter.get('/cities', (_req, res) => {
  res.json({
    cities: CITY_PRESETS,
    domains: DOMAIN_LIST,
  });
});

apiRouter.get('/vector-map/:city', (req, res) => {
  const cityPreset = resolveCityPreset(req.params.city);
  const vector = CITY_VECTOR_MAP[cityPreset.name] || CITY_VECTOR_MAP['杭州'];
  res.json({
    city: cityPreset,
    vector,
  });
});

apiRouter.get('/tips', async (req, res) => {
  const keywords = String(req.query.keywords || '').trim();
  const city = String(req.query.city || '杭州').trim();
  if (!keywords) {
    res.json({ tips: [] });
    return;
  }

  if (isAmapLiveEnabled()) {
    try {
      const tips = await getAmapInputTips(keywords, city);
      res.json({ tips, source: 'amap' });
      return;
    } catch {
      // Fallback to demo tips
    }
  }

  const lower = keywords.toLowerCase();
  const demoTips = DEMO_POIS.filter(
    (p) =>
      p.city === resolveCityPreset(city).name &&
      (p.name.toLowerCase().includes(lower) ||
        p.tags.some((t) => t.toLowerCase().includes(lower)) ||
        p.businessArea.toLowerCase().includes(lower))
  )
    .slice(0, 8)
    .map((p) => ({
      id: p.id,
      name: p.name,
      district: `${p.city} ${p.adname}`,
      address: p.address,
      location: `${p.lng},${p.lat}`,
      typecode: p.typecode,
    }));
  res.json({ tips: demoTips, source: 'demo' });
});

apiRouter.get('/regeo', async (req, res) => {
  const lng = Number(req.query.lng);
  const lat = Number(req.query.lat);
  const cityHint = String(req.query.city || '杭州');
  if (!Number.isFinite(lng) || !Number.isFinite(lat)) {
    res.status(400).json({ error: 'Invalid lng/lat' });
    return;
  }

  if (isAmapLiveEnabled()) {
    try {
      const regeo = await getAmapRegeo(lng, lat);
      res.json({ ...regeo, source: 'amap' });
      return;
    } catch {
      // fallback
    }
  }

  const preset = resolveCityPreset(cityHint);
  const nearest = [...DEMO_POIS]
    .sort((a, b) => haversineMeters(lng, lat, a.lng, a.lat) - haversineMeters(lng, lat, b.lng, b.lat))[0];
  res.json({
    formattedAddress: nearest ? `${nearest.city}${nearest.adname}${nearest.businessArea}附近` : preset.name,
    province: preset.name,
    city: preset.name,
    district: nearest?.adname || '核心区',
    adcode: preset.adcode,
    businessArea: nearest?.businessArea || preset.hotDistricts[0]?.name || '中心商圈',
    source: 'demo',
  });
});

apiRouter.post('/explore/search', async (req, res) => {
  const body = (req.body || {}) as {
    query?: string;
    city?: string;
    center?: { lng: number; lat: number };
    radius?: number;
    polygon?: Array<[number, number]>;
    domain?: DomainId | 'all';
    mode?: 'explorer' | 'commercial';
    travelMode?: 'walking' | 'bicycling' | 'driving';
  };

  const intent = await analyzeIntent({
    query: body.query || '',
    city: body.city,
    mode: body.mode,
  });

  const cityPreset = resolveCityPreset(intent.city);
  const center = body.center ?? cityPreset.center;
  const travelMode = body.travelMode ?? intent.travelMode;
  const radius = body.radius ?? intent.suggestedRadius;
  const domainFilter = body.domain && body.domain !== 'all' ? body.domain : undefined;

  const userId = req.user?.id ?? 0;

  const [radar, commercial] = await Promise.all([
    scanDomainRadar({
      city: cityPreset.name,
      center,
      radius,
      polygon: body.polygon,
      userId,
    }),
    intent.mode === 'commercial'
      ? runCommercialAnalysis({
          city: cityPreset.name,
          center,
          radius,
          categoryQuery: body.query || '咖啡',
          polygon: body.polygon,
        })
      : Promise.resolve(null),
  ]);

  let pois: UnifiedPoi[] = [];
  let source: 'amap' | 'demo' = 'demo';

  if (isAmapLiveEnabled()) {
    try {
      const trimmedQuery = (body.query || '').trim();
      if (!trimmedQuery && !domainFilter && radar.source === 'amap' && radar.domainPois.length > 0) {
        pois = rerankLivePois(radar.domainPois, intent, userId);
        source = 'amap';
      } else if (!trimmedQuery && domainFilter && radar.source === 'amap') {
        const domainMetric = radar.metrics.find((m) => m.domain === domainFilter);
        const targetTypes = DOMAINS[domainFilter].typecodes.slice(0, 3).join('|');
        const kw =
          domainFilter === 'craft_heritage'
            ? '手作|陶艺'
            : domainFilter === 'book_thought'
              ? '书店|图书馆'
              : undefined;
        const fetched =
          body.polygon && body.polygon.length >= 3
            ? await searchAmapPolygon({
                polygon: body.polygon,
                keywords: kw,
                types: kw ? undefined : targetTypes,
                pageSize: 20,
                refCenter: center,
                travelMode,
              })
            : await searchAmapAround({
                location: center,
                keywords: kw,
                types: kw ? undefined : targetTypes,
                radius,
                sortrule: 'weight',
                pageSize: 20,
                travelMode,
              });
        const merged = fetched.length > 0 ? fetched : domainMetric?.topPick ? [domainMetric.topPick] : [];
        if (merged.length > 0) {
          pois = rerankLivePois(
            merged.map((p) => ({ ...p, domain: domainFilter, domainLabel: DOMAINS[domainFilter].name })),
            intent,
            userId
          );
          source = 'amap';
        }
      } else {
        const targetTypes = domainFilter ? DOMAINS[domainFilter].typecodes.slice(0, 3).join('|') : undefined;
        const searchQueries = intent.keywords.slice(0, 2);
        const batchResults = await Promise.all(
          searchQueries.map((kw) => {
            if (body.polygon && body.polygon.length >= 3) {
              return searchAmapPolygon({
                polygon: body.polygon,
                keywords: kw,
                types: targetTypes,
                pageSize: 15,
                refCenter: center,
                travelMode,
              });
            }
            if (body.center || !trimmedQuery) {
              return searchAmapAround({
                location: center,
                keywords: kw,
                types: targetTypes,
                radius,
                sortrule: 'weight',
                pageSize: 15,
                travelMode,
              });
            }
            return searchAmapText({
              keywords: kw,
              types: targetTypes,
              region: cityPreset.name,
              cityLimit: true,
              pageSize: 15,
              refCenter: center,
              travelMode,
            });
          })
        );

        const merged = batchResults.flat();
        if (merged.length > 0) {
          pois = rerankLivePois(merged, intent, userId);
          source = 'amap';
        }
      }
    } catch {
      // Fallback transparently to demo engine
    }
  }

  if (source === 'demo') {
    pois = getDemoPoisForQuery({
      city: cityPreset.name,
      center,
      radius,
      polygon: body.polygon,
      intent: { ...intent, travelMode },
      domainFilter: body.domain,
      userId,
    });
  }

  res.json({
    intent,
    city: cityPreset,
    center,
    radius,
    pois,
    radar: radar.metrics,
    commercial,
    source,
  });
});

apiRouter.post('/explore/radar', async (req, res) => {
  const userId = req.user?.id ?? 0;
  const body = (req.body || {}) as {
    city?: string;
    center?: { lng: number; lat: number };
    radius?: number;
    polygon?: Array<[number, number]>;
  };
  const cityPreset = resolveCityPreset(body.city);
  const center = body.center ?? cityPreset.center;
  const radius = body.radius ?? 3000;
  const result = await scanDomainRadar({
    city: cityPreset.name,
    center,
    radius,
    polygon: body.polygon,
    userId,
  });
  res.json({
    city: cityPreset,
    center,
    radius,
    ...result,
  });
});

apiRouter.post('/explore/blindbox', async (req, res) => {
  const userId = req.user?.id ?? 0;
  const body = (req.body || {}) as {
    city?: string;
    center?: { lng: number; lat: number };
    radius?: number;
    travelMode?: 'walking' | 'bicycling' | 'driving';
    excludeIds?: string[];
  };
  const cityPreset = resolveCityPreset(body.city);
  const center = body.center ?? cityPreset.center;
  const radius = body.radius ?? 3500;
  const travelMode = body.travelMode ?? 'walking';

  const intent = await analyzeIntent({
    query: '冷门小众未知领域宝藏',
    city: cityPreset.name,
    mode: 'explorer',
  });

  let candidates: UnifiedPoi[] = [];
  if (isAmapLiveEnabled()) {
    try {
      const radar = await scanDomainRadar({ city: cityPreset.name, center, radius, userId });
      const topBlindDomains = radar.metrics
        .filter((m) => m.status === 'unexplored' && m.topPick)
        .map((m) => m.topPick as UnifiedPoi);
      const livePool = topBlindDomains.length > 0 ? topBlindDomains : radar.domainPois;
      if (livePool.length > 0) {
        candidates = rerankLivePois(livePool, intent, userId);
      }
    } catch {
      // fallback
    }
  }

  if (candidates.length === 0) {
    candidates = getDemoPoisForQuery({
      city: cityPreset.name,
      center,
      radius,
      intent: { ...intent, travelMode },
      userId,
    });
  }

  const excludeSet = new Set(body.excludeIds || []);
  const freshPool = candidates.filter((c) => !excludeSet.has(c.id) && !c.isChain);
  const pool = freshPool.length > 0 ? freshPool : candidates;

  // Prefer blindspot / hidden_gem candidates with slight randomness
  const topPool = pool.slice(0, Math.min(6, pool.length));
  const picked = topPool[Math.floor(Math.random() * topPool.length)] || pool[0] || null;

  res.json({
    picked,
    alternatives: topPool.filter((p) => p.id !== picked?.id).slice(0, 3),
    source: picked?.source || 'demo',
  });
});

apiRouter.get('/poi/detail/:id', async (req, res) => {
  const userId = req.user?.id ?? 0;
  const id = req.params.id;
  const lng = Number(req.query.lng || 120.1614);
  const lat = Number(req.query.lat || 30.2646);
  const cityHint = String(req.query.city || '杭州');
  const cityPreset = resolveCityPreset(cityHint);

  let poi: UnifiedPoi | null = null;
  if (isAmapLiveEnabled() && !id.includes('-')) {
    try {
      poi = await getAmapPoiDetail(id, { lng, lat });
      if (poi) {
        poi.isExplored = listFootprints(userId).some((f) => f.poiId === poi!.id);
      }
    } catch {
      // fallback
    }
  }

  if (!poi) {
    const seed = DEMO_POIS.find((p) => p.id === id);
    if (seed) {
      const dist = haversineMeters(lng, lat, seed.lng, seed.lat);
      poi = {
        id: seed.id,
        name: seed.name,
        lng: seed.lng,
        lat: seed.lat,
        address: seed.address,
        city: seed.city,
        adname: seed.adname,
        businessArea: seed.businessArea,
        type: seed.type,
        typecode: seed.typecode,
        domain: seed.domain,
        domainLabel: DOMAINS[seed.domain].name,
        rating: seed.rating,
        cost: seed.cost,
        opentime: seed.opentime,
        tel: seed.tel,
        tags: seed.tags,
        photos: [],
        distanceMeters: dist,
        estimatedMinutes: estimateMinutes(dist, 'walking'),
        discoveryScore: Math.round(76 + (seed.rating - 4.0) * 14),
        discoveryReason: seed.highlightNote,
        noveltyLevel: seed.isChain ? 'popular' : 'hidden_gem',
        isExplored: listFootprints(userId).some((f) => f.poiId === seed.id),
        isChain: seed.isChain,
        commercialBadge: seed.commercialBadge,
        source: 'demo',
      };
    }
  }

  if (!poi) {
    res.status(404).json({ error: 'POI not found' });
    return;
  }

  let weather: {
    city: string;
    weather: string;
    temperature: string;
    winddirection: string;
    windpower: string;
  } | null = null;
  if (isAmapLiveEnabled()) {
    try {
      weather = await getAmapWeather(cityPreset.adcode);
    } catch {
      // ignore
    }
  }
  if (!weather) {
    weather = {
      city: poi.city || cityPreset.name,
      weather: '晴间多云',
      temperature: '18',
      winddirection: '东南',
      windpower: '≤3',
    };
  }

  res.json({
    poi,
    weather,
    amapUri: buildAmapMarkerUri(poi.lng, poi.lat, poi.name),
  });
});

apiRouter.post('/route/plan', async (req, res) => {
  const body = (req.body || {}) as {
    stops: Array<{ id: string; name: string; lng: number; lat: number }>;
    mode?: 'walking' | 'bicycling' | 'driving';
  };
  const stops = Array.isArray(body.stops) ? body.stops : [];
  const mode = body.mode || 'walking';

  if (stops.length < 2) {
    res.status(400).json({ error: '需要至少 2 个点位才能串联探索动线' });
    return;
  }

  let totalDistance = 0;
  let totalDurationSec = 0;
  const polyline: Array<[number, number]> = [];
  const legs: Array<{ from: string; to: string; distance: number; durationMin: number }> = [];
  let source: 'amap' | 'demo' = 'demo';

  for (let i = 0; i < stops.length - 1; i++) {
    const a = stops[i];
    const b = stops[i + 1];
    let legDone = false;

    if (isAmapLiveEnabled()) {
      try {
        const dir = await getAmapDirection(a, b, mode);
        if (dir) {
          totalDistance += dir.distance;
          totalDurationSec += dir.duration;
          polyline.push(...dir.polyline);
          legs.push({
            from: a.name,
            to: b.name,
            distance: dir.distance,
            durationMin: Math.max(1, Math.round(dir.duration / 60)),
          });
          source = 'amap';
          legDone = true;
        }
      } catch {
        // fallback to geometric interpolation
      }
    }

    if (!legDone) {
      const dist = haversineMeters(a.lng, a.lat, b.lng, b.lat);
      const mins = estimateMinutes(dist, mode);
      totalDistance += dist;
      totalDurationSec += mins * 60;
      const midLng = (a.lng + b.lng) / 2 + 0.0005;
      const midLat = (a.lat + b.lat) / 2 - 0.0004;
      polyline.push([a.lng, a.lat], [midLng, midLat], [b.lng, b.lat]);
      legs.push({
        from: a.name,
        to: b.name,
        distance: dist,
        durationMin: mins,
      });
    }
  }

  const uriMode = mode === 'walking' ? 'walk' : mode === 'bicycling' ? 'ride' : 'car';
  res.json({
    mode,
    totalDistance,
    totalMinutes: Math.max(1, Math.round(totalDurationSec / 60)),
    legs,
    polyline,
    amapRouteUri: buildAmapRouteUri(stops, uriMode),
    source,
  });
});

apiRouter.post('/commercial/analyze', async (req, res) => {
  const body = (req.body || {}) as {
    city?: string;
    center?: { lng: number; lat: number };
    radius?: number;
    categoryQuery?: string;
    polygon?: Array<[number, number]>;
  };

  const cityPreset = resolveCityPreset(body.city);
  const center = body.center ?? cityPreset.center;
  const radius = body.radius ?? 2000;
  const categoryQuery = body.categoryQuery || '精品咖啡';

  const analysis = await runCommercialAnalysis({
    city: cityPreset.name,
    center,
    radius,
    categoryQuery,
    polygon: body.polygon,
  });

  res.json(analysis);
});

apiRouter.get('/footprints', (req, res) => {
  const userId = req.user?.id ?? 0;
  const footprints = listFootprints(userId);
  const domainCounts = DOMAIN_LIST.map((d) => ({
    domain: d.id,
    name: d.name,
    shortName: d.shortName,
    color: d.color,
    count: footprints.filter((f) => f.domain === d.id).length,
  }));
  const illuminatedCount = domainCounts.filter((d) => d.count > 0).length;
  res.json({
    footprints,
    domainCounts,
    illuminatedCount,
    totalDomains: DOMAIN_LIST.length,
  });
});

apiRouter.post('/footprints', (req, res) => {
  const userId = req.user?.id ?? 0;
  const body = (req.body || {}) as {
    poiId: string;
    name: string;
    domain: DomainId;
    typecode?: string;
    city?: string;
    adname?: string;
    lng: number;
    lat: number;
    status?: 'discovered' | 'visited' | 'saved';
    note?: string;
  };
  if (!body.poiId || !body.name || !Number.isFinite(body.lng) || !Number.isFinite(body.lat)) {
    res.status(400).json({ error: 'Missing required footprint fields' });
    return;
  }
  const saved = upsertFootprint(
    {
      ...body,
      domain: body.domain in DOMAINS ? body.domain : 'craft_heritage',
    },
    userId
  );
  res.status(201).json({ footprint: saved });
});

apiRouter.delete('/footprints/:id', (req, res) => {
  const userId = req.user?.id ?? 0;
  const id = Number(req.params.id);
  const ok = deleteFootprint(id, userId);
  res.json({ ok });
});

apiRouter.get('/collections', (req, res) => {
  const userId = req.user?.id ?? 0;
  res.json({ collections: listCollections(userId) });
});

apiRouter.post('/collections', (req, res) => {
  const userId = req.user?.id ?? 0;
  const body = (req.body || {}) as {
    title: string;
    mode?: 'explorer' | 'commercial';
    city?: string;
    items: Array<{
      poiId: string;
      name: string;
      lng: number;
      lat: number;
      domain: string;
      cost: number | null;
      rating: number;
      address: string;
    }>;
    summary?: string;
  };
  if (!body.title || !Array.isArray(body.items) || body.items.length === 0) {
    res.status(400).json({ error: '请填写清单名称并至少包含一个点位' });
    return;
  }
  const created = createCollection(
    {
      title: body.title,
      mode: body.mode || 'explorer',
      city: body.city || '杭州',
      items: body.items,
      summary: body.summary || '',
    },
    userId
  );
  res.status(201).json({ collection: created });
});

apiRouter.delete('/collections/:id', (req, res) => {
  const userId = req.user?.id ?? 0;
  const ok = deleteCollection(Number(req.params.id), userId);
  res.json({ ok });
});

apiRouter.get('/reports', (req, res) => {
  const userId = req.user?.id ?? 0;
  res.json({ reports: listCommercialReports(userId) });
});

apiRouter.post('/reports', (req, res) => {
  const userId = req.user?.id ?? 0;
  const body = (req.body || {}) as {
    title: string;
    city: string;
    center: { lng: number; lat: number };
    radius: number;
    category: string;
    opportunityScore: number;
    metrics: Record<string, unknown>;
    markdown: string;
  };
  if (!body.title || !body.markdown) {
    res.status(400).json({ error: 'Invalid commercial report payload' });
    return;
  }
  const saved = saveCommercialReport(
    {
      title: body.title,
      city: body.city,
      centerLng: body.center.lng,
      centerLat: body.center.lat,
      radius: body.radius,
      category: body.category,
      opportunityScore: body.opportunityScore,
      metrics: body.metrics as never,
      markdown: body.markdown,
    },
    userId
  );
  res.status(201).json({ report: saved });
});
