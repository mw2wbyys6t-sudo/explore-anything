import https from 'node:https';
import { getConfig } from '../config.js';
import { getCached, setCached } from '../db.js';
import { DOMAINS, inferDomainFromTypecode } from '../data/domains.js';
import { estimateMinutes, haversineMeters } from '../utils/geo.js';
import type { UnifiedPoi } from '../types.js';

function asStr(val: unknown): string {
  if (typeof val === 'string') return val.trim();
  if (typeof val === 'number') return String(val);
  return '';
}

function asNum(val: unknown): number | null {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string') {
    const n = Number(val.trim());
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

const CHAIN_BRANDS = [
  '星巴克',
  '瑞幸',
  'luckin',
  '库迪',
  '奈雪',
  '喜茶',
  '蜜雪冰城',
  '麦当劳',
  '肯德基',
  '必胜客',
  '海底捞',
  'manner',
  'm stand',
  'tims',
  'costa',
  '全家',
  '罗森',
  '7-eleven',
];

export function detectIsChain(name: string): boolean {
  const lower = name.toLowerCase();
  return CHAIN_BRANDS.some((brand) => lower.includes(brand));
}

// Rate-pacing queue to respect Amap personal key QPS limits (~3 QPS)
let paceChain: Promise<void> = Promise.resolve();
let lastCallAt = 0;

function enqueuePaced<T>(fn: () => Promise<T>, minGapMs = 340): Promise<T> {
  const run = paceChain.then(async () => {
    const wait = Math.max(0, lastCallAt + minGapMs - Date.now());
    if (wait > 0) {
      await new Promise((r) => setTimeout(r, wait));
    }
    lastCallAt = Date.now();
    return fn();
  });
  paceChain = run.then(
    () => undefined,
    () => undefined
  );
  return run;
}

function httpsGetJsonIPv4<T>(url: string, timeoutMs = 8000): Promise<T> {
  return new Promise((resolve, reject) => {
    const req = https.get(url, { family: 4, timeout: timeoutMs }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => {
        body += chunk;
      });
      res.on('end', () => {
        if ((res.statusCode || 500) >= 400) {
          reject(new Error(`Amap HTTP error ${res.statusCode}`));
          return;
        }
        try {
          resolve(JSON.parse(body) as T);
        } catch (err) {
          reject(err);
        }
      });
    });
    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy(new Error('Amap request timeout'));
    });
  });
}

async function fetchAmapJson<T extends Record<string, unknown>>(
  endpoint: string,
  params: Record<string, string | number | undefined>,
  ttlMs = 1000 * 60 * 15,
  overrideKey?: string
): Promise<T> {
  const key = overrideKey ?? getConfig().amapWebKey;
  if (!key) {
    throw new Error('AMAP_WEB_KEY is not configured');
  }

  const sp = new URLSearchParams();
  sp.set('key', key);
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== '') {
      sp.set(k, String(v));
    }
  }

  const cacheKey = `amap:${endpoint}:${sp.toString().replace(key, 'KEY')}`;
  if (!overrideKey) {
    const cached = getCached<T>(cacheKey);
    if (cached) return cached;
  }

  const url = `https://restapi.amap.com${endpoint}?${sp.toString()}`;

  let data: T | null = null;
  let lastErr: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      data = await enqueuePaced(() => httpsGetJsonIPv4<T>(url));
      if (String(data.infocode) === '10021' && attempt === 0) {
        await new Promise((r) => setTimeout(r, 500));
        continue;
      }
      break;
    } catch (err) {
      lastErr = err;
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 300));
      }
    }
  }

  if (!data) {
    throw lastErr instanceof Error ? lastErr : new Error('Amap request failed');
  }

  if (String(data.status) !== '1') {
    throw new Error(`Amap API error [${asStr(data.infocode)}]: ${asStr(data.info)}`);
  }

  if (!overrideKey) {
    setCached(cacheKey, data, ttlMs);
  }
  return data;
}

export function normalizeAmapPoi(
  raw: Record<string, unknown>,
  refCenter: { lng: number; lat: number },
  travelMode: 'walking' | 'bicycling' | 'driving' = 'walking'
): UnifiedPoi | null {
  const locStr = asStr(raw.location);
  const [lngStr, latStr] = locStr.split(',');
  const lng = Number(lngStr);
  const lat = Number(latStr);
  if (!Number.isFinite(lng) || !Number.isFinite(lat)) return null;

  const name = asStr(raw.name) || '未命名地点';
  const typecode = asStr(raw.typecode);
  const type = asStr(raw.type);
  const domain = inferDomainFromTypecode(typecode, type, name);
  const business = (raw.business && typeof raw.business === 'object' ? raw.business : {}) as Record<string, unknown>;
  const photosRaw = Array.isArray(raw.photos) ? raw.photos : [];
  const photos = photosRaw
    .map((p) => {
      if (!p || typeof p !== 'object') return null;
      const obj = p as Record<string, unknown>;
      const url = asStr(obj.url);
      if (!url) return null;
      return { title: asStr(obj.title) || name, url };
    })
    .filter((x): x is { title: string; url: string } => Boolean(x));

  const tagStr = asStr(business.tag);
  const tags = tagStr
    ? tagStr
        .split(/[,，;；|]/)
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 5)
    : type
        .split(';')
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(-2);

  const rating = asNum(business.rating) ?? 4.2;
  const cost = asNum(business.cost);
  const distanceMeters = asNum(raw.distance) ?? haversineMeters(refCenter.lng, refCenter.lat, lng, lat);
  const isChain = detectIsChain(name);

  return {
    id: asStr(raw.id) || `${lng}-${lat}`,
    name,
    lng,
    lat,
    address: asStr(raw.address) || asStr(raw.adname) || '暂无详细地址',
    city: asStr(raw.cityname).replace(/市$/, ''),
    adname: asStr(raw.adname),
    businessArea: asStr(business.business_area) || asStr(raw.adname),
    type,
    typecode,
    domain,
    domainLabel: DOMAINS[domain].name,
    rating,
    cost,
    opentime: asStr(business.opentime_today) || asStr(business.opentime_week) || '营业时间待确认',
    tel: asStr(business.tel),
    tags,
    photos,
    distanceMeters,
    estimatedMinutes: estimateMinutes(distanceMeters, travelMode),
    discoveryScore: 70,
    discoveryReason: '',
    noveltyLevel: isChain ? 'popular' : 'hidden_gem',
    isExplored: false,
    isChain,
    source: 'amap',
  };
}

export async function searchAmapText(options: {
  keywords?: string;
  types?: string;
  region?: string;
  cityLimit?: boolean;
  pageSize?: number;
  pageNum?: number;
  refCenter: { lng: number; lat: number };
  travelMode?: 'walking' | 'bicycling' | 'driving';
}): Promise<UnifiedPoi[]> {
  const data = await fetchAmapJson<{ pois?: Array<Record<string, unknown>> }>('/v5/place/text', {
    keywords: options.keywords,
    types: options.types,
    region: options.region,
    city_limit: options.cityLimit ? 'true' : 'false',
    show_fields: 'business,navi,photos',
    page_size: options.pageSize ?? 20,
    page_num: options.pageNum ?? 1,
  });
  const pois = Array.isArray(data.pois) ? data.pois : [];
  return pois
    .map((p) => normalizeAmapPoi(p, options.refCenter, options.travelMode))
    .filter((x): x is UnifiedPoi => Boolean(x));
}

export async function searchAmapAround(options: {
  location: { lng: number; lat: number };
  keywords?: string;
  types?: string;
  radius?: number;
  sortrule?: 'distance' | 'weight';
  pageSize?: number;
  travelMode?: 'walking' | 'bicycling' | 'driving';
}): Promise<UnifiedPoi[]> {
  const data = await fetchAmapJson<{ pois?: Array<Record<string, unknown>> }>('/v5/place/around', {
    location: `${options.location.lng.toFixed(6)},${options.location.lat.toFixed(6)}`,
    keywords: options.keywords,
    types: options.types,
    radius: Math.min(50000, Math.max(200, options.radius ?? 3000)),
    sortrule: options.sortrule ?? 'weight',
    show_fields: 'business,navi,photos',
    page_size: options.pageSize ?? 25,
    page_num: 1,
  });
  const pois = Array.isArray(data.pois) ? data.pois : [];
  return pois
    .map((p) => normalizeAmapPoi(p, options.location, options.travelMode))
    .filter((x): x is UnifiedPoi => Boolean(x));
}

export async function searchAmapPolygon(options: {
  polygon: Array<[number, number]>;
  keywords?: string;
  types?: string;
  pageSize?: number;
  refCenter: { lng: number; lat: number };
  travelMode?: 'walking' | 'bicycling' | 'driving';
}): Promise<UnifiedPoi[]> {
  const closed = [...options.polygon];
  if (closed.length >= 3) {
    const first = closed[0];
    const last = closed[closed.length - 1];
    if (first[0] !== last[0] || first[1] !== last[1]) {
      closed.push(first);
    }
  }
  const polyStr = closed.map(([lng, lat]) => `${lng.toFixed(6)},${lat.toFixed(6)}`).join('|');
  const data = await fetchAmapJson<{ pois?: Array<Record<string, unknown>> }>('/v5/place/polygon', {
    polygon: polyStr,
    keywords: options.keywords,
    types: options.types,
    show_fields: 'business,navi,photos',
    page_size: options.pageSize ?? 25,
    page_num: 1,
  });
  const pois = Array.isArray(data.pois) ? data.pois : [];
  return pois
    .map((p) => normalizeAmapPoi(p, options.refCenter, options.travelMode))
    .filter((x): x is UnifiedPoi => Boolean(x));
}

export async function getAmapPoiDetail(
  id: string,
  refCenter: { lng: number; lat: number }
): Promise<UnifiedPoi | null> {
  const data = await fetchAmapJson<{ pois?: Array<Record<string, unknown>> }>('/v5/place/detail', {
    id,
    show_fields: 'business,navi,photos,children',
  });
  const pois = Array.isArray(data.pois) ? data.pois : [];
  if (pois.length === 0) return null;
  return normalizeAmapPoi(pois[0], refCenter);
}

export async function getAmapInputTips(keywords: string, city?: string) {
  const data = await fetchAmapJson<{ tips?: Array<Record<string, unknown>> }>('/v3/assistant/inputtips', {
    keywords,
    city,
    datatype: 'all',
  });
  const tips = Array.isArray(data.tips) ? data.tips : [];
  return tips
    .map((t) => ({
      id: asStr(t.id),
      name: asStr(t.name),
      district: asStr(t.district),
      address: asStr(t.address),
      location: asStr(t.location),
      typecode: asStr(t.typecode),
    }))
    .filter((t) => Boolean(t.name));
}

export async function getAmapRegeo(lng: number, lat: number) {
  const data = await fetchAmapJson<{ regeocode?: Record<string, unknown> }>('/v3/geocode/regeo', {
    location: `${lng.toFixed(6)},${lat.toFixed(6)}`,
    extensions: 'all',
    radius: 600,
  });
  const regeo = data.regeocode || {};
  const addrComp = (regeo.addressComponent || {}) as Record<string, unknown>;
  const areas = Array.isArray(addrComp.businessAreas) ? addrComp.businessAreas : [];
  const firstArea = areas[0] && typeof areas[0] === 'object' ? asStr((areas[0] as Record<string, unknown>).name) : '';
  return {
    formattedAddress: asStr(regeo.formatted_address),
    province: asStr(addrComp.province),
    city: asStr(addrComp.city) || asStr(addrComp.province),
    district: asStr(addrComp.district),
    adcode: asStr(addrComp.adcode),
    businessArea: firstArea || asStr(addrComp.township),
  };
}

export async function getAmapWeather(cityOrAdcode: string) {
  const data = await fetchAmapJson<{ lives?: Array<Record<string, unknown>> }>(
    '/v3/weather/weatherInfo',
    {
      city: cityOrAdcode,
      extensions: 'base',
    },
    1000 * 60 * 30
  );
  const live = Array.isArray(data.lives) ? data.lives[0] : undefined;
  if (!live) return null;
  return {
    city: asStr(live.city),
    weather: asStr(live.weather),
    temperature: asStr(live.temperature),
    winddirection: asStr(live.winddirection),
    windpower: asStr(live.windpower),
    humidity: asStr(live.humidity),
    reporttime: asStr(live.reporttime),
  };
}

export async function getAmapDirection(
  origin: { lng: number; lat: number },
  destination: { lng: number; lat: number },
  mode: 'walking' | 'bicycling' | 'driving'
) {
  const origStr = `${origin.lng.toFixed(6)},${origin.lat.toFixed(6)}`;
  const destStr = `${destination.lng.toFixed(6)},${destination.lat.toFixed(6)}`;

  if (mode === 'walking') {
    const data = await fetchAmapJson<{ route?: { paths?: Array<Record<string, unknown>> } }>(
      '/v3/direction/walking',
      { origin: origStr, destination: destStr }
    );
    const pathObj = data.route?.paths?.[0];
    if (!pathObj) return null;
    const steps = Array.isArray(pathObj.steps) ? (pathObj.steps as Array<Record<string, unknown>>) : [];
    const polyline = parsePolylines(steps.map((s) => asStr(s.polyline)));
    return {
      distance: Number(pathObj.distance || 0),
      duration: Number(pathObj.duration || 0),
      polyline,
      instructions: steps.map((s) => asStr(s.instruction)).filter(Boolean),
    };
  }

  if (mode === 'bicycling') {
    const data = await fetchAmapJson<{ route?: { paths?: Array<Record<string, unknown>> } }>(
      '/v5/direction/bicycling',
      { origin: origStr, destination: destStr, show_fields: 'polyline' }
    );
    const pathObj = data.route?.paths?.[0];
    if (!pathObj) return null;
    const steps = Array.isArray(pathObj.steps) ? (pathObj.steps as Array<Record<string, unknown>>) : [];
    const polyline = parsePolylines(steps.map((s) => asStr(s.polyline)));
    return {
      distance: Number(pathObj.distance || 0),
      duration: Number(pathObj.duration || 0),
      polyline,
      instructions: steps.map((s) => asStr(s.instruction)).filter(Boolean),
    };
  }

  const data = await fetchAmapJson<{ route?: { paths?: Array<Record<string, unknown>> } }>(
    '/v3/direction/driving',
    { origin: origStr, destination: destStr, strategy: 0 }
  );
  const pathObj = data.route?.paths?.[0];
  if (!pathObj) return null;
  const steps = Array.isArray(pathObj.steps) ? (pathObj.steps as Array<Record<string, unknown>>) : [];
  const polyline = parsePolylines(steps.map((s) => asStr(s.polyline)));
  return {
    distance: Number(pathObj.distance || 0),
    duration: Number(pathObj.duration || 0),
    polyline,
    instructions: steps.map((s) => asStr(s.instruction)).filter(Boolean),
  };
}

function parsePolylines(polylines: string[]): Array<[number, number]> {
  const coords: Array<[number, number]> = [];
  for (const seg of polylines) {
    if (!seg) continue;
    for (const pair of seg.split(';')) {
      const [lngStr, latStr] = pair.split(',');
      const lng = Number(lngStr);
      const lat = Number(latStr);
      if (Number.isFinite(lng) && Number.isFinite(lat)) {
        coords.push([lng, lat]);
      }
    }
  }
  return coords;
}

export async function validateAmapWebKey(testKey: string): Promise<{ ok: boolean; message: string }> {
  try {
    await fetchAmapJson('/v3/weather/weatherInfo', { city: '330100' }, 0, testKey);
    return { ok: true, message: '高德 Web 服务 Key 校验通过，已切换至实时高德空间数据。' };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : '高德 Key 校验失败',
    };
  }
}

export async function getAmapGeocode(address: string, city?: string) {
  const data = await fetchAmapJson<{ geocodes?: Array<Record<string, unknown>> }>(
    '/v3/geocode/geo',
    { address, city: city || '' },
    1000 * 60 * 60 * 12
  );
  const first = Array.isArray(data.geocodes) ? data.geocodes[0] : undefined;
  if (!first) return null;
  const [lngStr, latStr] = asStr(first.location).split(',');
  const lng = Number(lngStr);
  const lat = Number(latStr);
  if (!Number.isFinite(lng) || !Number.isFinite(lat)) return null;
  return {
    formattedAddress: asStr(first.formatted_address),
    city: asStr(first.city),
    district: asStr(first.district),
    adcode: asStr(first.adcode),
    lng,
    lat,
  };
}

export async function getAmapTransitDirection(
  origin: { lng: number; lat: number },
  destination: { lng: number; lat: number },
  city: string
) {
  const origStr = `${origin.lng.toFixed(6)},${origin.lat.toFixed(6)}`;
  const destStr = `${destination.lng.toFixed(6)},${destination.lat.toFixed(6)}`;
  const data = await fetchAmapJson<{
    route?: {
      distance?: string;
      transits?: Array<{
        duration?: string;
        cost?: string;
        walking_distance?: string;
        segments?: Array<{
          walking?: { steps?: Array<{ instruction?: string; polyline?: string }> };
          bus?: { buslines?: Array<{ name?: string; departure_stop?: { name?: string }; arrival_stop?: { name?: string }; polyline?: string }> };
        }>;
      }>;
    };
  }>('/v3/direction/transit/integrated', {
    origin: origStr,
    destination: destStr,
    city: city || '杭州',
    cityd: city || '杭州',
  });

  const transit = data.route?.transits?.[0];
  if (!transit) return null;

  const instructions: string[] = [];
  const polylines: string[] = [];
  for (const seg of transit.segments || []) {
    for (const w of seg.walking?.steps || []) {
      if (w.instruction) instructions.push(w.instruction);
      if (w.polyline) polylines.push(w.polyline);
    }
    const busline = seg.bus?.buslines?.[0];
    if (busline?.name) {
      instructions.push(
        `乘坐 ${busline.name}（${busline.departure_stop?.name || ''} → ${busline.arrival_stop?.name || ''}）`
      );
      if (busline.polyline) polylines.push(busline.polyline);
    }
  }

  return {
    distance: Number(data.route?.distance || 0),
    duration: Number(transit.duration || 0),
    cost: Number(transit.cost || 2),
    polyline: parsePolylines(polylines),
    instructions,
  };
}

export function parseRectangleCenter(rectangle: string): { lng: number; lat: number } | null {
  if (!rectangle || !rectangle.includes(';')) return null;
  const [sw, ne] = rectangle.split(';');
  if (!sw || !ne) return null;
  const [lng1, lat1] = sw.split(',').map(Number);
  const [lng2, lat2] = ne.split(',').map(Number);
  if (![lng1, lat1, lng2, lat2].every(Number.isFinite)) return null;
  return {
    lng: Number(((lng1 + lng2) / 2).toFixed(6)),
    lat: Number(((lat1 + lat2) / 2).toFixed(6)),
  };
}

export async function getAmapIpLocation(ip?: string) {
  const params: Record<string, string | number | undefined> = {};
  if (ip) params.ip = ip;
  const data = await fetchAmapJson<{
    province?: string | string[];
    city?: string | string[];
    adcode?: string | string[];
    rectangle?: string | string[];
  }>('/v3/ip', params, 1000 * 60 * 60 * 6);
  const province = asStr(data.province);
  const city = asStr(data.city) || province;
  const adcode = asStr(data.adcode);
  const rectangle = asStr(data.rectangle);
  const center = parseRectangleCenter(rectangle);
  return {
    province,
    city,
    adcode,
    rectangle,
    lng: center?.lng,
    lat: center?.lat,
  };
}

