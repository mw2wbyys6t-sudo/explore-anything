import { isAmapLiveEnabled } from '../config.js';
import { searchAmapAround, searchAmapPolygon } from '../amap/client.js';
import { DEMO_POIS } from '../data/demoCities.js';
import { DOMAIN_LIST, DOMAINS } from '../data/domains.js';
import { listFootprints } from '../db.js';
import { haversineMeters, isPointInPolygon } from '../utils/geo.js';
import type { DomainId, RadarDomainMetric, UnifiedPoi } from '../types.js';

export async function scanDomainRadar(options: {
  city: string;
  center: { lng: number; lat: number };
  radius: number;
  polygon?: Array<[number, number]>;
  userId?: number;
}): Promise<{ metrics: RadarDomainMetric[]; domainPois: UnifiedPoi[]; source: 'amap' | 'demo' }> {
  const footprints = listFootprints(options.userId ?? 0);
  const exploredByDomain = new Map<DomainId, number>();
  for (const fp of footprints) {
    exploredByDomain.set(fp.domain, (exploredByDomain.get(fp.domain) ?? 0) + 1);
  }

  if (isAmapLiveEnabled()) {
    try {
      const domainPois: UnifiedPoi[] = [];
      const domainResults = await Promise.all(
        DOMAIN_LIST.map(async (domain) => {
          const types = domain.typecodes.slice(0, 3).join('|');
          const keywordOverride =
            domain.id === 'craft_heritage'
              ? '手作|陶艺'
              : domain.id === 'book_thought'
                ? '书店|图书馆'
                : undefined;
          const pois =
            options.polygon && options.polygon.length >= 3
              ? await searchAmapPolygon({
                  polygon: options.polygon,
                  keywords: keywordOverride,
                  types: keywordOverride ? undefined : types,
                  pageSize: 10,
                  refCenter: options.center,
                })
              : await searchAmapAround({
                  location: options.center,
                  keywords: keywordOverride,
                  types: keywordOverride ? undefined : types,
                  radius: options.radius,
                  sortrule: 'weight',
                  pageSize: 10,
                });
          const typedPois = pois.map((p) => ({ ...p, domain: domain.id, domainLabel: domain.name }));
          domainPois.push(...typedPois.slice(0, 3));
          return buildDomainMetric(domain.id, typedPois, exploredByDomain.get(domain.id) ?? 0);
        })
      );
      domainResults.sort((a, b) => b.blindSpotScore - a.blindSpotScore);
      return { metrics: domainResults, domainPois, source: 'amap' };
    } catch {
      // Fallback to demo if Amap quota/network fails
    }
  }

  const citySeeds = DEMO_POIS.filter((p) => p.city === options.city);
  const pool = citySeeds.length > 0 ? citySeeds : DEMO_POIS;
  const inArea = pool.filter((seed) => {
    if (options.polygon && options.polygon.length >= 3) {
      return isPointInPolygon(seed.lng, seed.lat, options.polygon);
    }
    return haversineMeters(options.center.lng, options.center.lat, seed.lng, seed.lat) <= Math.max(options.radius, 8000);
  });

  const metrics = DOMAIN_LIST.map((domain) => {
    const matching = inArea
      .filter((s) => s.domain === domain.id)
      .map<UnifiedPoi>((s) => {
        const dist = haversineMeters(options.center.lng, options.center.lat, s.lng, s.lat);
        return {
          id: s.id,
          name: s.name,
          lng: s.lng,
          lat: s.lat,
          address: s.address,
          city: s.city,
          adname: s.adname,
          businessArea: s.businessArea,
          type: s.type,
          typecode: s.typecode,
          domain: s.domain,
          domainLabel: DOMAINS[s.domain].name,
          rating: s.rating,
          cost: s.cost,
          opentime: s.opentime,
          tel: s.tel,
          tags: s.tags,
          photos: [],
          distanceMeters: dist,
          estimatedMinutes: Math.max(1, Math.round(dist / 75)),
          discoveryScore: Math.round(70 + (s.rating - 4.0) * 15),
          discoveryReason: s.highlightNote,
          noveltyLevel: (exploredByDomain.get(domain.id) ?? 0) === 0 ? 'blindspot' : 'hidden_gem',
          isExplored: false,
          isChain: s.isChain,
          commercialBadge: s.commercialBadge,
          source: 'demo',
        };
      });
    return buildDomainMetric(domain.id, matching, exploredByDomain.get(domain.id) ?? 0);
  });

  metrics.sort((a, b) => b.blindSpotScore - a.blindSpotScore);
  return { metrics, domainPois: [], source: 'demo' };
}

function buildDomainMetric(
  domainId: DomainId,
  pois: UnifiedPoi[],
  exploredCount: number
): RadarDomainMetric {
  const meta = DOMAINS[domainId];
  const poiCount = pois.length;
  const avgRating =
    poiCount > 0 ? Number((pois.reduce((sum, p) => sum + p.rating, 0) / poiCount).toFixed(2)) : 0;
  const priced = pois.filter((p): p is UnifiedPoi & { cost: number } => p.cost !== null);
  const avgCost =
    priced.length > 0 ? Math.round(priced.reduce((sum, p) => sum + p.cost, 0) / priced.length) : null;

  // Higher blindSpotScore means abundant quality POIs exist AND user has explored 0 or very few of them
  const supplyFactor = Math.min(45, poiCount * 12);
  const qualityFactor = avgRating > 0 ? Math.round((avgRating - 3.5) * 20) : 0;
  const noveltyPenalty = Math.min(45, exploredCount * 22);
  const blindSpotScore = Math.max(10, Math.min(98, supplyFactor + qualityFactor + 30 - noveltyPenalty));

  const status: RadarDomainMetric['status'] =
    exploredCount === 0 ? 'unexplored' : exploredCount <= 1 ? 'emerging' : 'familiar';

  const topPick =
    pois.length > 0
      ? [...pois].sort((a, b) => Number(a.isChain) - Number(b.isChain) || b.rating - a.rating)[0]
      : null;

  return {
    domain: domainId,
    name: meta.name,
    shortName: meta.shortName,
    color: meta.color,
    description: meta.description,
    poiCount,
    avgRating,
    avgCost,
    exploredCount,
    blindSpotScore,
    status,
    topPick,
  };
}
