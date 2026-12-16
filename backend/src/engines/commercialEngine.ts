import { isAmapLiveEnabled } from '../config.js';
import { getAmapRegeo, searchAmapAround, searchAmapPolygon } from '../amap/client.js';
import { CITY_VECTOR_MAP, DEMO_POIS } from '../data/demoCities.js';
import { DOMAINS } from '../data/domains.js';
import { haversineMeters, isPointInPolygon } from '../utils/geo.js';
import type { CommercialAnalysisResult, DomainId, UnifiedPoi } from '../types.js';

interface CategoryRule {
  pattern: RegExp;
  label: string;
  keywords: string;
  types: string;
  domain: DomainId;
}

const COMMERCIAL_CATEGORIES: CategoryRule[] = [
  {
    pattern: /咖啡|茶|饮品|烘焙/,
    label: '精品咖啡与茶饮第三空间',
    keywords: '咖啡',
    types: '050500|050600',
    domain: 'coffee_third_space',
  },
  {
    pattern: /书店|文创|自习|阅读/,
    label: '文创书店与付费自习空间',
    keywords: '书店|文化',
    types: '060400|140500',
    domain: 'book_thought',
  },
  {
    pattern: /夜|酒|餐|美食|小吃|Bistro/i,
    label: '夜间餐酒与特色餐饮',
    keywords: '酒吧|餐厅',
    types: '050100|050400|050200',
    domain: 'night_flavor',
  },
  {
    pattern: /手作|陶艺|工坊|非遗|买手|体验/,
    label: '手作体验与新消费买手空间',
    keywords: '手作|工坊|体验',
    types: '060700|140800',
    domain: 'craft_heritage',
  },
  {
    pattern: /运动|攀岩|健身|瑜伽|户外/,
    label: '社群运动与健康体验馆',
    keywords: '攀岩|运动|健身',
    types: '080100|080200',
    domain: 'sport_community',
  },
];

function resolveCommercialCategory(categoryQuery: string): CategoryRule {
  for (const rule of COMMERCIAL_CATEGORIES) {
    if (rule.pattern.test(categoryQuery)) return rule;
  }
  return {
    pattern: /.*/,
    label: categoryQuery.trim() || '精品生活与第三空间业态',
    keywords: categoryQuery.trim() || '咖啡|体验',
    types: '050500|050100|060700|140100',
    domain: 'coffee_third_space',
  };
}

export async function runCommercialAnalysis(options: {
  city: string;
  center: { lng: number; lat: number };
  radius: number;
  categoryQuery: string;
  polygon?: Array<[number, number]>;
}): Promise<CommercialAnalysisResult> {
  const rule = resolveCommercialCategory(options.categoryQuery);
  let competitors: UnifiedPoi[] = [];
  let districtLabel = `${options.city}核心片区`;
  let officesCount = 42;
  let residentialCount = 54;
  let transitCount = 18;
  let source: 'amap' | 'demo' = 'demo';

  if (isAmapLiveEnabled()) {
    try {
      const [compPois, officePois, resPois, transitPois, regeo] = await Promise.all([
        options.polygon && options.polygon.length >= 3
          ? searchAmapPolygon({
              polygon: options.polygon,
              keywords: rule.keywords,
              types: rule.types,
              pageSize: 25,
              refCenter: options.center,
            })
          : searchAmapAround({
              location: options.center,
              keywords: rule.keywords,
              types: rule.types,
              radius: options.radius,
              sortrule: 'weight',
              pageSize: 25,
            }),
        searchAmapAround({
          location: options.center,
          types: '120200|170200',
          radius: options.radius,
          pageSize: 25,
        }),
        searchAmapAround({
          location: options.center,
          types: '120300',
          radius: options.radius,
          pageSize: 25,
        }),
        searchAmapAround({
          location: options.center,
          types: '150500|150700',
          radius: options.radius,
          pageSize: 25,
        }),
        getAmapRegeo(options.center.lng, options.center.lat),
      ]);
      competitors = compPois;
      officesCount = officePois.length * 2;
      residentialCount = resPois.length * 2;
      transitCount = transitPois.length;
      districtLabel = regeo.businessArea || regeo.district || districtLabel;
      source = 'amap';
    } catch {
      // Fallback transparently to demo data
    }
  }

  if (source === 'demo') {
    const cityMap = CITY_VECTOR_MAP[options.city];
    if (cityMap) {
      officesCount = cityMap.officesCount;
      residentialCount = cityMap.residentialCount;
      transitCount = cityMap.transitCount;
    }

    const cityPois = DEMO_POIS.filter((p) => p.city === options.city);
    const pool = cityPois.length > 0 ? cityPois : DEMO_POIS;
    const areaPois = pool.filter((s) => {
      if (options.polygon && options.polygon.length >= 3) {
        return isPointInPolygon(s.lng, s.lat, options.polygon);
      }
      return haversineMeters(options.center.lng, options.center.lat, s.lng, s.lat) <= Math.max(options.radius, 4500);
    });

    const catPois = areaPois.filter(
      (s) => s.domain === rule.domain || s.name.includes(rule.keywords) || s.tags.some((t) => rule.pattern.test(t))
    );
    const picked = catPois.length > 0 ? catPois : areaPois.slice(0, 6);
    if (picked[0]?.businessArea) {
      districtLabel = `${options.city} · ${picked[0].businessArea}`;
    }

    competitors = picked.map((s) => {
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
        discoveryScore: Math.round(72 + (s.rating - 4.0) * 14),
        discoveryReason: s.highlightNote,
        noveltyLevel: s.isChain ? 'popular' : 'hidden_gem',
        isExplored: false,
        isChain: s.isChain,
        commercialBadge: s.commercialBadge,
        source: 'demo',
      };
    });
  }

  const competitorCount = competitors.length;
  const chainCount = competitors.filter((c) => c.isChain).length;
  const chainSharePct = competitorCount > 0 ? Math.round((chainCount / competitorCount) * 100) : 0;

  const avgRating =
    competitorCount > 0
      ? Number((competitors.reduce((s, c) => s + c.rating, 0) / competitorCount).toFixed(2))
      : 4.3;

  const priced = competitors.filter((c): c is UnifiedPoi & { cost: number } => c.cost !== null && c.cost > 0);
  const avgCost =
    priced.length > 0 ? Math.round(priced.reduce((s, c) => s + c.cost, 0) / priced.length) : 45;

  // Price bands
  const bands = [
    { band: '¥0-30 平价快消', min: 0, max: 30, count: 0 },
    { band: '¥31-60 精品主消费', min: 31, max: 60, count: 0 },
    { band: '¥61-120 品质体验', min: 61, max: 120, count: 0 },
    { band: '¥120+ 高净值体验', min: 121, max: 9999, count: 0 },
  ];
  for (const p of priced) {
    const found = bands.find((b) => p.cost >= b.min && p.cost <= b.max);
    if (found) found.count += 1;
  }
  const priceTotal = Math.max(1, priced.length);
  const priceDistribution = bands.map((b) => ({
    band: b.band,
    count: b.count,
    pct: Math.round((b.count / priceTotal) * 100),
  }));

  // Rating distribution
  const ratingBuckets = [
    { bucket: '4.8-5.0 标杆', count: competitors.filter((c) => c.rating >= 4.8).length },
    { bucket: '4.5-4.7 优质', count: competitors.filter((c) => c.rating >= 4.5 && c.rating < 4.8).length },
    { bucket: '4.2-4.4 常规', count: competitors.filter((c) => c.rating >= 4.2 && c.rating < 4.5).length },
    { bucket: '<4.2 待提升', count: competitors.filter((c) => c.rating < 4.2).length },
  ];

  // Indices
  const areaScale = Math.max(1, (options.radius / 1500) ** 2);
  const saturationIndex = Math.min(95, Math.max(12, Math.round((competitorCount / areaScale) * 14)));
  const lowQualityRatio =
    competitorCount > 0 ? competitors.filter((c) => c.rating < 4.5).length / competitorCount : 0.5;
  const qualityGapIndex = Math.min(95, Math.max(25, Math.round(lowQualityRatio * 65 + (100 - chainSharePct) * 0.25)));
  const catchmentVitalityIndex = Math.min(
    98,
    Math.max(40, Math.round(officesCount * 0.6 + residentialCount * 0.45 + transitCount * 1.1))
  );

  const opportunityScore = Math.min(
    96,
    Math.max(
      28,
      Math.round(catchmentVitalityIndex * 0.42 + qualityGapIndex * 0.34 + (100 - saturationIndex) * 0.32)
    )
  );

  const opportunityGrade: CommercialAnalysisResult['opportunityGrade'] =
    opportunityScore >= 76
      ? '蓝海高潜'
      : opportunityScore >= 62
        ? '差异化突围'
        : opportunityScore >= 48
          ? '稳健竞争'
          : '红海预警';

  const gapBand = [...priceDistribution].sort((a, b) => a.count - b.count)[0];
  const recommendedPriceBand = gapBand ? `${gapBand.band}（当前供给最稀缺区间）` : '¥40-65 品质差异化带';

  const ecosystemComposition = [
    { label: '写字楼/产业办公', count: officesCount, role: '提供周中白天高频刚需与商务社交客流' },
    { label: '住宅社区群落', count: residentialCount, role: '支撑周末与晚间高复购熟客底盘' },
    { label: '轨道/公交枢纽', count: transitCount, role: '决定半径 1.5km 跨区域拉新引流能力' },
  ];

  const peakPeriods = [
    {
      window: '工作日 08:30-10:30',
      score: Math.min(95, 45 + Math.round(officesCount * 0.7)),
      audience: '通勤白领快取 / 晨间办公客群',
    },
    {
      window: '工作日 14:00-17:30',
      score: Math.min(92, 40 + Math.round(officesCount * 0.5 + transitCount * 0.8)),
      audience: '自由职业者 / 商务洽谈 / 第三空间消费',
    },
    {
      window: '晚间 & 周末全天',
      score: Math.min(96, 48 + Math.round(residentialCount * 0.65)),
      audience: '社区居民 / 城市探索者 / 高客单体验人群',
    },
  ];

  const strategicInsights = [
    `当前 ${districtLabel}（半径 ${(options.radius / 1000).toFixed(1)} km）共观测到同类竞争点位 ${competitorCount} 家，连锁品牌占比 ${chainSharePct}%，供给饱和指数 ${saturationIndex}/100。`,
    `区域客群活力指数达 ${catchmentVitalityIndex}/100（办公 ${officesCount} + 社区 ${residentialCount} + 交通节点 ${transitCount}），而 ${gapBand?.band || '品质差异化价格带'} 供给明显偏少，具备“${opportunityGrade}”切入窗口。`,
    chainSharePct >= 40
      ? `连锁门店占比偏高（${chainSharePct}%），直接拼平价外带极易陷入价格战；建议用“静音办公/夜间延时/本土风味联名”提升复购与溢价。`
      : `独立主理人业态占主导（非连锁 ${100 - chainSharePct}%），街区探索心智成熟，适合通过特色体验课、会员社群或主题策展建立护城河。`,
  ];

  const riskWarnings = [
    saturationIndex > 70
      ? '核心干道同类门店密度较高，需重点评估一楼临街租金坪效，可优先考察次干道/院落/二楼低租空间。'
      : '部分次级支路夜间自然导流较弱，需依赖线上探索榜单、地图精准检索和异业社群导流。',
    avgRating >= 4.7
      ? `现有头部竞争者平均评分高达 ${avgRating}，新入局必须在空间声学、营业时段（如延长至 23:00）或垂直细分内容上形成记忆点。`
      : `当前区域平均评分 ${avgRating}，口碑天花板尚未锁死，扎实的产品与服务即可形成明显替代优势。`,
  ];

  const monetizationChannels = [
    {
      title: 'B2B 空间选址与商圈洞察报告（SaaS/按次）',
      model: '面向连锁品牌拓店团队、独立主理人输出高德多维 POI + 竞品空白测算简报',
      valueProp: '将传统数万元线下市调浓缩为分钟级实时空间决策依据',
    },
    {
      title: '新锐主理人 / 精选体验空间“探索推广位”',
      model: '清晰标注“商业精选伙伴”，为具备真实探索价值的新店提供冷启动曝光与静默席位预约',
      valueProp: '用精准场景意图匹配替代泛流量买量，保护用户体验',
    },
    {
      title: '城市主题路线联名与文旅/地产消费导流',
      model: '与商业综合体、文旅街区共建“城市盲区打卡动线”，按到店核销或企业定制合作变现',
      valueProp: '把冷门高潜点位串成商业消费闭环，提升街区停留时长',
    },
  ];

  // Synthesize 2 micro-location spot candidates slightly offset toward under-served directions
  const recommendedSpots = [
    {
      name: `${districtLabel} · 次干道步行圈潜力点位 A`,
      lng: Number((options.center.lng + 0.0038).toFixed(6)),
      lat: Number((options.center.lat - 0.0024).toFixed(6)),
      reason: '距离核心轨交步行 6-8 分钟，避开主街高租金带同时承接办公与社区双客流。',
      score: Math.min(98, opportunityScore + 6),
    },
    {
      name: `${districtLabel} · 文化绿带相邻微更新点位 B`,
      lng: Number((options.center.lng - 0.0041).toFixed(6)),
      lat: Number((options.center.lat + 0.0029).toFixed(6)),
      reason: '周边艺术/公园休闲锚点密集但同品类供给稀疏，适合周末高客单体验业态。',
      score: Math.min(96, opportunityScore + 3),
    },
  ];

  const markdownReport = buildCommercialMarkdown({
    city: options.city,
    districtLabel,
    radius: options.radius,
    targetCategory: rule.label,
    opportunityScore,
    opportunityGrade,
    saturationIndex,
    qualityGapIndex,
    catchmentVitalityIndex,
    competitorCount,
    chainSharePct,
    avgRating,
    avgCost,
    recommendedPriceBand,
    strategicInsights,
    riskWarnings,
    topCompetitors: competitors.slice(0, 6),
    recommendedSpots,
  });

  return {
    city: options.city,
    districtLabel,
    center: options.center,
    radius: options.radius,
    targetCategory: rule.label,
    opportunityScore,
    opportunityGrade,
    saturationIndex,
    qualityGapIndex,
    catchmentVitalityIndex,
    competitorCount,
    chainSharePct,
    avgRating,
    avgCost,
    recommendedPriceBand,
    priceDistribution,
    ratingDistribution: ratingBuckets,
    ecosystemComposition,
    peakPeriods,
    strategicInsights,
    riskWarnings,
    monetizationChannels,
    topCompetitors: competitors.slice(0, 8),
    recommendedSpots,
    markdownReport,
    source,
  };
}

function buildCommercialMarkdown(data: {
  city: string;
  districtLabel: string;
  radius: number;
  targetCategory: string;
  opportunityScore: number;
  opportunityGrade: string;
  saturationIndex: number;
  qualityGapIndex: number;
  catchmentVitalityIndex: number;
  competitorCount: number;
  chainSharePct: number;
  avgRating: number;
  avgCost: number | null;
  recommendedPriceBand: string;
  strategicInsights: string[];
  riskWarnings: string[];
  topCompetitors: UnifiedPoi[];
  recommendedSpots: { name: string; lng: number; lat: number; reason: string; score: number }[];
}): string {
  const lines = [
    `# 商业空间选址与机会洞察简报`,
    ``,
    `- **评估区域**：${data.districtLabel}（${data.city}，半径 ${(data.radius / 1000).toFixed(1)} km）`,
    `- **目标业态**：${data.targetCategory}`,
    `- **综合机会指数**：**${data.opportunityScore} / 100**（${data.opportunityGrade}）`,
    `- **生成时间**：${new Date().toLocaleString('zh-CN', { hour12: false })}`,
    ``,
    `## 1. 核心量化指标`,
    `| 指标 | 数值 | 说明 |`,
    `| :--- | :--- | :--- |`,
    `| 同类竞争数量 | ${data.competitorCount} 家 | 连锁占比 ${data.chainSharePct}% |`,
    `| 供给饱和指数 | ${data.saturationIndex} / 100 | 越低代表竞争拥挤度越低 |`,
    `| 服务品质缺口 | ${data.qualityGapIndex} / 100 | 越高代表存在体验升级/替代空间 |`,
    `| 客群活力指数 | ${data.catchmentVitalityIndex} / 100 | 综合办公、社区与轨交配套密度 |`,
    `| 区域均分 / 人均 | ${data.avgRating} 分 / ¥${data.avgCost ?? '--'} | 建议切入：${data.recommendedPriceBand} |`,
    ``,
    `## 2. 战略研判与差异化建议`,
    ...data.strategicInsights.map((s) => `- ${s}`),
    ``,
    `## 3. 潜在风险提示`,
    ...data.riskWarnings.map((w) => `- ${w}`),
    ``,
    `## 4. 建议重点考察落位`,
    ...data.recommendedSpots.map(
      (sp, idx) => `${idx + 1}. **${sp.name}**（潜力分 ${sp.score}，坐标 \`${sp.lng},${sp.lat}\`）— ${sp.reason}`
    ),
    ``,
    `## 5. 周边核心竞品样本`,
    ...data.topCompetitors.map(
      (c) => `- **${c.name}**（${c.isChain ? '连锁' : '独立'} · 评分 ${c.rating} · 人均 ¥${c.cost ?? '--'} · ${c.address}）`
    ),
  ];
  return lines.join('\n');
}
