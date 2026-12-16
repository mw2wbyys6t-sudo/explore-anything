import { getConfig, isLlmEnabled } from '../config.js';
import { CITY_PRESETS, DOMAINS, DOMAIN_LIST, resolveCityPreset } from '../data/domains.js';
import { DEMO_POIS, type DemoPoiSeed } from '../data/demoCities.js';
import { listFootprints } from '../db.js';
import { estimateMinutes, haversineMeters, isPointInPolygon } from '../utils/geo.js';
import type { DomainId, IntentAnalysis, UnifiedPoi } from '../types.js';

interface RuleMatch {
  pattern: RegExp;
  domains: DomainId[];
  attributes: string[];
  keywords: string[];
  label: string;
}

const INTENT_RULES: RuleMatch[] = [
  {
    pattern: /开店|选址|商业|竞争|竞品|饱和|客单价|加盟|创业|铺面|地段|适合开|开一家|开个.*店|生意|机会分析/,
    domains: ['coffee_third_space', 'night_flavor', 'craft_heritage'],
    attributes: ['high_foot_traffic'],
    keywords: ['咖啡', '餐饮', '商业'],
    label: '商业选址与机会洞察',
  },
  {
    pattern: /安静|独处|放空|看书|阅读|写代码|办公|自习|插座|笔记本|学习/,
    domains: ['coffee_third_space', 'book_thought'],
    attributes: ['quiet', 'workspace', 'independent'],
    keywords: ['独立咖啡', '书店', '茶室'],
    label: '静音阅读与专注第三空间',
  },
  {
    pattern: /咖啡|手冲|拿铁|茶室|茶馆|喝茶/,
    domains: ['coffee_third_space'],
    attributes: ['independent'],
    keywords: ['独立咖啡', '手冲', '茶室'],
    label: '咖啡与茶饮探索',
  },
  {
    pattern: /书店|书局|旧书|买书|图书馆|诗/,
    domains: ['book_thought'],
    attributes: ['quiet', 'niche'],
    keywords: ['独立书店', '书房', '图书馆'],
    label: '书店与人文思想空间',
  },
  {
    pattern: /艺术|美术馆|画廊|展览|看展|剧场|live|影像|声景|先锋/i,
    domains: ['art_exhibition'],
    attributes: ['niche', 'independent'],
    keywords: ['美术馆', '画廊', '艺术空间'],
    label: '艺术展演与当代空间',
  },
  {
    pattern: /手作|非遗|陶艺|木工|胶片|暗房|银饰|DIY|体验|工坊|买手/i,
    domains: ['craft_heritage'],
    attributes: ['niche', 'independent'],
    keywords: ['手作工坊', '非遗', '陶艺'],
    label: '手作体验与非遗器物',
  },
  {
    pattern: /自然|散步|绿道|公园|山|湖|露营|徒步|植物|吹风|晒太阳|风景/,
    domains: ['nature_trail'],
    attributes: ['outdoor', 'budget'],
    keywords: ['绿道', '公园', '步道'],
    label: '城市自然与慢行秘境',
  },
  {
    pattern: /夜|宵|酒吧|精酿|微醺|夜市|好吃|本地菜|小吃|烟火气|聚餐|Bistro/i,
    domains: ['night_flavor'],
    attributes: ['nightlife'],
    keywords: ['夜市', '精酿', '地方菜'],
    label: '夜经济与在地风味',
  },
  {
    pattern: /运动|攀岩|骑行|滑板|桨板|跑步|夜跑|健身|户外/,
    domains: ['sport_community'],
    attributes: ['outdoor'],
    keywords: ['攀岩', '骑行', '运动'],
    label: '新兴运动与社群据点',
  },
  {
    pattern: /科技|创客|设计|孵化|黑客|极客|独立游戏|文创园/,
    domains: ['tech_creator'],
    attributes: ['workspace', 'niche'],
    keywords: ['文创园', '创客空间', '科技'],
    label: '科技文创与造物聚落',
  },
  {
    pattern: /冷门|小众|未知|未涉足|没去过|宝藏|惊喜|隐藏|随便逛|盲盒/,
    domains: ['art_exhibition', 'craft_heritage', 'book_thought', 'nature_trail', 'sport_community'],
    attributes: ['niche', 'independent'],
    keywords: ['艺术空间', '手作', '独立书店', '绿道'],
    label: '跨界冷门与未知领域挖掘',
  },
];

export async function analyzeIntent(params: {
  query: string;
  city?: string;
  mode?: 'explorer' | 'commercial';
}): Promise<IntentAnalysis> {
  const rawQuery = (params.query || '').trim();
  const matchedCity =
    CITY_PRESETS.find((c) => rawQuery.includes(c.name))?.name ||
    resolveCityPreset(params.city).name;

  // Optional LLM enhancement if configured
  if (isLlmEnabled() && rawQuery.length > 0) {
    try {
      const llmParsed = await tryParseWithLlm(rawQuery, matchedCity, params.mode);
      if (llmParsed) return llmParsed;
    } catch {
      // Fallback transparently to deterministic spatial intent engine
    }
  }

  const matchedDomains = new Set<DomainId>();
  const matchedAttrs = new Set<string>();
  const matchedKeywords = new Set<string>();
  const explanations: string[] = [];

  for (const rule of INTENT_RULES) {
    if (rule.pattern.test(rawQuery)) {
      rule.domains.forEach((d) => matchedDomains.add(d));
      rule.attributes.forEach((a) => matchedAttrs.add(a));
      rule.keywords.forEach((k) => matchedKeywords.add(k));
      explanations.push(rule.label);
    }
  }

  if (/便宜|平价|免费|穷游|性价比|预算/.test(rawQuery)) {
    matchedAttrs.add('budget');
  }
  if (/小众|冷门|人少|独立|非连锁|避开网红/.test(rawQuery)) {
    matchedAttrs.add('niche');
    matchedAttrs.add('independent');
  }

  let travelMode: 'walking' | 'bicycling' | 'driving' = 'walking';
  let suggestedRadius = 2500;
  if (/开车|自驾|驾车|远一点|郊区/.test(rawQuery)) {
    travelMode = 'driving';
    suggestedRadius = 10000;
  } else if (/骑车|骑行|单车/.test(rawQuery)) {
    travelMode = 'bicycling';
    suggestedRadius = 4500;
  } else if (/步行|走路|散步|附近/.test(rawQuery)) {
    travelMode = 'walking';
    suggestedRadius = 2000;
  }

  const mode: 'explorer' | 'commercial' =
    params.mode ||
    (/开店|选址|商业|竞争|竞品|饱和|客单价|加盟|铺面|地段|适合开.*店|开一家|开个.*店|生意|机会分析/.test(rawQuery)
      ? 'commercial'
      : 'explorer');

  if (matchedDomains.size === 0) {
    // If user typed a specific phrase without matching a preset rule, pass query directly and broaden domains
    if (rawQuery) {
      matchedKeywords.add(rawQuery);
    }
    matchedDomains.add('coffee_third_space');
    matchedDomains.add('book_thought');
    matchedDomains.add('art_exhibition');
    matchedDomains.add('craft_heritage');
  }

  const targetDomains = Array.from(matchedDomains);
  const keywords =
    matchedKeywords.size > 0
      ? Array.from(matchedKeywords)
      : targetDomains.flatMap((d) => DOMAINS[d].keywords.slice(0, 2));

  const explanation =
    explanations.length > 0
      ? `已将需求拆解为「${explanations.join(' + ')}」，优先召回${
          matchedAttrs.has('independent') ? '独立非连锁、' : ''
        }${matchedAttrs.has('quiet') ? '低噪安静、' : ''}${
          matchedAttrs.has('budget') ? '高性价比、' : ''
        }高潜力探索点位。`
      : rawQuery
        ? `围绕「${rawQuery}」在 ${matchedCity} 展开语义空间检索，并结合个人足迹盲区进行发现度加权。`
        : `正在扫描 ${matchedCity} 多元城市领域，优先浮现你尚未涉足的高评分冷门去处。`;

  return {
    rawQuery,
    mode,
    city: matchedCity,
    targetDomains,
    keywords,
    attributes: Array.from(matchedAttrs),
    travelMode,
    suggestedRadius,
    explanation,
    usedLlm: false,
  };
}

async function tryParseWithLlm(
  query: string,
  fallbackCity: string,
  explicitMode?: 'explorer' | 'commercial'
): Promise<IntentAnalysis | null> {
  const { llmApiKey, llmBaseUrl, llmModel } = getConfig();
  if (!llmApiKey) return null;

  const domainDesc = DOMAIN_LIST.map((d) => `${d.id}: ${d.name}`).join('\n');
  const sysPrompt = `你是高德空间智能探索与商业选址助手。把用户的中文模糊需求解析成严格JSON：
{
  "mode": "explorer" | "commercial",
  "city": "城市名(无市字)",
  "targetDomains": ["DomainId数组，从下方选1-3个"],
  "keywords": ["用于高德POI搜索的2-4个中文关键词"],
  "attributes": ["从 quiet, workspace, independent, niche, nightlife, outdoor, budget, high_foot_traffic 选择"],
  "travelMode": "walking" | "bicycling" | "driving",
  "suggestedRadius": 2500,
  "explanation": "一句话说明如何帮你拆解并挖掘空间需求"
}
可用DomainId:
${domainDesc}`;

  const res = await fetch(`${llmBaseUrl.replace(/\/$/, '')}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${llmApiKey}`,
    },
    body: JSON.stringify({
      model: llmModel,
      temperature: 0.2,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: sysPrompt },
        { role: 'user', content: `默认城市:${fallbackCity}；用户需求:${query}` },
      ],
    }),
    signal: AbortSignal.timeout(7000),
  });

  if (!res.ok) return null;
  const payload = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = payload.choices?.[0]?.message?.content;
  if (!content) return null;
  const parsed = JSON.parse(content) as Partial<IntentAnalysis>;
  const validDomains = (parsed.targetDomains || []).filter((d): d is DomainId => d in DOMAINS);
  if (validDomains.length === 0) return null;

  return {
    rawQuery: query,
    mode: explicitMode || (parsed.mode === 'commercial' ? 'commercial' : 'explorer'),
    city: (parsed.city || fallbackCity).replace(/市$/, ''),
    targetDomains: validDomains,
    keywords: Array.isArray(parsed.keywords) && parsed.keywords.length > 0 ? parsed.keywords : [query],
    attributes: Array.isArray(parsed.attributes) ? parsed.attributes : [],
    travelMode:
      parsed.travelMode === 'bicycling' || parsed.travelMode === 'driving' ? parsed.travelMode : 'walking',
    suggestedRadius:
      typeof parsed.suggestedRadius === 'number' && parsed.suggestedRadius >= 500
        ? Math.min(20000, parsed.suggestedRadius)
        : 2500,
    explanation: parsed.explanation || '已通过大模型空间语义理解拆解探索策略。',
    usedLlm: true,
  };
}

export function getDemoPoisForQuery(options: {
  city: string;
  center: { lng: number; lat: number };
  radius: number;
  polygon?: Array<[number, number]>;
  intent: IntentAnalysis;
  domainFilter?: DomainId | 'all';
  userId?: number;
}): UnifiedPoi[] {
  const footprints = listFootprints(options.userId ?? 0);
  const exploredIds = new Set(footprints.map((f) => f.poiId));
  const domainExploreCounts = new Map<DomainId, number>();
  for (const fp of footprints) {
    domainExploreCounts.set(fp.domain, (domainExploreCounts.get(fp.domain) ?? 0) + 1);
  }

  const cityPois = DEMO_POIS.filter((p) => p.city === options.city);
  const pool = cityPois.length > 0 ? cityPois : DEMO_POIS;

  const filtered = pool.filter((seed) => {
    if (options.domainFilter && options.domainFilter !== 'all' && seed.domain !== options.domainFilter) {
      return false;
    }
    if (options.polygon && options.polygon.length >= 3) {
      return isPointInPolygon(seed.lng, seed.lat, options.polygon);
    }
    const dist = haversineMeters(options.center.lng, options.center.lat, seed.lng, seed.lat);
    return dist <= Math.max(options.radius, 6500); // Ensure rich spatial discoveries even when radius is modest
  });

  const targetPool = filtered.length > 0 ? filtered : pool;

  const scored = targetPool.map((seed) =>
    scoreDemoSeed(seed, options.center, options.intent, exploredIds, domainExploreCounts)
  );

  scored.sort((a, b) => b.discoveryScore - a.discoveryScore);
  return scored;
}

function scoreDemoSeed(
  seed: DemoPoiSeed,
  center: { lng: number; lat: number },
  intent: IntentAnalysis,
  exploredIds: Set<string>,
  domainExploreCounts: Map<DomainId, number>
): UnifiedPoi {
  const distanceMeters = haversineMeters(center.lng, center.lat, seed.lng, seed.lat);
  const estimatedMinutes = estimateMinutes(distanceMeters, intent.travelMode);
  const isExplored = exploredIds.has(seed.id);
  const domainVisitedCount = domainExploreCounts.get(seed.domain) ?? 0;

  let score = 55;
  const reasons: string[] = [];

  // Domain match
  if (intent.targetDomains.includes(seed.domain)) {
    score += 14;
    reasons.push(`契合「${DOMAINS[seed.domain].shortName}」探索方向`);
  }

  // Raw query direct match
  const raw = intent.rawQuery.toLowerCase();
  if (raw) {
    const searchable = `${seed.name} ${seed.tags.join(' ')} ${seed.highlightNote} ${seed.businessArea} ${seed.type}`.toLowerCase();
    const hits = intent.keywords.filter((kw) => searchable.includes(kw.toLowerCase()));
    if (hits.length > 0) {
      score += Math.min(14, hits.length * 6);
    }
    if (searchable.includes(raw)) {
      score += 12;
    }
  }

  // Attributes match
  const attrMatches = intent.attributes.filter((a) => seed.attributes.includes(a));
  if (attrMatches.length > 0) {
    score += Math.min(14, attrMatches.length * 5);
  }

  // Independent vs chain
  if (!seed.isChain && intent.mode === 'explorer') {
    score += 8;
  } else if (seed.isChain && intent.attributes.includes('niche')) {
    score -= 18;
  }

  // Unexplored domain bonus (Serendipity)
  let noveltyLevel: UnifiedPoi['noveltyLevel'] = seed.isChain ? 'popular' : 'hidden_gem';
  if (domainVisitedCount === 0 && !isExplored) {
    score += 12;
    noveltyLevel = 'blindspot';
    reasons.push('你尚未涉足的未知领域盲区');
  } else if (!seed.isChain && !isExplored) {
    reasons.push('独立非连锁高潜点位');
  }

  // Rating boost
  score += Math.round((seed.rating - 4.0) * 10);

  // Distance penalty (gentle)
  if (distanceMeters <= 1200) {
    score += 6;
  } else if (distanceMeters > 5000) {
    score -= Math.min(12, Math.round((distanceMeters - 5000) / 800));
  }

  const finalScore = Math.max(35, Math.min(99, score));
  const discoveryReason =
    reasons.length > 0 ? `${reasons.join(' · ')}。${seed.highlightNote}` : seed.highlightNote;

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
    domainLabel: DOMAINS[seed.domain].name,
    rating: seed.rating,
    cost: seed.cost,
    opentime: seed.opentime,
    tel: seed.tel,
    tags: seed.tags,
    photos: [],
    distanceMeters,
    estimatedMinutes,
    discoveryScore: finalScore,
    discoveryReason,
    noveltyLevel,
    isExplored,
    isChain: seed.isChain,
    commercialBadge: seed.commercialBadge,
    source: 'demo',
  };
}

export function rerankLivePois(
  pois: UnifiedPoi[],
  intent: IntentAnalysis,
  userId = 0
): UnifiedPoi[] {
  const footprints = listFootprints(userId);
  const exploredIds = new Set(footprints.map((f) => f.poiId));
  const domainExploreCounts = new Map<DomainId, number>();
  for (const fp of footprints) {
    domainExploreCounts.set(fp.domain, (domainExploreCounts.get(fp.domain) ?? 0) + 1);
  }

  const deduped = new Map<string, UnifiedPoi>();
  for (const poi of pois) {
    if (!deduped.has(poi.id)) {
      deduped.set(poi.id, poi);
    }
  }

  const enriched = Array.from(deduped.values()).map((poi) => {
    const isExplored = exploredIds.has(poi.id);
    const domainVisitedCount = domainExploreCounts.get(poi.domain) ?? 0;
    let score = 58 + Math.round((poi.rating - 4.0) * 11);
    const reasons: string[] = [];

    if (intent.targetDomains.includes(poi.domain)) {
      score += 12;
      reasons.push(`匹配「${DOMAINS[poi.domain].shortName}」`);
    }
    if (!poi.isChain && intent.mode === 'explorer') {
      score += 8;
      reasons.push('非连锁独立点位');
    } else if (poi.isChain && intent.attributes.includes('niche')) {
      score -= 16;
    }

    let noveltyLevel: UnifiedPoi['noveltyLevel'] = poi.isChain ? 'popular' : 'hidden_gem';
    if (domainVisitedCount === 0 && !isExplored) {
      score += 11;
      noveltyLevel = 'blindspot';
      reasons.push('未涉足领域发现');
    }

    if (poi.distanceMeters <= 1500) score += 5;

    const finalScore = Math.max(35, Math.min(99, score));
    return {
      ...poi,
      isExplored,
      noveltyLevel,
      discoveryScore: finalScore,
      discoveryReason:
        reasons.length > 0
          ? `${reasons.join(' · ')}，评分 ${poi.rating.toFixed(1)}，约 ${poi.estimatedMinutes} 分钟可达。`
          : `综合口碑 ${poi.rating.toFixed(1)}，位于${poi.businessArea || poi.adname}。`,
    };
  });

  enriched.sort((a, b) => b.discoveryScore - a.discoveryScore);
  return enriched;
}
