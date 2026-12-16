import { getConfig } from '../config.js';
import type {
  ActivityRecord,
  AgentChatResponse,
  AgentToolTrace,
  PartnerRecommendation,
  TripStopRecord,
  UnifiedPoi,
} from '../types.js';
import {
  toolEstimateBudget,
  toolGetWeather,
  toolPlanRoute,
  toolRecommendPartners,
  toolSearchActivities,
  toolSearchPlaces,
} from './tools.js';

interface ExtractedNeeds {
  city: string;
  days: number;
  budget: number | null;
  interests: string[];
  transport: 'walking' | 'bicycling' | 'driving' | 'transit';
  wantPartners: boolean;
  relaxedPace: boolean;
}

const SUPPORTED_CITIES = ['杭州', '上海', '成都', '北京', '南京', '广州', '深圳', '苏州', '西安', '重庆'];

const INTEREST_KEYWORDS: Array<{ tag: string; searchTerms: string[] }> = [
  { tag: '美食', searchTerms: ['特色美食', '小吃街', '网红餐厅'] },
  { tag: '动漫', searchTerms: ['动漫周边', '二次元谷子店', '书店'] },
  { tag: '摄影', searchTerms: ['摄影打卡地', '风景名胜', '文化街区'] },
  { tag: '咖啡社交', searchTerms: ['独立咖啡馆', '手冲咖啡'] },
  { tag: '看展', searchTerms: ['美术馆', '博物馆', '艺术空间'] },
  { tag: '运动', searchTerms: ['公园绿道', '骑行道', '运动馆'] },
  { tag: '旅游', searchTerms: ['热门景点', '城市地标'] },
];

export function extractTravelNeeds(message: string, fallbackCity = '杭州'): ExtractedNeeds {
  const city = SUPPORTED_CITIES.find((c) => message.includes(c)) ?? fallbackCity;

  let days = 2;
  const dayMatch = message.match(/(\d+)\s*[天日]/);
  if (dayMatch) {
    days = Math.min(7, Math.max(1, Number(dayMatch[1])));
  } else if (/两天|2天|两日|周末/.test(message)) {
    days = 2;
  } else if (/三天|3天|三日/.test(message)) {
    days = 3;
  } else if (/一天|1天|一日|今晚|今天/.test(message)) {
    days = 1;
  }

  let budget: number | null = null;
  const budgetMatch = message.match(/(?:预算|花费|大概|大约)?\s*(\d{2,5})\s*(?:元|块|rmb|RMB)?/);
  if (budgetMatch && (message.includes('预算') || message.includes('元') || message.includes('块'))) {
    budget = Number(budgetMatch[1]);
  }

  const interests: string[] = [];
  if (/美食|吃|小吃|餐厅|火锅|串串|饭搭子/.test(message)) interests.push('美食');
  if (/动漫|二次元|谷子|手办|漫展/.test(message)) interests.push('动漫');
  if (/摄影|拍照|胶片|机位|日落/.test(message)) interests.push('摄影');
  if (/咖啡|手冲|下午茶|café|cafe/i.test(message)) interests.push('咖啡社交');
  if (/看展|美术馆|博物馆|艺术|画廊/.test(message)) interests.push('看展');
  if (/运动|徒步|骑行|跑步|爬山/.test(message)) interests.push('运动');
  if (interests.length === 0) interests.push('旅游', '咖啡社交', '摄影');

  let transport: ExtractedNeeds['transport'] = 'transit';
  if (/步行|走路|citywalk|漫步/i.test(message)) transport = 'walking';
  else if (/骑行|单车|自行车/.test(message)) transport = 'bicycling';
  else if (/开车|自驾|打车|驾车/.test(message)) transport = 'driving';

  const wantPartners = /搭子|朋友|伙伴|志同道合|认识|一起|组局|拼/.test(message);
  const relaxedPace = /不要太赶|慢节奏|轻松|休闲|慢慢/.test(message);

  return { city, days, budget, interests, transport, wantPartners, relaxedPace };
}

export async function runCityMateAgent(input: {
  message: string;
  city?: string;
  userId?: number;
}): Promise<AgentChatResponse> {
  const userId = input.userId ?? 0;
  const needs = extractTravelNeeds(input.message, input.city || '杭州');
  const traces: AgentToolTrace[] = [];
  const warnings: string[] = [];

  // 1. Weather check
  const weatherRes = await toolGetWeather({ city: needs.city });
  traces.push({
    tool: 'get_weather',
    input: { city: needs.city },
    summary: weatherRes.summary,
    ok: weatherRes.ok,
  });

  // 2. Search real POIs per interest and pick round-robin so every interest is represented
  const poisByInterest: UnifiedPoi[][] = [];
  const seenPoiIds = new Set<string>();
  const stopsPerDay = needs.relaxedPace ? 2 : 3;
  const targetTotalStops = Math.min(8, needs.days * stopsPerDay);

  for (const tag of needs.interests.slice(0, 3)) {
    const mapping = INTEREST_KEYWORDS.find((k) => k.tag === tag);
    const term = mapping?.searchTerms[0] ?? tag;
    const res = await toolSearchPlaces({ keywords: term, city: needs.city, limit: 4 });
    traces.push({
      tool: 'search_places',
      input: { keywords: term, city: needs.city },
      summary: res.summary,
      ok: res.ok,
    });
    const list: UnifiedPoi[] = [];
    for (const p of res.data) {
      if (!seenPoiIds.has(p.id)) {
        seenPoiIds.add(p.id);
        list.push(p);
      }
    }
    if (list.length > 0) poisByInterest.push(list);
  }

  const candidatePois: UnifiedPoi[] = [];
  let round = 0;
  while (candidatePois.length < targetTotalStops && poisByInterest.some((arr) => round < arr.length)) {
    for (const arr of poisByInterest) {
      if (round < arr.length && candidatePois.length < targetTotalStops) {
        candidatePois.push(arr[round]);
      }
    }
    round++;
  }

  // Build day-by-day stops from real POIs only
  const selectedPois = candidatePois.slice(0, targetTotalStops);
  if (selectedPois.length === 0) {
    warnings.push(`未在 ${needs.city} 检索到足够真实地点，请尝试更换关键词或检查高德 API 配置。`);
  }

  const stops: Omit<TripStopRecord, 'id' | 'tripId'>[] = selectedPois.map((poi, idx) => {
    const dayIndex = Math.floor(idx / stopsPerDay) + 1;
    const orderIndex = (idx % stopsPerDay) + 1;
    const estCost = poi.cost ?? (poi.domain === 'night_flavor' ? 65 : poi.domain === 'coffee_third_space' ? 42 : 35);
    return {
      dayIndex,
      orderIndex,
      poiId: poi.id,
      name: poi.name,
      address: poi.address || poi.adname || needs.city,
      category: poi.domainLabel,
      lng: poi.lng,
      lat: poi.lat,
      estimatedCost: estCost,
      durationMinutes: needs.relaxedPace ? 120 : 90,
      note: poi.discoveryReason || `${poi.domainLabel} · 评分 ${poi.rating.toFixed(1)}`,
      source: poi.source === 'amap' ? 'amap' : 'db',
    };
  });

  // 3. Plan route between first two stops via Amap
  let routeSummary = '暂无跨点路线数据';
  if (stops.length >= 2) {
    const routeRes = await toolPlanRoute({
      origin: { lng: stops[0].lng, lat: stops[0].lat },
      destination: { lng: stops[1].lng, lat: stops[1].lat },
      mode: needs.transport,
      city: needs.city,
    });
    traces.push({
      tool: 'plan_route',
      input: {
        origin: stops[0].name,
        destination: stops[1].name,
        mode: needs.transport,
      },
      summary: routeRes.summary,
      ok: routeRes.ok,
    });
    routeSummary = `${stops[0].name} → ${stops[1].name}：${routeRes.summary}`;
  }

  // 4. Search matching CityMate platform activities
  const actRes = toolSearchActivities({
    city: needs.city,
    viewerUserId: userId,
  });
  const matchedActivities: ActivityRecord[] = actRes.data.slice(0, 4);
  traces.push({
    tool: 'search_activities',
    input: { city: needs.city },
    summary: actRes.summary,
    ok: actRes.ok,
  });

  // 5. Recommend travel partners
  const partnerRes = toolRecommendPartners({
    viewerUserId: userId,
    city: needs.city,
    interest: needs.interests[0],
  });
  const matchedPartners: PartnerRecommendation[] = partnerRes.data.slice(0, 3);
  traces.push({
    tool: 'recommend_partners',
    input: { city: needs.city, interest: needs.interests[0] },
    summary: partnerRes.summary,
    ok: partnerRes.ok,
  });

  // 6. Estimate budget explicitly
  const budgetRes = toolEstimateBudget({
    stops: stops.map((s) => ({ name: s.name, estimatedCost: s.estimatedCost, category: s.category })),
    days: needs.days,
    transportMode: needs.transport,
    targetBudget: needs.budget,
  });
  traces.push({
    tool: 'estimate_budget',
    input: { days: needs.days, targetBudget: needs.budget, stopsCount: stops.length },
    summary: budgetRes.summary,
    ok: budgetRes.ok,
  });

  if (needs.budget && !budgetRes.data.withinBudget) {
    warnings.push(`当前估算费用 ¥${budgetRes.data.total} 略高于目标预算 ¥${needs.budget}，可在保存后编辑删减部分付费站点。`);
  }

  const tripTitle = `${needs.city}${needs.days}日 · ${needs.interests.slice(0, 2).join('与')}同频漫游`;

  // Build grounded reply (clean plain text without raw ** asterisks)
  const lines: string[] = [];
  lines.push(`已为你调用高德地图与 CityMate 平台数据，规划「${tripTitle}」（${needs.relaxedPace ? '轻松慢节奏' : '均衡探索'}）：`);
  if (weatherRes.ok && weatherRes.data) {
    lines.push(`• 目的地天气：${weatherRes.data.city} ${weatherRes.data.weather} ${weatherRes.data.temperature}°C`);
  }
  lines.push(`• 交通方式：${needs.transport === 'transit' ? '公共交通' : needs.transport === 'walking' ? '步行漫游' : needs.transport === 'bicycling' ? '骑行' : '驾车'}（${routeSummary}）`);
  lines.push(`• 预算估算依据：${budgetRes.data.basis}`);

  if (stops.length > 0) {
    lines.push('\n每日真实地点安排（均来自高德 POI 检索，可编辑保存）：');
    for (let d = 1; d <= needs.days; d++) {
      const dayStops = stops.filter((s) => s.dayIndex === d);
      if (dayStops.length === 0) continue;
      lines.push(`Day ${d}：${dayStops.map((s) => `${s.name}（约¥${s.estimatedCost}）`).join(' → ')}`);
    }
  }

  if (matchedActivities.length > 0) {
    lines.push(`\n${needs.city}可报名同频活动（来自 CityMate 真实活动库）：`);
    for (const a of matchedActivities.slice(0, 2)) {
      lines.push(`• 「${a.title}」@${a.placeName}（${a.memberCount}/${a.capacity}人 · 人均¥${a.budgetPerPerson}）`);
    }
  }

  if (matchedPartners.length > 0 && (needs.wantPartners || matchedPartners.length > 0)) {
    lines.push(`\n同频旅行搭子推荐：`);
    for (const p of matchedPartners.slice(0, 2)) {
      lines.push(`• ${p.user.displayName}（匹配度 ${p.score}% · 兴趣：${p.user.interests.slice(0, 3).join('、')}）`);
    }
  }

  let finalReply = lines.join('\n');

  // Optional LLM polish ONLY over verified facts
  const cfg = getConfig();
  if (cfg.llmApiKey) {
    try {
      const polished = await polishWithLlm(cfg, input.message, finalReply);
      if (polished) finalReply = polished;
    } catch {
      // Keep deterministic grounded reply
    }
  }

  return {
    reply: finalReply,
    toolTraces: traces,
    extractedNeeds: {
      city: needs.city,
      days: needs.days,
      budget: needs.budget,
      interests: needs.interests,
      transport: needs.transport,
      wantPartners: needs.wantPartners,
    },
    suggestedTrip: {
      title: tripTitle,
      city: needs.city,
      budget: needs.budget ?? budgetRes.data.total,
      estimatedTotalCost: budgetRes.data.total,
      budgetBasis: budgetRes.data.basis,
      transportMode: needs.transport,
      stops,
      routeSummary,
    },
    matchedActivities,
    matchedPartners,
    warnings,
  };
}

async function polishWithLlm(
  cfg: ReturnType<typeof getConfig>,
  userQuery: string,
  groundedDraft: string
): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(`${cfg.llmBaseUrl.replace(/\/$/, '')}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cfg.llmApiKey}`,
      },
      body: JSON.stringify({
        model: cfg.llmModel,
        temperature: 0.3,
        messages: [
          {
            role: 'system',
            content:
              '你是 CityMate（城市同频）的 AI 旅行助手。请润色以下基于真实高德地图与平台数据库的行程建议，使其更亲切自然，但绝对禁止新增任何未在草稿中出现的景点、商家、活动或价格数字。',
          },
          {
            role: 'user',
            content: `用户需求：${userQuery}\n\n已核验的真实工具结果草稿：\n${groundedDraft}`,
          },
        ],
      }),
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    return json.choices?.[0]?.message?.content?.trim() || null;
  } finally {
    clearTimeout(timer);
  }
}
