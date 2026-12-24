import {
  getAmapDirection,
  getAmapGeocode,
  getAmapTransitDirection,
  getAmapWeather,
  searchAmapAround,
  searchAmapText,
} from '../amap/client.js';
import {
  qianyuDirection,
  qianyuGeo,
  qianyuSchemaNavi,
  qianyuSchemaTakeTaxi,
  qianyuTextSearch,
} from '../amap/qianyuClient.js';
import {
  createActivityRecord,
  createTripRecord,
  joinActivityRecord,
  listActivities,
  recommendPartners,
} from '../citymateDb.js';
import { isAmapLiveEnabled, isQianyuEnabled } from '../config.js';
import { DEMO_POIS, type DemoPoiSeed } from '../data/demoCities.js';
import { CITY_PRESETS, DOMAINS } from '../data/domains.js';
import type { ActivityCategory, TripStopRecord, UnifiedPoi } from '../types.js';
import { haversineMeters } from '../utils/geo.js';

export interface ToolExecResult<T = unknown> {
  ok: boolean;
  data: T;
  summary: string;
}

function getCityPreset(city: string) {
  return CITY_PRESETS.find((c) => c.name === city || city.includes(c.name)) ?? CITY_PRESETS[0];
}

function demoSeedToUnifiedPoi(seed: DemoPoiSeed, refCenter: { lng: number; lat: number }): UnifiedPoi {
  const domainMeta = DOMAINS[seed.domain];
  const dist = Math.round(haversineMeters(refCenter.lat, refCenter.lng, seed.lat, seed.lng));
  return {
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
    domainLabel: domainMeta.name,
    rating: seed.rating,
    cost: seed.cost,
    opentime: seed.opentime,
    tel: seed.tel,
    tags: seed.tags,
    photos: [],
    distanceMeters: dist,
    estimatedMinutes: Math.max(3, Math.round(dist / 75)),
    discoveryScore: Math.round(seed.rating * 18),
    discoveryReason: seed.highlightNote,
    noveltyLevel: 'hidden_gem',
    isExplored: false,
    isChain: seed.isChain,
    commercialBadge: seed.commercialBadge,
    source: 'demo',
  };
}

export async function toolSearchPlaces(args: {
  keywords: string;
  city: string;
  limit?: number;
}): Promise<ToolExecResult<UnifiedPoi[]>> {
  const city = args.city || '杭州';
  const preset = getCityPreset(city);
  const limit = args.limit ?? 6;

  if (isAmapLiveEnabled()) {
    try {
      const pois = await searchAmapText({
        keywords: args.keywords,
        region: preset.name,
        refCenter: preset.center,
        pageSize: limit,
      });
      if (pois.length > 0) {
        return {
          ok: true,
          data: pois.slice(0, limit),
          summary: `实景地点搜索「${args.keywords}」(${preset.name}) 返回 ${pois.length} 个真实地点`,
        };
      }
    } catch {
      // Fallback to Qianyu text_search below
    }
  }
  if (isQianyuEnabled()) {
    try {
      const qRes = await qianyuTextSearch({
        keywords: args.keywords,
        city: preset.name,
        offset: limit,
        extensions: 'all',
      });
      const rawData = (qRes.data || {}) as Record<string, unknown>;
      const listRaw = Array.isArray(rawData.pois)
        ? rawData.pois
        : Array.isArray((rawData.data as Record<string, unknown> | undefined)?.pois)
          ? ((rawData.data as Record<string, unknown>).pois as unknown[])
          : [];
      const mapped: UnifiedPoi[] = [];
      for (const item of listRaw) {
        if (!item || typeof item !== 'object') continue;
        const p = item as Record<string, unknown>;
        const coordObj = (p.coordinate || {}) as { longitude?: number; latitude?: number };
        const locStr = typeof p.location === 'string' ? p.location : '';
        const [lngS, latS] = locStr.split(',');
        const lng = typeof coordObj.longitude === 'number' ? coordObj.longitude : Number(lngS);
        const lat = typeof coordObj.latitude === 'number' ? coordObj.latitude : Number(latS);
        if (!Number.isFinite(lng) || !Number.isFinite(lat)) continue;
        const dist = Math.round(haversineMeters(preset.center.lat, preset.center.lng, lat, lng));
        mapped.push({
          id: String(p.id || p.poiId || `${lng}-${lat}`),
          name: String(p.name || '未命名地点'),
          lng,
          lat,
          address: String(p.address || p.adname || ''),
          city: String(p.cityname || preset.name).replace(/市$/, ''),
          adname: String(p.adname || ''),
          businessArea: String(p.businessArea || p.adname || ''),
          type: String(p.type || ''),
          typecode: String(p.typecode || ''),
          domain: 'coffee_third_space',
          domainLabel: '精选空间',
          rating: Number(p.rating || 4.3),
          cost: p.cost ? Number(p.cost) : null,
          opentime: String(p.opentime || '营业时间待确认'),
          tel: String(p.tel || ''),
          tags: [],
          photos: [],
          distanceMeters: dist,
          estimatedMinutes: Math.max(3, Math.round(dist / 75)),
          discoveryScore: 76,
          discoveryReason: '空间引擎实时检索',
          noveltyLevel: 'hidden_gem',
          isExplored: false,
          isChain: false,
          source: 'amap',
        });
      }
      if (mapped.length > 0) {
        return {
          ok: true,
          data: mapped.slice(0, limit),
          summary: `空间引擎检索「${args.keywords}」(${preset.name}) 返回 ${mapped.length} 个真实地点`,
        };
      }
    } catch {
      // Fallback to local demo POIs below
    }
  }

  const demo = DEMO_POIS.filter((p) => p.city === preset.name).map((p) => demoSeedToUnifiedPoi(p, preset.center));
  const q = args.keywords.toLowerCase();
  const matched = demo.filter(
    (p) =>
      p.name.toLowerCase().includes(q) ||
      p.domainLabel.toLowerCase().includes(q) ||
      p.tags.some((t) => t.toLowerCase().includes(q))
  );
  const list = (matched.length > 0 ? matched : demo).slice(0, limit);
  return {
    ok: true,
    data: list,
    summary: `本地空间库检索「${args.keywords}」(${preset.name}) 返回 ${list.length} 个地点`,
  };
}

export async function toolNearbyPlaces(args: {
  lng: number;
  lat: number;
  keywords?: string;
  radius?: number;
  city?: string;
}): Promise<ToolExecResult<UnifiedPoi[]>> {
  const radius = args.radius ?? 2000;
  if (isAmapLiveEnabled()) {
    try {
      const pois = await searchAmapAround({
        location: { lng: args.lng, lat: args.lat },
        keywords: args.keywords || '',
        radius,
        pageSize: 6,
      });
      return {
        ok: true,
        data: pois,
        summary: `周边检索(${radius}m)返回 ${pois.length} 个地点`,
      };
    } catch {
      // fallback
    }
  }
  const preset = getCityPreset(args.city || '杭州');
  const demo = DEMO_POIS.filter((p) => p.city === preset.name).map((p) =>
    demoSeedToUnifiedPoi(p, { lng: args.lng, lat: args.lat })
  );
  return {
    ok: true,
    data: demo.slice(0, 5),
    summary: `周边检索返回 ${Math.min(5, demo.length)} 个地点`,
  };
}

export async function toolGeocode(args: { address: string; city?: string }) {
  if (isAmapLiveEnabled()) {
    try {
      const res = await getAmapGeocode(args.address, args.city);
      if (res) {
        return {
          ok: true,
          data: res,
          summary: `地理编码「${args.address}」→ (${res.lng.toFixed(4)}, ${res.lat.toFixed(4)})`,
        };
      }
    } catch {
      // fallback to Qianyu
    }
  }
  if (isQianyuEnabled()) {
    try {
      const qRes = await qianyuGeo(args.address, args.city);
      const list = (qRes.data?.geocodes || []) as Array<Record<string, unknown>>;
      const first = list[0];
      const coord = (first?.coordinate || {}) as { longitude?: number; latitude?: number };
      if (typeof coord.longitude === 'number' && typeof coord.latitude === 'number') {
        return {
          ok: true,
          data: {
            formattedAddress: String(first?.formattedAddress || args.address),
            city: String(first?.city || args.city || ''),
            district: String(first?.district || ''),
            adcode: String(first?.adcode || ''),
            lng: coord.longitude,
            lat: coord.latitude,
          },
          summary: `空间引擎编码「${args.address}」→ (${coord.longitude.toFixed(4)}, ${coord.latitude.toFixed(4)})`,
        };
      }
    } catch {
      // fallback to preset center
    }
  }
  const preset = getCityPreset(args.city || '杭州');
  return {
    ok: false,
    data: { formattedAddress: args.address, city: preset.name, lng: preset.center.lng, lat: preset.center.lat },
    summary: `未能精确编码「${args.address}」，使用${preset.name}城市中心坐标`,
  };
}

/** Generate free native App navigation & ride-hailing deep-links via Qianyu */
export async function toolGetAppDeepLinks(args: {
  lng: number;
  lat: number;
  name: string;
  originLng?: number;
  originLat?: number;
  originName?: string;
}) {
  if (!isQianyuEnabled()) return { ok: false, data: { naviUrl: '', taxiUrl: '' }, summary: '空间唤起未配置' };
  const [naviRes, taxiRes] = await Promise.all([
    qianyuSchemaNavi(args.lng, args.lat).catch(() => null),
    qianyuSchemaTakeTaxi({
      dlon: args.lng,
      dlat: args.lat,
      dname: args.name,
      slon: args.originLng,
      slat: args.originLat,
      sname: args.originName,
    }).catch(() => null),
  ]);
  const naviUrl = naviRes?.data?.schemaUrl || '';
  const taxiUrl = taxiRes?.data?.schemaUrl || '';
  return {
    ok: Boolean(naviUrl || taxiUrl),
    data: { naviUrl, taxiUrl },
    summary: `已生成「${args.name}」一键导航与打车唤起链接`,
  };
}

export async function toolPlanRoute(args: {
  origin: { lng: number; lat: number };
  destination: { lng: number; lat: number };
  mode: 'walking' | 'bicycling' | 'driving' | 'transit';
  city?: string;
}) {
  if (isAmapLiveEnabled()) {
    try {
      if (args.mode === 'transit') {
        const res = await getAmapTransitDirection(args.origin, args.destination, args.city || '杭州');
        if (res) {
          return {
            ok: true,
            data: res,
            summary: `公交路线：${(res.distance / 1000).toFixed(1)}km，约 ${Math.round(res.duration / 60)} 分钟`,
          };
        }
      } else {
        const res = await getAmapDirection(args.origin, args.destination, args.mode);
        if (res) {
          return {
            ok: true,
            data: res,
            summary: `${args.mode === 'walking' ? '步行' : args.mode === 'bicycling' ? '骑行' : '驾车'}路线：${(res.distance / 1000).toFixed(1)}km，约 ${Math.round(res.duration / 60)} 分钟`,
          };
        }
      }
    } catch {
      // fallback to Qianyu below
    }
  }
  if (isQianyuEnabled()) {
    try {
      const qRes = await qianyuDirection({
        mode: args.mode,
        origin: `${args.origin.lng.toFixed(6)},${args.origin.lat.toFixed(6)}`,
        destination: `${args.destination.lng.toFixed(6)},${args.destination.lat.toFixed(6)}`,
        city: args.city,
        cityd: args.city,
      });
      const d = (qRes.data || {}) as Record<string, unknown>;
      const dist = Number(d.distance || 0);
      const duration = Number(d.duration || 0);
      if (dist > 0 || duration > 0) {
        return {
          ok: true,
          data: {
            distance: dist,
            duration,
            polyline: [
              [args.origin.lng, args.origin.lat],
              [args.destination.lng, args.destination.lat],
            ],
            instructions: Array.isArray(d.instructions)
              ? (d.instructions as string[])
              : [`${args.mode} 路线约 ${(dist / 1000).toFixed(1)} km，预计 ${Math.max(1, Math.round(duration / 60))} 分钟`],
          },
          summary: `空间引擎路线(${args.mode})：${(dist / 1000).toFixed(1)}km，约 ${Math.round(duration / 60)} 分钟`,
        };
      }
    } catch {
      // fallback to straight-line estimate
    }
  }

  const dist = Math.round(haversineMeters(args.origin.lat, args.origin.lng, args.destination.lat, args.destination.lng));
  const speedMps = args.mode === 'walking' ? 1.25 : args.mode === 'bicycling' ? 4.2 : 8.5;
  const duration = Math.max(120, Math.round(dist / speedMps));
  return {
    ok: true,
    data: {
      distance: dist,
      duration,
      polyline: [
        [args.origin.lng, args.origin.lat],
        [args.destination.lng, args.destination.lat],
      ],
      instructions: [`沿推荐路线前往目的地（直线距离约 ${(dist / 1000).toFixed(1)} km）`],
    },
    summary: `估算路线：约 ${(dist / 1000).toFixed(1)}km，预计 ${Math.round(duration / 60)} 分钟`,
  };
}

export async function toolGetWeather(args: { city: string }) {
  const preset = getCityPreset(args.city);
  if (isAmapLiveEnabled()) {
    try {
      const w = await getAmapWeather(preset.adcode);
      if (w) {
        return {
          ok: true,
          data: w,
          summary: `${w.city}天气：${w.weather} ${w.temperature}°C`,
        };
      }
    } catch {
      // fallback
    }
  }
  return {
    ok: false,
    data: null,
    summary: `${preset.name}实时天气暂不可用`,
  };
}

export function toolSearchActivities(args: { city?: string; category?: string; keyword?: string; viewerUserId?: number }) {
  const items = listActivities({
    city: args.city,
    category: args.category,
    keyword: args.keyword,
    viewerUserId: args.viewerUserId,
  }).filter((a) => a.status === 'recruiting' || a.status === 'ongoing');
  return {
    ok: true,
    data: items,
    summary: `平台活动库匹配(${args.city || '全城'})找到 ${items.length} 个招募中活动`,
  };
}

export function toolRecommendPartners(args: { viewerUserId: number; city?: string; interest?: string }) {
  const partners = recommendPartners(args.viewerUserId, {
    city: args.city,
    interest: args.interest,
  }).slice(0, 4);
  return {
    ok: true,
    data: partners,
    summary: `搭子匹配引擎推荐 ${partners.length} 位高同频伙伴`,
  };
}

export function toolEstimateBudget(args: {
  stops: Array<{ name: string; estimatedCost: number; category: string }>;
  days: number;
  transportMode: 'walking' | 'bicycling' | 'driving' | 'transit';
  targetBudget?: number | null;
}) {
  const stopsTotal = args.stops.reduce((acc, s) => acc + (s.estimatedCost || 0), 0);
  const transportPerDay =
    args.transportMode === 'walking'
      ? 0
      : args.transportMode === 'bicycling'
        ? 6
        : args.transportMode === 'transit'
          ? 18
          : 60;
  const transportTotal = transportPerDay * Math.max(1, args.days);
  const mealsExtra = Math.max(0, args.days * 80 - stopsTotal * 0.3);
  const total = Math.round(stopsTotal + transportTotal + mealsExtra);
  const basis = `地点消费估算 ¥${Math.round(stopsTotal)} + ${args.days}天市内交通(${args.transportMode}) ¥${transportTotal} + 基础餐饮补差 ¥${Math.round(mealsExtra)} = 合计约 ¥${total}`;
  return {
    ok: true,
    data: { total, basis, withinBudget: args.targetBudget ? total <= args.targetBudget : true },
    summary: basis,
  };
}

export function toolCreateTrip(args: {
  userId: number;
  title: string;
  city: string;
  startDate: string;
  endDate: string;
  budget: number;
  preferences: string[];
  transportMode: 'walking' | 'bicycling' | 'driving' | 'transit';
  aiSummary: string;
  budgetBasis: string;
  stops: Omit<TripStopRecord, 'id' | 'tripId'>[];
}) {
  const trip = createTripRecord(args.userId, {
    ...args,
    source: 'ai',
  });
  return {
    ok: true,
    data: trip,
    summary: `已保存旅行计划「${trip.title}」（${trip.stops.length} 个站点）`,
  };
}

export function toolJoinActivity(args: { activityId: number; userId: number }) {
  const res = joinActivityRecord(args.activityId, args.userId);
  return {
    ok: res.ok,
    data: res,
    summary: res.message,
  };
}

export function toolCreateActivity(args: {
  creatorId: number;
  title: string;
  category: ActivityCategory;
  description: string;
  placeName: string;
  city: string;
  lng: number;
  lat: number;
  startTime: string;
  capacity?: number;
  budgetPerPerson?: number;
}) {
  const act = createActivityRecord(args.creatorId, args);
  return {
    ok: true,
    data: act,
    summary: `已发布活动「${act.title}」(${act.city})`,
  };
}
