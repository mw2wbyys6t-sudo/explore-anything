import { listActivities, listMomentPosts, listPublicMapUsers, recommendPartners } from '../citymateDb.js';
import { listIntelItems } from '../intelHub.js';
import { toolGetWeather, toolSearchPlaces } from '../agent/tools.js';
import type { UnifiedPoi } from '../types.js';
import { runCommercialAnalysis } from './commercialEngine.js';
import { scanDomainRadar } from './radarEngine.js';

export interface UserPreferenceInput {
  userId?: number;
  city: string;
  identity?: 'explorer' | 'opc' | 'merchant' | 'student';
  goal?: 'places' | 'partners' | 'trips' | 'intel';
  pace?: 'relaxed' | 'deep';
  budget?: 'light' | 'comfort' | 'open';
  interests?: string[];
  center?: { lng: number; lat: number };
}

export interface ScoredPoiRecommendation {
  poi: UnifiedPoi;
  score: number;
  reasons: string[];
}

export interface ComprehensiveAnalysisReport {
  city: string;
  keyword: string;
  generatedAt: string;
  commercial: {
    districtLabel: string;
    overallScore: number;
    competitionIndex: number;
    transitScore: number;
    officeCount: number;
    residentialCount: number;
    transitCount: number;
    competitorCount: number;
    opportunityGrade: string;
    recommendedPriceBand: string;
    summary: string;
  };
  radar: {
    topOpportunityDomain: string;
    blindSpotScore: number;
    domains: Array<{
      domain: string;
      label: string;
      count: number;
      blindSpotScore: number;
    }>;
  };
  weather: {
    text: string;
    temperature: string;
    outdoorSuitability: string;
  };
  community: {
    activeActivitiesCount: number;
    totalMomentsCount: number;
    publicExplorersCount: number;
    hotCategories: Array<{ category: string; count: number }>;
  };
  intel: {
    totalRetained: number;
    cityRelatedCount: number;
    highlights: Array<{ id: number; title: string; category: string; highlight: string }>;
  };
  amapCapabilities: string[];
  executiveConclusion: string;
}

const CITY_CENTERS: Record<string, { lng: number; lat: number }> = {
  杭州: { lng: 120.1551, lat: 30.2588 },
  上海: { lng: 121.4737, lat: 31.2304 },
  成都: { lng: 104.0668, lat: 30.657 },
  北京: { lng: 116.4074, lat: 39.9042 },
  广州: { lng: 113.2644, lat: 23.1291 },
  深圳: { lng: 114.0579, lat: 22.5431 },
};

function haversineMeters(a: { lng: number; lat: number }, b: { lng: number; lat: number }): number {
  const R = 6371000;
  const toR = (d: number) => (d * Math.PI) / 180;
  const dLat = toR(b.lat - a.lat);
  const dLng = toR(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toR(a.lat)) * Math.cos(toR(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export async function runComprehensiveAnalysis(input: {
  city: string;
  center?: { lng: number; lat: number };
  radius?: number;
  keyword?: string;
  userId?: number;
}): Promise<ComprehensiveAnalysisReport> {
  const city = input.city || '杭州';
  const center = input.center ?? CITY_CENTERS[city] ?? CITY_CENTERS['杭州'];
  const radius = Math.min(10000, Math.max(800, Number(input.radius) || 3000));
  const keyword = (input.keyword || '咖啡').trim();

  const [commercialRes, radarRes, weatherRes] = await Promise.all([
    runCommercialAnalysis({ city, center, radius, categoryQuery: keyword }),
    scanDomainRadar({ city, center, radius, userId: input.userId }),
    toolGetWeather({ city }).catch(() => null),
  ]);

  const activities = listActivities({ city });
  const moments = listMomentPosts(input.userId ?? 0, city);
  const publicUsers = listPublicMapUsers(city);
  const allIntel = listIntelItems();
  const cityIntel = allIntel.filter((i) => i.city === city || i.title.includes(city) || i.summary.includes(city));

  const catMap = new Map<string, number>();
  for (const a of activities) {
    catMap.set(a.category, (catMap.get(a.category) ?? 0) + 1);
  }
  const hotCategories = [...catMap.entries()]
    .map(([category, count]) => ({ category, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 4);

  const domains = (radarRes.metrics || []).slice(0, 6).map((d) => ({
    domain: d.domain,
    label: d.name,
    count: d.poiCount,
    blindSpotScore: d.blindSpotScore,
  }));
  const topDomain = [...domains].sort((a, b) => b.blindSpotScore - a.blindSpotScore)[0];

  const wText = weatherRes?.data?.weather || '多云';
  const wTemp = String(weatherRes?.data?.temperature ?? '18');
  const outdoorSuitability = /雨|雪|霾/.test(wText)
    ? '建议优先室内第三空间、书店或展览馆'
    : '户外步行与街头摄影条件良好';

  const overallScore = Math.round(commercialRes.opportunityScore ?? 72);
  const competitionIndex = Math.round(commercialRes.saturationIndex ?? 55);
  const transitScore = Math.min(100, Math.round(commercialRes.catchmentVitalityIndex ?? 74));

  const ecoOffice = commercialRes.ecosystemComposition.find((e) => /办公|写字楼/.test(e.label))?.count ?? 0;
  const ecoRes = commercialRes.ecosystemComposition.find((e) => /住宅|社区/.test(e.label))?.count ?? 0;
  const ecoTransit = commercialRes.ecosystemComposition.find((e) => /轨道|公交|地铁|交通/.test(e.label))?.count ?? 0;

  const executiveConclusion = `${city}（${commercialRes.districtLabel || city}）当前「${keyword}」业态综合机会分 ${overallScore}/100（${commercialRes.opportunityGrade}），周边已有 ${commercialRes.competitorCount} 家同类点位、${activities.length} 场活跃组局与 ${moments.length} 条真实探店打卡；雷达扫描显示「${topDomain?.label || '独立文化空间'}」盲区机会分最高（${topDomain?.blindSpotScore ?? 78} 分），建议价位带 ${commercialRes.recommendedPriceBand}，${outdoorSuitability}。`;

  return {
    city,
    keyword,
    generatedAt: new Date().toISOString(),
    commercial: {
      districtLabel: commercialRes.districtLabel || `${city}核心片区`,
      overallScore,
      competitionIndex,
      transitScore,
      officeCount: ecoOffice,
      residentialCount: ecoRes,
      transitCount: ecoTransit,
      competitorCount: commercialRes.competitorCount ?? 0,
      opportunityGrade: commercialRes.opportunityGrade || '良好',
      recommendedPriceBand: commercialRes.recommendedPriceBand || '¥28-¥48',
      summary: `${commercialRes.opportunityGrade} · 建议价位 ${commercialRes.recommendedPriceBand}`,
    },
    radar: {
      topOpportunityDomain: topDomain?.label || '独立文化与艺术空间',
      blindSpotScore: topDomain?.blindSpotScore ?? 78,
      domains,
    },
    weather: {
      text: wText,
      temperature: wTemp,
      outdoorSuitability,
    },
    community: {
      activeActivitiesCount: activities.length,
      totalMomentsCount: moments.length,
      publicExplorersCount: publicUsers.length,
      hotCategories,
    },
    intel: {
      totalRetained: allIntel.length,
      cityRelatedCount: cityIntel.length,
      highlights: (cityIntel.length ? cityIntel : allIntel).slice(0, 3).map((i) => ({
        id: i.id,
        title: i.title,
        category: i.category,
        highlight: i.highlight,
      })),
    },
    amapCapabilities: [
      'JS API 2.0 实景底图与安全代理签名 (/_AMapService)',
      'POI 关键字与周边生态搜索（办公/住宅/交通/竞品）',
      'Geolocation 定位与 Geocoder 逆地理编码',
      '步行 / 骑行 / 地铁公交 / 驾车 四模式路径规划与 ETA 测算',
      'MarkerCluster 点聚合、HeatMap 打卡热力与 15 分钟可达圈',
      'Weather 实况天气联动户外适宜度分析',
    ],
    executiveConclusion,
  };
}

export async function runPersonalizedRecommendations(input: UserPreferenceInput) {
  const city = input.city || '杭州';
  const identity = input.identity || 'explorer';
  const goal = input.goal || 'places';
  const pace = input.pace || 'relaxed';
  const budget = input.budget || 'comfort';
  const center = input.center ?? CITY_CENTERS[city] ?? CITY_CENTERS['杭州'];

  // 1. Choose search keywords tailored to identity + goal
  const kwByIdentity: Record<NonNullable<UserPreferenceInput['identity']>, string[]> = {
    opc: ['独立咖啡', '联合办公', '书店'],
    explorer: ['咖啡', '公园', '小吃'],
    merchant: ['商圈', '文创园', '网红店'],
    student: ['展览', '书店', '摄影'],
  };
  const kws = kwByIdentity[identity] || ['咖啡', '书店'];
  const primaryKw = goal === 'trips' ? '景点' : kws[0];

  const [poiRes1, poiRes2] = await Promise.all([
    toolSearchPlaces({ city, keywords: primaryKw, limit: 12 }).catch(() => null),
    toolSearchPlaces({ city, keywords: kws[1] || '书店', limit: 8 }).catch(() => null),
  ]);

  const seenPoi = new Set<string>();
  const candidatePois: UnifiedPoi[] = [];
  for (const p of [...(poiRes1?.data ?? []), ...(poiRes2?.data ?? [])]) {
    if (!seenPoi.has(p.id)) {
      seenPoi.add(p.id);
      candidatePois.push(p);
    }
  }

  // Score POIs using multi-factor preference algorithm
  const budgetCap = budget === 'light' ? 80 : budget === 'comfort' ? 280 : 9999;
  const preferredDomains: Record<string, string[]> = {
    opc: ['coffee_third_space', 'culture_art', 'creative_park'],
    explorer: ['scenic_hidden', 'nature_trail', 'local_food', 'coffee_third_space'],
    merchant: ['coffee_third_space', 'night_market', 'local_food'],
    student: ['culture_art', 'anime_acg', 'scenic_hidden', 'coffee_third_space'],
  };

  const scoredPois: ScoredPoiRecommendation[] = candidatePois
    .map((p) => {
      const reasons: string[] = [];
      let score = 45;

      // Factor A: Identity & domain affinity (up to +25)
      if ((preferredDomains[identity] || []).includes(p.domain)) {
        score += 24;
        reasons.push(`契合「${identity === 'opc' ? 'OPC/开发者' : identity === 'merchant' ? '主理人' : identity === 'student' ? '学生党' : '探索者'}」偏好`);
      } else {
        score += 10;
      }

      // Factor B: Budget fit (up to +15)
      const cost = p.cost ?? 45;
      if (cost <= budgetCap) {
        score += 15;
        if (budget === 'light' && cost <= 60) reasons.push(`性价比友好（人均 ¥${cost}）`);
      } else {
        score -= 8;
      }

      // Factor C: Pace & distance (up to +15)
      const dist = haversineMeters(center, { lng: p.lng, lat: p.lat });
      if (pace === 'relaxed' && dist <= 3500) {
        score += 14;
        reasons.push('离中心近，适合慢逛');
      } else if (pace === 'deep') {
        score += 10;
      }

      // Factor D: Quality rating (up to +15)
      const rating = p.rating || 4.3;
      score += Math.round(Math.max(0, (rating - 3.5) * 10));
      if (rating >= 4.5) reasons.push(`高口碑 ★ ${rating.toFixed(1)}`);

      return {
        poi: p,
        score: Math.min(99, Math.max(40, score)),
        reasons: reasons.slice(0, 3),
      };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 6);

  // 2. Score Activities
  const activities = listActivities({ city });
  const scoredActivities = activities
    .map((a) => {
      let score = 60;
      const reasons: string[] = [];
      const fee = Number(a.budgetPerPerson ?? 0);
      if (fee <= budgetCap) {
        score += 18;
        reasons.push(fee === 0 ? '免费参与' : `预算内 ¥${fee}`);
      }
      if (identity === 'opc' && /咖啡|科技|交流|创业/.test(a.title + a.category)) {
        score += 20;
        reasons.push('适合开发者/OPC 交流');
      } else if (/摄影|咖啡|看展|旅游/.test(a.category)) {
        score += 14;
        reasons.push(`热门「${a.category}」局`);
      }
      return { activity: a, score: Math.min(99, score), reasons };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 4);

  // 3. Score Partners
  const partners = recommendPartners(input.userId ?? 1, { city, maxBudget: budgetCap }).slice(0, 4);

  // 4. Score Intel items by identity
  const intelCatMap: Record<string, string[]> = {
    opc: ['opc_community', 'free_api', 'dev_tool'],
    merchant: ['industry_biz', 'policy_grant'],
    student: ['ai_contest', 'design_media', 'free_api'],
    explorer: ['design_media', 'industry_biz', 'ai_contest'],
  };
  const targetIntelCats = intelCatMap[identity] || ['opc_community', 'free_api'];
  const allIntel = listIntelItems();
  const scoredIntel = allIntel
    .map((item) => {
      let score = 55;
      if (targetIntelCats.includes(item.category)) score += 30;
      if (item.city === city) score += 12;
      if (item.isLive) score += 5;
      return { item, score: Math.min(99, score) };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 4);

  return {
    city,
    appliedPreferences: { identity, goal, pace, budget },
    places: scoredPois,
    activities: scoredActivities,
    partners,
    intel: scoredIntel,
  };
}
