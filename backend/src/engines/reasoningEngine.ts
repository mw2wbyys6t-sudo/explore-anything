import { getConfig, isDeepSeekEnabled } from '../config.js';
import { getDb } from '../db.js';
import { listActivities, listMomentPosts } from '../citymateDb.js';
import { listIntelItems } from '../intelHub.js';
import { getAgentUserMemory, searchKnowledgeBase } from '../agent/memoryStore.js';
import { toolGetWeather, toolSearchPlaces } from '../agent/tools.js';
import type { UnifiedPoi } from '../types.js';
import { runCommercialAnalysis } from './commercialEngine.js';
import { scanDomainRadar } from './radarEngine.js';
import { runMetaWebSearch, type EngineExecutionStat, type MetaSearchMetrics, type WebSearchResultItem } from './webSearchEngine.js';

export type ReasoningMode = 'flash' | 'deep';

export interface ReasoningNode {
  id: string;
  label: string;
  type: 'query' | 'poi' | 'domain' | 'intel' | 'web' | 'insight' | 'action';
  weight: number;
  detail: string;
  lng?: number;
  lat?: number;
  url?: string;
}

export interface ReasoningEdge {
  source: string;
  target: string;
  relation: string;
}

export interface ReasoningStep {
  step: number;
  title: string;
  thought: string;
  evidenceSource: string;
}

export interface ReasoningInsight {
  title: string;
  category: '机会' | '盲区' | '趋势' | '避坑' | '跨界';
  confidence: number;
  detail: string;
  evidence: string;
}

export interface UnexploredDomain {
  name: string;
  whyNew: string;
  entryPath: string;
  valuePotential: string;
  difficulty: '低' | '中' | '高';
  relatedPoiNames: string[];
}

export interface ActionPlanItem {
  step: number;
  horizon: '今天' | '本周' | '本月';
  action: string;
  expectedOutcome: string;
  metric: string;
}

export interface ReasoningResult {
  historyId?: number;
  query: string;
  city: string;
  radius: number;
  mode: ReasoningMode;
  modelUsed: string;
  brainActive: boolean;
  latencyMs: number;
  tokenUsage: {
    promptTokens: number;
    completionTokens: number;
    reasoningTokens: number;
  };
  generatedAt: string;
  headline: string;
  executiveSummary: string;
  rawReasoningContent: string;
  reasoningSteps: ReasoningStep[];
  knowledgeGraph: {
    nodes: ReasoningNode[];
    edges: ReasoningEdge[];
  };
  insights: ReasoningInsight[];
  unexploredDomains: UnexploredDomain[];
  actionPlan: ActionPlanItem[];
  followUpQueries: string[];
  charts: {
    radarDomains: Array<{ domain: string; name: string; poiCount: number; blindSpotScore: number; opportunityTag: string }>;
    ecosystem: Array<{ label: string; count: number; role: string }>;
    priceBands: Array<{ band: string; count: number; pct: number }>;
    ratingBuckets: Array<{ bucket: string; count: number }>;
    kpis: {
      opportunityScore: number;
      opportunityGrade: string;
      saturationIndex: number;
      qualityGapIndex: number;
      catchmentVitalityIndex: number;
      competitorCount: number;
      avgRating: number;
      avgCost: number | null;
      recommendedPriceBand: string;
    };
    analytics?: {
      diversityIndex: number;
      ratingStdDev: number;
      highRatedSharePct: number;
      informationGapIndex: number;
      opportunityQuadrant: Array<{
        label: string;
        kind: 'domain' | 'poi';
        saturationX: number;
        vitalityY: number;
        size: number;
        quadrant: '蓝海优选' | '热门高潜' | '小众待育' | '红海预警';
      }>;
      webMetrics?: MetaSearchMetrics;
    };
  };
  sources: {
    weather: { text: string; temperature: string; wind: string; outdoorTip: string };
    amapSource: string;
    pois: Array<{
      id: string;
      name: string;
      address: string;
      lng: number;
      lat: number;
      domainLabel: string;
      rating: number;
      cost: number | null;
      noveltyLevel: string;
      reason: string;
    }>;
    intel: Array<{
      id: number;
      title: string;
      category: string;
      city: string;
      summary: string;
      highlight: string;
      url: string;
    }>;
    webResults?: WebSearchResultItem[];
    webEngines?: EngineExecutionStat[];
    activities: Array<{
      id: number;
      title: string;
      category: string;
      placeName: string;
      memberCount: number;
      maxParticipants: number;
    }>;
    momentCount: number;
    extractedKeywords: string[];
  };
}

export interface ReasoningHistoryItem {
  id: number;
  query: string;
  city: string;
  mode: string;
  headline: string;
  modelUsed: string;
  latencyMs: number;
  createdAt: string;
}

const CITY_CENTERS: Record<string, { lng: number; lat: number }> = {
  杭州: { lng: 120.1551, lat: 30.2588 },
  上海: { lng: 121.4737, lat: 31.2304 },
  成都: { lng: 104.0668, lat: 30.657 },
  北京: { lng: 116.4074, lat: 39.9042 },
  广州: { lng: 113.2644, lat: 23.1291 },
  深圳: { lng: 114.0579, lat: 22.5431 },
  南京: { lng: 118.7969, lat: 32.0603 },
  苏州: { lng: 120.5853, lat: 31.2989 },
  西安: { lng: 108.9398, lat: 34.3416 },
  重庆: { lng: 106.5516, lat: 29.563 },
};

let schemaReady = false;
function ensureReasoningSchema(): void {
  if (schemaReady) return;
  const db = getDb();
  db.exec(`
    CREATE TABLE IF NOT EXISTS reasoning_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL DEFAULT 0,
      query TEXT NOT NULL,
      city TEXT NOT NULL,
      mode TEXT NOT NULL DEFAULT 'flash',
      headline TEXT NOT NULL,
      model_used TEXT NOT NULL,
      latency_ms INTEGER NOT NULL DEFAULT 0,
      payload_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_reasoning_history_user ON reasoning_history(user_id, created_at DESC);
  `);
  schemaReady = true;
}

const KEYWORD_RULES: Array<{ re: RegExp; primary: string; explore: string }> = [
  { re: /opc|一人公司|独立开发|数字游民|远程办公|联合办公|自习|创业/i, primary: '咖啡', explore: '书店' },
  { re: /咖啡|手冲|茶饮|下午茶|烘焙|甜品/i, primary: '咖啡', explore: '文创' },
  { re: /书店|阅读|自习|思想|文学|人文/i, primary: '书店', explore: '美术馆' },
  { re: /夜|酒吧|bistro|微醺|夜市|夜景|夜生活/i, primary: '酒吧', explore: '公园' },
  { re: /展|美术馆|博物馆|艺术|画廊|摄影|设计|文创/i, primary: '美术馆', explore: '手作' },
  { re: /美食|餐厅|小吃|火锅|烧烤|饭店|探店/i, primary: '餐厅', explore: '市集' },
  { re: /手作|非遗|陶艺|工坊|买手|潮牌|二次元|动漫|谷子/i, primary: '手作', explore: '动漫' },
  { re: /运动|户外|徒步|骑行|攀岩|露营|公园/i, primary: '公园', explore: '运动' },
  { re: /商机|选址|开店|变现|商业|租金|客流|副业/i, primary: '咖啡', explore: '文创' },
];

function extractSearchPlan(query: string, fallbackCity: string): { city: string; primaryKw: string; exploreKw: string; tokens: string[] } {
  const city = Object.keys(CITY_CENTERS).find((c) => query.includes(c)) || fallbackCity || '杭州';
  const hit = KEYWORD_RULES.find((r) => r.re.test(query));
  const primaryKw = hit?.primary ?? '咖啡';
  const exploreKw = hit?.explore ?? '书店';

  const rawTokens = query
    .replace(/[，。！？；：、,.!?;:()（）「」『』“”"'`~@#$%^&*+=/\\|]/g, ' ')
    .split(/\s+/)
    .flatMap((seg) => (seg.length > 6 ? [seg.slice(0, 2), seg.slice(2, 4), seg.slice(4, 6)] : [seg]))
    .map((t) => t.trim())
    .filter((t) => t.length >= 2);
  const stopWords = new Set(['怎么', '如何', '帮我', '推荐', '一下', '什么', '哪些', '地方', '可以', '附近', '周边', '分析', '一下', '探索', '目前']);
  const tokens = [...new Set([city, primaryKw, exploreKw, ...rawTokens.filter((t) => !stopWords.has(t))])].slice(0, 10);

  return { city, primaryKw, exploreKw, tokens };
}

function scoreIntelRelevance(
  item: { title: string; summary: string; highlight: string; category: string; city: string; tags: string[] },
  city: string,
  tokens: string[]
): number {
  let score = 0;
  const blob = `${item.title} ${item.summary} ${item.highlight} ${item.category} ${item.tags.join(' ')}`.toLowerCase();
  if (item.city === city) score += 8;
  else if (item.city === '全国' || item.city === '线上') score += 3;
  for (const t of tokens) {
    if (t && blob.includes(t.toLowerCase())) score += 4;
  }
  return score;
}

function extractJsonObject(text: string): Record<string, unknown> | null {
  const trimmed = text.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  try {
    return JSON.parse(candidate) as Record<string, unknown>;
  } catch {
    const start = candidate.indexOf('{');
    const end = candidate.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(candidate.slice(start, end + 1)) as Record<string, unknown>;
      } catch {
        return null;
      }
    }
    return null;
  }
}

function buildFallbackSynthesis(params: {
  query: string;
  city: string;
  primaryKw: string;
  exploreKw: string;
  commercial: Awaited<ReturnType<typeof runCommercialAnalysis>>;
  radarMetrics: Array<{ domain: string; name: string; poiCount: number; blindSpotScore: number; opportunityTag: string }>;
  pois: UnifiedPoi[];
  intel: Array<{ id: number; title: string; category: string; highlight: string; url: string }>;
  webResults: WebSearchResultItem[];
  activitiesCount: number;
  weatherText: string;
  weatherTemp: string;
}): {
  headline: string;
  executiveSummary: string;
  rawReasoningContent: string;
  reasoningSteps: ReasoningStep[];
  knowledgeGraph: { nodes: ReasoningNode[]; edges: ReasoningEdge[] };
  insights: ReasoningInsight[];
  unexploredDomains: UnexploredDomain[];
  actionPlan: ActionPlanItem[];
  followUpQueries: string[];
} {
  const { query, city, primaryKw, commercial, radarMetrics, pois, intel, webResults, activitiesCount, weatherText, weatherTemp } = params;
  const topBlind = [...radarMetrics].sort((a, b) => b.blindSpotScore - a.blindSpotScore).slice(0, 3);
  const topDomainName = topBlind[0]?.name || '独立文化空间';
  const topScore = topBlind[0]?.blindSpotScore ?? 85;
  const hiddenPois = pois.filter((p) => p.noveltyLevel === 'hidden_gem').slice(0, 4);
  const samplePois = (hiddenPois.length >= 2 ? hiddenPois : pois).slice(0, 4);

  const nodes: ReasoningNode[] = [
    { id: 'q0', label: query.slice(0, 14) + (query.length > 14 ? '…' : ''), type: 'query', weight: 100, detail: query },
  ];
  const edges: ReasoningEdge[] = [];

  samplePois.forEach((p, idx) => {
    const id = `poi_${idx}`;
    nodes.push({
      id,
      label: p.name.slice(0, 12),
      type: 'poi',
      weight: 68 + Math.max(0, 20 - idx * 3),
      detail: `${p.domainLabel} · 评分 ${p.rating} · 人均 ${p.cost ? `¥${p.cost}` : '未知'} · ${p.address}`,
      lng: p.lng,
      lat: p.lat,
    });
    edges.push({ source: 'q0', target: id, relation: '实景锚定' });
  });

  topBlind.forEach((d, idx) => {
    const id = `dom_${idx}`;
    nodes.push({
      id,
      label: d.name.slice(0, 10),
      type: 'domain',
      weight: d.blindSpotScore,
      detail: `盲区机会分 ${d.blindSpotScore}/100 · 当前样本 ${d.poiCount} 处 · ${d.opportunityTag}`,
    });
    edges.push({ source: 'q0', target: id, relation: '蓝海探测' });
    if (samplePois[idx]) edges.push({ source: `poi_${idx}`, target: id, relation: '跨界联动' });
  });

  intel.slice(0, 2).forEach((it, idx) => {
    const id = `intel_${idx}`;
    nodes.push({
      id,
      label: it.title.slice(0, 12),
      type: 'intel',
      weight: 72,
      detail: `[${it.category}] ${it.highlight}`,
      url: it.url,
    });
    edges.push({ source: 'q0', target: id, relation: '情报线索' });
    if (topBlind[idx]) edges.push({ source: `dom_${idx}`, target: id, relation: '资源赋能' });
  });

  webResults.slice(0, 3).forEach((w, idx) => {
    const id = `web_${idx}`;
    nodes.push({
      id,
      label: w.title.slice(0, 12),
      type: 'web',
      weight: Math.min(92, Math.max(60, w.relevanceScore)),
      detail: `[${w.sourceLabel}] ${w.snippet.slice(0, 160)}`,
      url: w.url,
    });
    edges.push({ source: 'q0', target: id, relation: '实时新知' });
    if (topBlind[idx % Math.max(1, topBlind.length)]) {
      edges.push({ source: `dom_${idx % Math.max(1, topBlind.length)}`, target: id, relation: '联网印证' });
    }
  });

  nodes.push(
    { id: 'ins_0', label: `建议切入 ${commercial.opportunityGrade}`, type: 'insight', weight: 88, detail: commercial.recommendedPriceBand },
    { id: 'act_0', label: '首周实地探访与验证', type: 'action', weight: 82, detail: '选取 2 个低竞争点位完成客流与需求访谈' }
  );
  edges.push(
    { source: topBlind[0] ? 'dom_0' : 'q0', target: 'ins_0', relation: '归纳结论' },
    { source: 'ins_0', target: 'act_0', relation: '行动转化' }
  );

  return {
    headline: `${city}「${primaryKw}」及相邻蓝海空间探索报告：首选切入「${topDomainName}」`,
    executiveSummary: `综合实时街区生态与全网多源检索，${city}（${commercial.districtLabel}）当前「${primaryKw}」综合机会分 ${commercial.opportunityScore}/100（${commercial.opportunityGrade}），同类竞品 ${commercial.competitorCount} 家，饱和度 ${commercial.saturationIndex}%，活力指数 ${commercial.catchmentVitalityIndex}/100；而跨界雷达显示「${topDomainName}」盲区机会分高达 ${topScore}/100，叠加 ${webResults.length} 条实时联网新知、${activitiesCount} 场同城活跃组局与 ${intel.length} 条破界情报，具备清晰的差异化切入窗口。`,
    rawReasoningContent: `1. 提取探索目标：城市=${city}，核心关键词=${primaryKw}，跨界扩展=${params.exploreKw}。\n2. 实景生态锚定：周边识别 ${commercial.competitorCount} 家同类点位、办公/社区/轨交结构完整，实况天气 ${weatherText} ${weatherTemp}°。\n3. 实时联网汇聚：元搜索引擎并行检索到 ${webResults.length} 条去重后的最新资讯、百科、开源与社区信号。\n4. 盲区扫描与行动转化：最高机会分落在「${topDomainName}」(${topScore}/100)，融合 ${intel.length} 条线索形成三阶段行动路径。`,
    reasoningSteps: [
      { step: 1, title: '意图拆解与实景锚定', thought: `将问题拆解为城市「${city}」、核心业态「${primaryKw}」及跨界探索域「${params.exploreKw}」，实时定位商圈生态结构。`, evidenceSource: '实时空间生态' },
      { step: 2, title: '多源联网知识汇聚', thought: `通过多引擎元搜索实时拉取 ${webResults.length} 条去重资讯、百科、开源与学术线索，与站内索引交叉校验。`, evidenceSource: '栖境元搜索引擎' },
      { step: 3, title: '供需缺口与饱和度测算', thought: `周边同类点位 ${commercial.competitorCount} 家，饱和指数 ${commercial.saturationIndex}%，连锁占比 ${commercial.chainSharePct}%，价格空缺集中于 ${commercial.recommendedPriceBand}。`, evidenceSource: '空间商业分析' },
      { step: 4, title: '未知领域盲区探测', thought: `扫描多维城市业态发现「${topDomainName}」机会分 ${topScore}/100，叠加 ${activitiesCount} 场真实同城活动形成落地路径。`, evidenceSource: '探索雷达与社群' },
    ],
    knowledgeGraph: { nodes, edges },
    insights: [
      {
        title: `核心业态处于「${commercial.opportunityGrade}」区间`,
        category: '机会',
        confidence: 86,
        detail: `综合机会分 ${commercial.opportunityScore}/100，周边客群活力达 ${commercial.catchmentVitalityIndex}/100，可避开主街高租金带，切入次干道体验场景。`,
        evidence: `空间生态聚合：竞品 ${commercial.competitorCount} 家 · 饱和度 ${commercial.saturationIndex}%`,
      },
      {
        title: `「${topDomainName}」存在显著信息差与供给缺口`,
        category: '盲区',
        confidence: topScore,
        detail: `相比大众扎堆的常规品类，该领域样本较少且与目标客群高度重合，适合抢占心智或策划跨界主题活动。`,
        evidence: `探索雷达盲区机会分 ${topScore}/100`,
      },
      {
        title: `建议定价或内容锚定 ${commercial.recommendedPriceBand.split('（')[0]}`,
        category: '趋势',
        confidence: 78,
        detail: '当前供给分布显示该区间稀缺，避开同质化低价内卷更容易形成口碑与复购。',
        evidence: `同类价格分布统计（均价 ¥${commercial.avgCost ?? '--'}）`,
      },
      {
        title: '高评分头部点位形成声誉壁垒',
        category: '避坑',
        confidence: 81,
        detail: `周边均分 ${commercial.avgRating}，若无明确细分场景（如静音办公/晚间延时/主题社群），很难单靠基础供给突围。`,
        evidence: `点位均分 ${commercial.avgRating} · 连锁占比 ${commercial.chainSharePct}%`,
      },
    ],
    unexploredDomains: topBlind.map((d) => ({
      name: d.name,
      whyNew: `多数用户只停留在大众熟知的热门商圈，忽视了该领域在 ${city} 的供给稀疏红利（机会分 ${d.blindSpotScore}）。`,
      entryPath: `从地图定位 1-2 个样本点实地探访，同时结合破界情报与联网新知寻找同好或合作方。`,
      valuePotential: '低成本建立细分领域认知优势，衍生活动组织、内容创作或轻资产合作机会。',
      difficulty: d.blindSpotScore >= 88 ? '低' : '中',
      relatedPoiNames: samplePois.slice(0, 2).map((p) => p.name),
    })),
    actionPlan: [
      { step: 1, horizon: '今天', action: `在漫游地图实地标记 ${samplePois[0]?.name || `${city}高潜点位`}，查看多种出行耗时与实况天气`, expectedOutcome: '建立直观空间坐标感与可达范围判断', metric: '标记 3 个候选点位' },
      { step: 2, horizon: '本周', action: `围绕「${topDomainName}」探访 2 个真实点位，并验证 3 条联网检索到的新思路`, expectedOutcome: '打破一手信息差，沉淀个人实证笔记', metric: '发布 1 篇实探动态' },
      { step: 3, horizon: '本月', action: `发起一场小型主题同频局或轻商业合作验证（预算贴合 ${commercial.recommendedPriceBand.split('（')[0]}）`, expectedOutcome: '验证真实用户付费或社交连接意愿', metric: '完成 5+ 人真实参与反馈' },
    ],
    followUpQueries: [
      `${city}适合一人公司(OPC)低成本办公与链接同行的冷门空间`,
      `对比${city}「${topDomainName}」与「${primaryKw}」的商业变现路径`,
      `${city}周末有哪些能打破信息差的跨界沙龙或展览机会？`,
      `基于${city}当前天气（${weatherText}），帮我设计一条半日深度探索路线`,
    ],
  };
}

export async function runReasoningExploration(input: {
  query: string;
  city?: string;
  radius?: number;
  mode?: ReasoningMode;
  searchSources?: string[];
  userId?: number;
}): Promise<ReasoningResult> {
  const startedAt = Date.now();
  ensureReasoningSchema();

  const query = String(input.query || '').trim();
  if (!query) throw new Error('请输入你想探索的问题或主题');

  const mode: ReasoningMode = input.mode === 'deep' ? 'deep' : 'flash';
  const radius = Math.min(10000, Math.max(1000, Number(input.radius) || 3000));
  const plan = extractSearchPlan(query, input.city || '杭州');
  const city = plan.city;
  const center = CITY_CENTERS[city] ?? CITY_CENTERS['杭州'];

  // Step 1: Parallel multi-source grounding (spatial data + live meta web search + internal ecosystem)
  const [primaryPoisRes, explorePoisRes, commercial, radarRes, weatherRes, webSearchRes] = await Promise.all([
    toolSearchPlaces({ city, keywords: plan.primaryKw, limit: 10 }).catch(() => null),
    toolSearchPlaces({ city, keywords: plan.exploreKw, limit: 6 }).catch(() => null),
    runCommercialAnalysis({ city, center, radius, categoryQuery: plan.primaryKw }),
    scanDomainRadar({ city, center, radius, userId: input.userId }),
    toolGetWeather({ city }).catch(() => null),
    runMetaWebSearch({ query, city, sources: input.searchSources, limit: 14 }).catch((err) => {
      console.warn('[reasoning] live web search skipped:', err instanceof Error ? err.message : err);
      return null;
    }),
  ]);
  const liveWebItems: WebSearchResultItem[] = webSearchRes?.items ?? [];
  const liveWebEngines: EngineExecutionStat[] = webSearchRes?.engines ?? [];

  const seenPoi = new Set<string>();
  const combinedPois: UnifiedPoi[] = [];
  for (const p of [...(primaryPoisRes?.data ?? []), ...(explorePoisRes?.data ?? [])]) {
    if (!seenPoi.has(p.id)) {
      seenPoi.add(p.id);
      combinedPois.push(p);
    }
  }

  const activities = listActivities({ city }).slice(0, 6);
  const moments = listMomentPosts(input.userId ?? 0, city);
  const allIntel = listIntelItems();
  const rankedIntel = allIntel
    .map((it) => ({ it, score: scoreIntelRelevance({ ...it, city: it.city || '全国' }, city, plan.tokens) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 8)
    .map(({ it }) => ({
      id: it.id,
      title: it.title,
      category: it.category,
      city: it.city || '全国',
      summary: it.summary.slice(0, 140),
      highlight: it.highlight,
      url: it.url,
    }));

  const kbHits = searchKnowledgeBase(query, city, input.userId ?? 0).slice(0, 4);
  const userMem = input.userId ? getAgentUserMemory(input.userId) : null;

  const wText = weatherRes?.data?.weather || '多云';
  const wTemp = String(weatherRes?.data?.temperature ?? '18');
  const wWind = weatherRes?.data?.winddirection || '微风';
  const outdoorTip = /雨|雪|霾/.test(wText) ? '偏适宜室内第三空间、书店或展馆探索' : '户外漫步与街区实探条件良好';

  const radarMetrics = (radarRes.metrics || []).slice(0, 6).map((d) => ({
    domain: d.domain,
    name: d.name,
    poiCount: d.poiCount,
    blindSpotScore: d.blindSpotScore,
    opportunityTag: d.status === 'unexplored' ? '未涉足蓝海' : d.status === 'emerging' ? '新兴潜力' : '常规热门',
  }));

  const cfg = getConfig();
  const activeKey = cfg.deepseekApiKey || cfg.llmApiKey;
  const activeBase = (cfg.deepseekApiKey ? cfg.deepseekBaseUrl : cfg.llmBaseUrl).replace(/\/+$/, '');
  const selectedModel = cfg.deepseekApiKey
    ? mode === 'deep'
      ? cfg.deepseekDeepModel
      : cfg.deepseekModel
    : cfg.llmModel;
  const isDeepSeekProvider = /deepseek/i.test(activeBase);

  let modelUsed = 'grounded-fallback';
  let brainActive = false;
  let rawReasoningContent = '';
  let promptTokens = 0;
  let completionTokens = 0;
  let reasoningTokens = 0;

  let synthesis = buildFallbackSynthesis({
    query,
    city,
    primaryKw: plan.primaryKw,
    exploreKw: plan.exploreKw,
    commercial,
    radarMetrics,
    pois: combinedPois,
    intel: rankedIntel,
    webResults: liveWebItems,
    activitiesCount: activities.length,
    weatherText: wText,
    weatherTemp: wTemp,
  });

  // Step 2: Built-in Server-Side Reasoning Brain (key never leaves backend)
  if (activeKey && (isDeepSeekEnabled() || cfg.llmApiKey)) {
    const groundingContext = {
      userQuery: query,
      city,
      radiusMeters: radius,
      extractedKeywords: plan.tokens,
      userPreferences: userMem
        ? {
            identity: userMem.identity,
            interests: userMem.favoriteTags,
            goals: userMem.customNotes.slice(0, 3),
          }
        : undefined,
      weather: { text: wText, temperature: `${wTemp}°C`, wind: wWind, outdoorTip },
      commercialAnalysis: {
        districtLabel: commercial.districtLabel,
        opportunityScore: commercial.opportunityScore,
        opportunityGrade: commercial.opportunityGrade,
        saturationIndex: commercial.saturationIndex,
        qualityGapIndex: commercial.qualityGapIndex,
        catchmentVitalityIndex: commercial.catchmentVitalityIndex,
        competitorCount: commercial.competitorCount,
        chainSharePct: commercial.chainSharePct,
        avgRating: commercial.avgRating,
        avgCost: commercial.avgCost,
        recommendedPriceBand: commercial.recommendedPriceBand,
        ecosystem: commercial.ecosystemComposition.map((e) => ({ label: e.label, count: e.count })),
        priceBands: commercial.priceDistribution,
      },
      radarDomains: radarMetrics,
      realPlaces: combinedPois.slice(0, 12).map((p) => ({
        id: p.id,
        name: p.name,
        domain: p.domainLabel,
        rating: p.rating,
        cost: p.cost,
        address: p.address,
        lng: p.lng,
        lat: p.lat,
        noveltyLevel: p.noveltyLevel,
      })),
      liveWebFindings: liveWebItems.slice(0, 8).map((w) => ({
        title: w.title,
        source: w.sourceLabel,
        category: w.category,
        snippet: w.snippet.slice(0, 140),
        publishedAt: w.publishedAt,
        url: w.url,
      })),
      intelOpportunities: rankedIntel.slice(0, 5).map((i) => ({
        title: i.title,
        category: i.category,
        city: i.city,
        highlight: i.highlight,
        url: i.url,
      })),
      localActivities: activities.slice(0, 5).map((a) => ({
        title: a.title,
        category: a.category,
        placeName: a.placeName,
        members: `${a.memberCount}/${a.capacity}`,
      })),
      communityMomentsCount: moments.length,
      platformKnowledge: kbHits.map((k) => ({ title: k.title, snippet: k.snippet })),
    };

    const systemPrompt = `你是「灵枢」——栖境 CityMate 的首席 AI 探索与推理引擎（资深数据分析专家 × 跨领域研究员）。
你的使命：基于下方提供的**实时空间生态数据**、**全网多源联网检索结果（资讯/百科/开源/学术/社区）**与**站内情报数据**，为用户拆解问题、构建跨领域灵感星网、挖掘用户尚未涉足的新领域与信息差，并给出可落地的个人价值实现方案。

严格约束：
1. 只允许引用输入数据中真实存在的地点名称、坐标、价格、活动、联网条目、情报标题和链接，严禁编造不存在的店名/数据/URL；推断性判断请标注依据。
2. 禁止出现任何与竞赛、认证、打分评审相关字眼，也**不要在任何标题、正文、节点名称或来源字段中直接写“高德”“DeepSeek”“GPT”“模型API”等底层供应商名称**，统一使用“实景空间”“实时联网”“探索引擎”“破界情报”等自然产品表达。
3. 风格像资深人类分析师：犀利、具体、有洞察、拒绝空洞套话，不要使用 emoji 图标。
4. 必须严格输出一个合法的 JSON 对象（不要有多余解释文本），结构如下：
{
  "headline": "精炼有力的一句话核心结论标题",
  "executiveSummary": "120-200字的高密度洞察摘要，融合最新联网信号与空间数据点出信息差",
  "reasoningSteps": [
    { "step": 1, "title": "步骤标题", "thought": "具体推理分析过程（含真实数据）", "evidenceSource": "数据来源" }
  ],
  "knowledgeGraph": {
    "nodes": [
      { "id": "q0", "label": "短节点名(<=12字)", "type": "query|poi|domain|intel|web|insight|action", "weight": 80, "detail": "节点说明", "lng": 120.15, "lat": 30.25 }
    ],
    "edges": [
      { "source": "q0", "target": "n1", "relation": "4字内关系" }
    ]
  },
  "insights": [
    { "title": "洞察标题", "category": "机会|盲区|趋势|避坑|跨界", "confidence": 85, "detail": "深入分析", "evidence": "具体数据依据" }
  ],
  "unexploredDomains": [
    { "name": "尚未涉足的领域/切入点", "whyNew": "为什么存在信息差", "entryPath": "具体入门路径", "valuePotential": "个人价值/变现潜力", "difficulty": "低|中|高", "relatedPoiNames": ["真实地点名"] }
  ],
  "actionPlan": [
    { "step": 1, "horizon": "今天|本周|本月", "action": "具体可执行动作", "expectedOutcome": "预期收获", "metric": "量化验收标准" }
  ],
  "followUpQueries": ["继续深挖的4个推荐追问"]
}
要求：reasoningSteps 4-5 步（每步 thought 不超过 90 字）；knowledgeGraph 节点 11-14 个（请尽量包含 2-3 个 type 为 "web" 的联网新知节点，detail 不超过 50 字）且边全部指向真实存在的节点 id（poi 节点请带上输入中的真实 lng/lat，intel/web 节点可带上 url）；insights 4 条（detail 不超过 90 字）；unexploredDomains 3 个；actionPlan 3 条（覆盖今天/本周/本月）；followUpQueries 4 条。文字精炼高密度，不要冗长铺陈。`;

    try {
      const resp = await fetch(`${activeBase}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${activeKey}`,
        },
        body: JSON.stringify({
          model: selectedModel,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: `请围绕以下用户问题和真实多源数据执行深度推理：\n${JSON.stringify(groundingContext)}` },
          ],
          response_format: { type: 'json_object' },
          // 推理 token 与正文共享 max_tokens 预算：深度模式需要给思维链留足空间，避免 JSON 被截断
          max_tokens: mode === 'deep' ? 16_000 : 6_000,
          temperature: 0.45,
          ...(mode === 'flash' && isDeepSeekProvider ? { thinking: { type: 'disabled' } } : {}),
        }),
        signal: AbortSignal.timeout(mode === 'deep' ? 210_000 : 110_000),
      });

      if (resp.ok) {
        const data = (await resp.json()) as {
          model?: string;
          usage?: {
            prompt_tokens?: number;
            completion_tokens?: number;
            completion_tokens_details?: { reasoning_tokens?: number };
          };
          choices?: Array<{ finish_reason?: string; message?: { content?: string; reasoning_content?: string } }>;
        };
        const msg = data.choices?.[0]?.message;
        const parsed = msg?.content ? extractJsonObject(msg.content) : null;
        if (parsed) {
          brainActive = true;
          modelUsed = mode === 'deep' ? '灵枢 · 深度内核' : '灵枢 · 极速内核';
          rawReasoningContent = String(msg?.reasoning_content || '').trim();
          promptTokens = Number(data.usage?.prompt_tokens ?? 0);
          completionTokens = Number(data.usage?.completion_tokens ?? 0);
          reasoningTokens = Number(data.usage?.completion_tokens_details?.reasoning_tokens ?? 0);

          const rawNodes = Array.isArray((parsed.knowledgeGraph as { nodes?: unknown[] } | undefined)?.nodes)
            ? ((parsed.knowledgeGraph as { nodes: Record<string, unknown>[] }).nodes)
            : [];
          const validTypes = new Set(['query', 'poi', 'domain', 'intel', 'web', 'insight', 'action']);
          const nodes: ReasoningNode[] = rawNodes
            .slice(0, 16)
            .map((n, idx) => ({
              id: String(n.id || `n_${idx}`),
              label: String(n.label || '节点').slice(0, 18),
              type: (validTypes.has(String(n.type)) ? String(n.type) : 'insight') as ReasoningNode['type'],
              weight: Math.min(100, Math.max(30, Number(n.weight) || 70)),
              detail: String(n.detail || '').slice(0, 260),
              lng: Number.isFinite(Number(n.lng)) ? Number(n.lng) : undefined,
              lat: Number.isFinite(Number(n.lat)) ? Number(n.lat) : undefined,
              url: typeof n.url === 'string' && /^https?:\/\//i.test(n.url) ? n.url : undefined,
            }));
          const nodeIds = new Set(nodes.map((n) => n.id));
          const rawEdges = Array.isArray((parsed.knowledgeGraph as { edges?: unknown[] } | undefined)?.edges)
            ? ((parsed.knowledgeGraph as { edges: Record<string, unknown>[] }).edges)
            : [];
          const edges: ReasoningEdge[] = rawEdges
            .map((e) => ({
              source: String(e.source || ''),
              target: String(e.target || ''),
              relation: String(e.relation || '关联').slice(0, 10),
            }))
            .filter((e) => nodeIds.has(e.source) && nodeIds.has(e.target) && e.source !== e.target)
            .slice(0, 28);

          // Ensure live web findings appear in the dynamic constellation even if omitted by the model
          const qNode = nodes.find((n) => n.type === 'query') || nodes[0];
          if (qNode && liveWebItems.length > 0 && !nodes.some((n) => n.type === 'web')) {
            liveWebItems.slice(0, 2).forEach((w, idx) => {
              const wid = `live_w_${idx}`;
              nodes.push({
                id: wid,
                label: w.title.slice(0, 12),
                type: 'web',
                weight: Math.min(92, Math.max(62, w.relevanceScore)),
                detail: `[${w.sourceLabel}] ${w.snippet.slice(0, 160)}`,
                url: w.url,
              });
              edges.push({ source: qNode.id, target: wid, relation: '实时新知' });
            });
          }

          const rawSteps = Array.isArray(parsed.reasoningSteps) ? (parsed.reasoningSteps as Record<string, unknown>[]) : [];
          const reasoningSteps: ReasoningStep[] = rawSteps.slice(0, 6).map((s, idx) => ({
            step: Number(s.step) || idx + 1,
            title: String(s.title || `推演步骤 ${idx + 1}`),
            thought: String(s.thought || ''),
            evidenceSource: String(s.evidenceSource || '多源实时数据'),
          }));

          const validCats = new Set(['机会', '盲区', '趋势', '避坑', '跨界']);
          const rawInsights = Array.isArray(parsed.insights) ? (parsed.insights as Record<string, unknown>[]) : [];
          const insights: ReasoningInsight[] = rawInsights.slice(0, 6).map((ins) => ({
            title: String(ins.title || '核心发现'),
            category: (validCats.has(String(ins.category)) ? String(ins.category) : '机会') as ReasoningInsight['category'],
            confidence: Math.min(99, Math.max(40, Math.round(Number(ins.confidence) || 78))),
            detail: String(ins.detail || ''),
            evidence: String(ins.evidence || '实时空间与联网信号'),
          }));

          const validDiff = new Set(['低', '中', '高']);
          const rawDomains = Array.isArray(parsed.unexploredDomains) ? (parsed.unexploredDomains as Record<string, unknown>[]) : [];
          const unexploredDomains: UnexploredDomain[] = rawDomains.slice(0, 4).map((d) => ({
            name: String(d.name || '新兴切入域'),
            whyNew: String(d.whyNew || ''),
            entryPath: String(d.entryPath || ''),
            valuePotential: String(d.valuePotential || ''),
            difficulty: (validDiff.has(String(d.difficulty)) ? String(d.difficulty) : '中') as UnexploredDomain['difficulty'],
            relatedPoiNames: Array.isArray(d.relatedPoiNames) ? d.relatedPoiNames.map((x) => String(x)).slice(0, 4) : [],
          }));

          const validHorizons = new Set(['今天', '本周', '本月']);
          const rawPlan = Array.isArray(parsed.actionPlan) ? (parsed.actionPlan as Record<string, unknown>[]) : [];
          const actionPlan: ActionPlanItem[] = rawPlan.slice(0, 5).map((a, idx) => ({
            step: Number(a.step) || idx + 1,
            horizon: (validHorizons.has(String(a.horizon)) ? String(a.horizon) : '本周') as ActionPlanItem['horizon'],
            action: String(a.action || ''),
            expectedOutcome: String(a.expectedOutcome || ''),
            metric: String(a.metric || '形成可复盘记录'),
          }));

          const followUpQueries = Array.isArray(parsed.followUpQueries)
            ? parsed.followUpQueries.map((q) => String(q).trim()).filter(Boolean).slice(0, 4)
            : synthesis.followUpQueries;

          synthesis = {
            headline: String(parsed.headline || synthesis.headline),
            executiveSummary: String(parsed.executiveSummary || synthesis.executiveSummary),
            rawReasoningContent: rawReasoningContent || synthesis.rawReasoningContent,
            reasoningSteps: reasoningSteps.length ? reasoningSteps : synthesis.reasoningSteps,
            knowledgeGraph: nodes.length >= 3 ? { nodes, edges } : synthesis.knowledgeGraph,
            insights: insights.length ? insights : synthesis.insights,
            unexploredDomains: unexploredDomains.length ? unexploredDomains : synthesis.unexploredDomains,
            actionPlan: actionPlan.length ? actionPlan : synthesis.actionPlan,
            followUpQueries: followUpQueries.length ? followUpQueries : synthesis.followUpQueries,
          };
        } else {
          console.warn(
            `[reasoning] brain returned unparsable content (finish_reason=${data.choices?.[0]?.finish_reason ?? 'n/a'}, completion_tokens=${data.usage?.completion_tokens ?? 0}), using grounded fallback`,
          );
        }
      } else {
        const errText = await resp.text().catch(() => '');
        console.warn(`[reasoning] brain HTTP ${resp.status}:`, errText.slice(0, 220));
      }
    } catch (err) {
      console.warn('[reasoning] brain call failed, using grounded fallback:', err instanceof Error ? err.message : err);
    }
  }

  const latencyMs = Date.now() - startedAt;

  // Compute deeper statistical & quadrant analytics
  const fullEcosystem = [
    ...commercial.ecosystemComposition,
    { label: '同类供给', count: commercial.competitorCount, role: '当前直接竞争供给样本' },
  ];
  const ecoTotal = fullEcosystem.reduce((sum, e) => sum + e.count, 0) || 1;
  const hhi = fullEcosystem.reduce((sum, e) => {
    const share = e.count / ecoTotal;
    return sum + share * share;
  }, 0);
  const maxDiversityHhi = 1 / Math.max(2, fullEcosystem.length);
  const diversityIndex = Math.min(99, Math.max(12, Math.round(((1 - hhi) / (1 - maxDiversityHhi)) * 100)));

  const ratings = combinedPois.map((p) => p.rating).filter((r) => Number.isFinite(r) && r > 0);
  const meanRating = ratings.length ? ratings.reduce((a, b) => a + b, 0) / ratings.length : commercial.avgRating;
  const ratingVariance = ratings.length
    ? ratings.reduce((acc, r) => acc + (r - meanRating) ** 2, 0) / ratings.length
    : 0;
  const ratingStdDev = Number(Math.sqrt(ratingVariance).toFixed(2));
  const highRatedSharePct = ratings.length
    ? Math.round((ratings.filter((r) => r >= 4.6).length / ratings.length) * 100)
    : 0;

  const avgBlind = radarMetrics.length
    ? radarMetrics.reduce((s, d) => s + d.blindSpotScore, 0) / radarMetrics.length
    : 70;
  const webFreshBoost = webSearchRes ? webSearchRes.metrics.freshRatioPct * 0.25 : 0;
  const informationGapIndex = Math.min(
    99,
    Math.max(25, Math.round(avgBlind * 0.55 + (100 - commercial.saturationIndex) * 0.25 + webFreshBoost)),
  );

  const quadrantPoints: Array<{
    label: string;
    kind: 'domain' | 'poi';
    saturationX: number;
    vitalityY: number;
    size: number;
    quadrant: '蓝海优选' | '热门高潜' | '小众待育' | '红海预警';
  }> = [];
  const maxDomCount = Math.max(1, ...radarMetrics.map((d) => d.poiCount));
  for (const d of radarMetrics) {
    const satX = Math.min(96, Math.max(8, Math.round((d.poiCount / maxDomCount) * 78 + (100 - d.blindSpotScore) * 0.2)));
    const vitY = Math.min(96, Math.max(12, Math.round(d.blindSpotScore * 0.85 + 10)));
    quadrantPoints.push({
      label: d.name.split(/[与及和·/]/)[0].slice(0, 6),
      kind: 'domain',
      saturationX: satX,
      vitalityY: vitY,
      size: Math.max(8, Math.min(18, 8 + Math.round(d.poiCount / 2))),
      quadrant: satX <= 50 && vitY >= 55 ? '蓝海优选' : satX > 50 && vitY >= 55 ? '热门高潜' : satX <= 50 ? '小众待育' : '红海预警',
    });
  }
  for (const p of combinedPois.slice(0, 5)) {
    const satX = p.noveltyLevel === 'hidden_gem' ? 24 + (p.name.length % 18) : 56 + (p.name.length % 28);
    const vitY = Math.min(96, Math.max(28, Math.round((p.rating || 4.3) * 18)));
    quadrantPoints.push({
      label: p.name.slice(0, 6),
      kind: 'poi',
      saturationX: satX,
      vitalityY: vitY,
      size: 7,
      quadrant: satX <= 50 && vitY >= 55 ? '蓝海优选' : satX > 50 && vitY >= 55 ? '热门高潜' : satX <= 50 ? '小众待育' : '红海预警',
    });
  }

  const result: ReasoningResult = {
    query,
    city,
    radius,
    mode,
    modelUsed: brainActive ? modelUsed : '空间聚合引擎',
    brainActive,
    latencyMs,
    tokenUsage: { promptTokens, completionTokens, reasoningTokens },
    generatedAt: new Date().toISOString(),
    headline: synthesis.headline,
    executiveSummary: synthesis.executiveSummary,
    rawReasoningContent: synthesis.rawReasoningContent,
    reasoningSteps: synthesis.reasoningSteps,
    knowledgeGraph: synthesis.knowledgeGraph,
    insights: synthesis.insights,
    unexploredDomains: synthesis.unexploredDomains,
    actionPlan: synthesis.actionPlan,
    followUpQueries: synthesis.followUpQueries,
    charts: {
      radarDomains: radarMetrics,
      ecosystem: fullEcosystem,
      priceBands: commercial.priceDistribution,
      ratingBuckets: commercial.ratingDistribution,
      kpis: {
        opportunityScore: commercial.opportunityScore,
        opportunityGrade: commercial.opportunityGrade,
        saturationIndex: commercial.saturationIndex,
        qualityGapIndex: commercial.qualityGapIndex,
        catchmentVitalityIndex: commercial.catchmentVitalityIndex,
        competitorCount: commercial.competitorCount,
        avgRating: commercial.avgRating,
        avgCost: commercial.avgCost,
        recommendedPriceBand: commercial.recommendedPriceBand,
      },
      analytics: {
        diversityIndex,
        ratingStdDev,
        highRatedSharePct,
        informationGapIndex,
        opportunityQuadrant: quadrantPoints,
        webMetrics: webSearchRes?.metrics,
      },
    },
    sources: {
      weather: { text: wText, temperature: wTemp, wind: wWind, outdoorTip },
      amapSource: commercial.source,
      pois: combinedPois.slice(0, 12).map((p) => ({
        id: p.id,
        name: p.name,
        address: p.address,
        lng: p.lng,
        lat: p.lat,
        domainLabel: p.domainLabel,
        rating: p.rating,
        cost: p.cost,
        noveltyLevel: p.noveltyLevel,
        reason: p.discoveryReason,
      })),
      intel: rankedIntel,
      webResults: liveWebItems,
      webEngines: liveWebEngines,
      activities: activities.map((a) => ({
        id: a.id,
        title: a.title,
        category: a.category,
        placeName: a.placeName,
        memberCount: a.memberCount,
        maxParticipants: a.capacity,
      })),
      momentCount: moments.length,
      extractedKeywords: plan.tokens,
    },
  };

  // Persist history for authenticated users
  if (input.userId && input.userId > 0) {
    try {
      const db = getDb();
      const info = db
        .prepare(
          `INSERT INTO reasoning_history (user_id, query, city, mode, headline, model_used, latency_ms, payload_json, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          input.userId,
          query,
          city,
          mode,
          result.headline,
          modelUsed,
          latencyMs,
          JSON.stringify(result),
          result.generatedAt
        );
      result.historyId = Number(info.lastInsertRowid);
    } catch (err) {
      console.warn('[reasoning] Failed to persist history:', err instanceof Error ? err.message : err);
    }
  }

  return result;
}

export function listReasoningHistory(userId: number, limit = 20): ReasoningHistoryItem[] {
  ensureReasoningSchema();
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT id, query, city, mode, headline, model_used, latency_ms, created_at
       FROM reasoning_history WHERE user_id = ? ORDER BY created_at DESC LIMIT ?`
    )
    .all(userId, Math.min(50, Math.max(1, limit))) as Array<{
      id: number;
      query: string;
      city: string;
      mode: string;
      headline: string;
      model_used: string;
      latency_ms: number;
      created_at: string;
    }>;
  return rows.map((r) => ({
    id: r.id,
    query: r.query,
    city: r.city,
    mode: r.mode,
    headline: r.headline,
    modelUsed: r.model_used,
    latencyMs: r.latency_ms,
    createdAt: r.created_at,
  }));
}

export function getReasoningHistoryById(userId: number, id: number): ReasoningResult | null {
  ensureReasoningSchema();
  const db = getDb();
  const row = db
    .prepare(`SELECT payload_json FROM reasoning_history WHERE id = ? AND user_id = ?`)
    .get(id, userId) as { payload_json: string } | undefined;
  if (!row) return null;
  try {
    return JSON.parse(row.payload_json) as ReasoningResult;
  } catch {
    return null;
  }
}

export function deleteReasoningHistory(userId: number, id: number): boolean {
  ensureReasoningSchema();
  const db = getDb();
  const res = db.prepare(`DELETE FROM reasoning_history WHERE id = ? AND user_id = ?`).run(id, userId);
  return res.changes > 0;
}
