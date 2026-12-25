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
import {
  appendAgentChatTurn,
  learnPreferencesFromMessage,
  listAgentChatHistory,
  searchKnowledgeBase,
  type AgentUserMemory,
  type KnowledgeHit,
} from './memoryStore.js';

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
  { tag: '阅读书店', searchTerms: ['独立书店', '图书馆', '书吧'] },
  { tag: '旅游', searchTerms: ['热门景点', '城市地标'] },
];

function extractPlaceKeyword(message: string): string {
  if (/看书|书店|阅读|书吧|自习|图书馆/.test(message)) return '独立书店';
  if (/咖啡|办公|手冲|下午茶|café|cafe/i.test(message)) return '独立咖啡馆';
  if (/展|美术馆|博物馆|画廊|艺术/.test(message)) return '美术馆';
  if (/公园|绿道|散步|露营|徒步|湖边|自然/.test(message)) return '城市公园';
  if (/运动|骑行|跑步|爬山|球/.test(message)) return '运动绿道';
  if (/动漫|二次元|谷子|手办/.test(message)) return '动漫周边';
  if (/摄影|拍照|胶片|日落/.test(message)) return '文化街区';
  if (/吃|美食|小吃|火锅|餐厅|饭|串串|甜品/.test(message)) return '特色美食';
  return message.replace(/推荐|杭州|上海|北京|成都|深圳|广州|两个|几个|哪里|有什么|适合|的地方|一下/g, '').trim().slice(0, 12) || '特色小店';
}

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
  if (/看书|书店|阅读|书吧|图书馆/.test(message)) interests.push('阅读书店');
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
  const userId = input.userId;
  const fallbackCity = input.city || '杭州';
  const mem: AgentUserMemory = userId === undefined ? {
    userId: 0,
    identity: '',
    preferredCities: [],
    favoriteTags: [],
    dislikedTags: [],
    budgetPref: '',
    pacePref: '',
    customNotes: [],
    updatedAt: new Date().toISOString(),
  } : learnPreferencesFromMessage(userId, input.message, fallbackCity);
  const history = userId === undefined ? [] : listAgentChatHistory(userId, 20);
  const needs = extractTravelNeeds(input.message, fallbackCity);
  const traces: AgentToolTrace[] = [];
  const warnings: string[] = userId === undefined ? ['访客对话不会保存历史或长期偏好，登录后可使用个人记忆。'] : [];

  const casualIntent = detectCasualIntent(input.message);
  if (casualIntent) {
    const reply = await buildCasualReply({
      intent: casualIntent,
      message: input.message,
      city: needs.city,
      mem,
      history,
    });
    const sourceTags = mem.favoriteTags.length || mem.customNotes.length ? ['长期记忆'] : [];
    if (userId !== undefined) {
      appendAgentChatTurn(userId, 'user', input.message, needs.city);
      appendAgentChatTurn(userId, 'assistant', reply, needs.city, sourceTags);
    }
    return {
      reply,
      toolTraces: traces,
      extractedNeeds: {
        city: needs.city,
        days: needs.days,
        budget: needs.budget,
        interests: mem.favoriteTags.length ? mem.favoriteTags : needs.interests,
        transport: needs.transport,
        wantPartners: needs.wantPartners,
      },
      matchedActivities: [],
      matchedPartners: [],
      warnings,
      memorySnapshot: mem,
      knowledgeSources: sourceTags,
    } as AgentChatResponse;
  }

  const isMemoryQuery = /记住|记得|我的偏好|我喜欢什么|我讨厌|我习惯/.test(input.message) && !/行程|玩\d*天|路线|规划/.test(input.message);
  const isTripPlanQuery = /行程|玩.{0,3}[天日]|路线|规划|攻略|两日|三日|一日游|安排/.test(input.message);

  if (isMemoryQuery || !isTripPlanQuery) {
    const kbHits = searchKnowledgeBase(input.message, needs.city, userId ?? 0);
    const weatherRes = await toolGetWeather({ city: needs.city }).catch(() => null);
    if (weatherRes) {
      traces.push({ tool: 'get_weather', input: { city: needs.city }, summary: weatherRes.summary, ok: weatherRes.ok });
    }
    const placeKw = extractPlaceKeyword(input.message);
    const poiSearch = await toolSearchPlaces({ keywords: placeKw, city: needs.city, limit: 4 }).catch(() => null);
    if (poiSearch) {
      traces.push({ tool: 'search_places', input: { keywords: placeKw, city: needs.city }, summary: poiSearch.summary, ok: poiSearch.ok });
    }

    const answer = await buildKnowledgeMemoryAnswer({
      message: input.message,
      city: needs.city,
      mem,
      history,
      kbHits,
      pois: poiSearch?.data ?? [],
      weatherSummary: weatherRes?.summary || '',
      isMemoryQuery,
    });

    const sourceTags: string[] = [...new Set(kbHits.map((h) => h.sourceType))];
    if (poiSearch?.data.length) sourceTags.unshift('实景地点');
    if (mem.favoriteTags.length || mem.customNotes.length) sourceTags.push('长期记忆');

    if (userId !== undefined) {
      appendAgentChatTurn(userId, 'user', input.message, needs.city);
      appendAgentChatTurn(userId, 'assistant', answer, needs.city, sourceTags);
    }

    return {
      reply: answer,
      toolTraces: traces,
      extractedNeeds: {
        city: needs.city,
        days: needs.days,
        budget: needs.budget,
        interests: mem.favoriteTags.length ? mem.favoriteTags : needs.interests,
        transport: needs.transport,
        wantPartners: needs.wantPartners,
      },
      matchedActivities: [],
      matchedPartners: [],
      warnings,
      memorySnapshot: mem,
      knowledgeSources: sourceTags,
    } as AgentChatResponse;
  }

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
    viewerUserId: userId ?? 0,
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
    viewerUserId: userId ?? 0,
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
  lines.push(`已为你融合实时空间与同城数据，规划「${tripTitle}」（${needs.relaxedPace ? '轻松慢节奏' : '均衡探索'}）：`);
  if (weatherRes.ok && weatherRes.data) {
    lines.push(`• 目的地天气：${weatherRes.data.city} ${weatherRes.data.weather} ${weatherRes.data.temperature}°C`);
  }
  lines.push(`• 交通方式：${needs.transport === 'transit' ? '公共交通' : needs.transport === 'walking' ? '步行漫游' : needs.transport === 'bicycling' ? '骑行' : '驾车'}（${routeSummary}）`);
  lines.push(`• 预算估算依据：${budgetRes.data.basis}`);

  if (stops.length > 0) {
    lines.push('\n每日真实地点安排（均来自实景检索，可编辑保存）：');
    for (let d = 1; d <= needs.days; d++) {
      const dayStops = stops.filter((s) => s.dayIndex === d);
      if (dayStops.length === 0) continue;
      lines.push(`Day ${d}：${dayStops.map((s) => `${s.name}（约¥${s.estimatedCost}）`).join(' → ')}`);
    }
  }

  if (matchedActivities.length > 0) {
    lines.push(`\n${needs.city}可报名同频活动（来自站内真实活动库）：`);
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
  const brain = resolveBrainConfig(getConfig());
  if (brain) {
    try {
      const polished = await polishWithLlm(brain, input.message, finalReply);
      if (polished) finalReply = polished;
    } catch {
      // Keep deterministic grounded reply
    }
  }

  const knowledgeSources = ['实景地点', '路线测算', ...(userId === undefined ? [] : ['长期记忆'])];
  if (userId !== undefined) {
    appendAgentChatTurn(userId, 'user', input.message, needs.city);
    appendAgentChatTurn(userId, 'assistant', finalReply, needs.city, knowledgeSources);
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
    memorySnapshot: mem,
    knowledgeSources,
  } as AgentChatResponse;
}

function resolveBrainConfig(cfg: ReturnType<typeof getConfig>): { apiKey: string; baseUrl: string; model: string } | null {
  if (cfg.llmApiKey) {
    return {
      apiKey: cfg.llmApiKey,
      baseUrl: cfg.llmBaseUrl.replace(/\/$/, ''),
      model: cfg.llmModel,
    };
  }
  if (cfg.deepseekApiKey) {
    return {
      apiKey: cfg.deepseekApiKey,
      baseUrl: cfg.deepseekBaseUrl.replace(/\/$/, ''),
      model: cfg.deepseekModel,
    };
  }
  return null;
}

type CasualIntent = 'greeting' | 'identity' | 'thanks' | 'goodbye' | 'mood';

function detectCasualIntent(raw: string): CasualIntent | null {
  const msg = raw.trim().toLowerCase();
  if (!msg || msg.length > 32) return null;
  if (/行程|路线|规划|攻略|推荐|咖啡|美食|景点|天气|活动|记住|记得|喜欢|讨厌|习惯|预算/.test(msg)) {
    return null;
  }
  if (/^(你好|您好|嗨|哈喽|hello|hi|hey|早|早安|早上好|中午好|下午好|晚上好|在吗|在不在|有人吗|喂)[呀啊哦吗呢!！。.~～?？]*$/.test(msg)) {
    return 'greeting';
  }
  if (/(你是谁|你叫什么|你叫啥|你能做什么|你会什么|你能帮我做什么|可以帮我做什么|你可以干嘛|怎么用|介绍一下自己|介绍一下你)/.test(msg)) {
    return 'identity';
  }
  if (/^(谢谢|谢啦|感谢|多谢|辛苦了|太好了|真不错|不错|挺好的|很棒|赞|好的|好哒|行|没问题|嗯嗯|收到)[呀啊哦呢!！。.~～]*$/.test(msg)) {
    return 'thanks';
  }
  if (/^(拜拜|再见|晚安|回头见|下次聊|bye)[呀啊哦呢!！。.~～]*$/.test(msg)) {
    return 'goodbye';
  }
  if (/^(你怎么样|今天怎么样|好无聊|无聊|好累|有点累|开心|心情不错)[呀啊哦呢吗?？!！。.]*$/.test(msg)) {
    return 'mood';
  }
  return null;
}

async function buildCasualReply(ctx: {
  intent: CasualIntent;
  message: string;
  city: string;
  mem: AgentUserMemory;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
}): Promise<string> {
  const brain = resolveBrainConfig(getConfig());
  if (brain) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      const res = await fetch(`${brain.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${brain.apiKey}`,
        },
        body: JSON.stringify({
          model: brain.model,
          temperature: 0.7,
          messages: [
            {
              role: 'system',
              content: `你是栖境的城市探索伙伴「栖伴」。请用自然、温暖、像熟悉本地的朋友一样的口吻简短回复，不要罗列功能清单，不要使用方括号标题，也不要提模型、接口或底层供应商名称。当前城市：${ctx.city}。${ctx.mem.favoriteTags.length ? `你记得用户平时喜欢：${ctx.mem.favoriteTags.slice(0, 3).join('、')}。` : ''}`,
            },
            ...ctx.history.slice(-6).map((h) => ({ role: h.role, content: h.content })),
            { role: 'user', content: ctx.message },
          ],
        }),
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (res.ok) {
        const json = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
        const txt = json.choices?.[0]?.message?.content?.trim();
        if (txt) return txt;
      }
    } catch {
      // fall through to warm natural fallback
    }
  }

  const prefHint = ctx.mem.favoriteTags.length
    ? `我还记得你平时喜欢${ctx.mem.favoriteTags.slice(0, 2).join('和')}，`
    : '';

  switch (ctx.intent) {
    case 'greeting':
      return `你好呀，我在呢！${prefHint}今天在${ctx.city}想随便逛逛、找个安静的店坐坐，还是只是想找我聊聊天？`;
    case 'identity':
      return `我是栖境的本地向导「栖伴」呀。你可以把我当成一个熟悉${ctx.city}的朋友：想找安静的去处、看看最近有什么新鲜动态、或者想出门时帮你把路线顺好，直接跟我说就行。`;
    case 'thanks':
      return `不客气呀，能帮到你就很开心。后面想到什么去处或者想微调计划，随时喊我。`;
    case 'goodbye':
      return `好嘞，先去忙吧！下次想在${ctx.city}找点新意思，随时回来找我。`;
    case 'mood':
      return `我这边状态一直不错呀。要是觉得有点闷或累了，要不要出去透透气？我可以根据你现在的心情，帮你挑个不用赶路、舒服待着的地方。`;
  }
}

async function buildKnowledgeMemoryAnswer(ctx: {
  message: string;
  city: string;
  mem: AgentUserMemory;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  kbHits: KnowledgeHit[];
  pois: UnifiedPoi[];
  weatherSummary: string;
  isMemoryQuery: boolean;
}): Promise<string> {
  const memLines: string[] = [];
  if (ctx.mem.identity) memLines.push(`身份：${ctx.mem.identity}`);
  if (ctx.mem.favoriteTags.length) memLines.push(`偏好标签：${ctx.mem.favoriteTags.join('、')}`);
  if (ctx.mem.dislikedTags.length) memLines.push(`避雷/忌口：${ctx.mem.dislikedTags.join('、')}`);
  if (ctx.mem.budgetPref) memLines.push(`预算习惯：${ctx.mem.budgetPref}`);
  if (ctx.mem.pacePref) memLines.push(`节奏习惯：${ctx.mem.pacePref}`);
  if (ctx.mem.customNotes.length) memLines.push(`特别记住：${ctx.mem.customNotes.join('；')}`);

  const lines: string[] = [];
  if (ctx.isMemoryQuery) {
    if (ctx.mem.userId === 0) {
      return '访客模式不会保存偏好，登录后我就能一直记着你的习惯啦。';
    }
    lines.push('我记得你平时的这些习惯：');
    lines.push(memLines.length ? memLines.map((l) => `· ${l}`).join('\n') : '目前刚认识你，平时聊天时随口提一句你喜欢的店、预算或忌口，我就会慢慢记住。');
  } else {
    const introParts: string[] = [];
    if (ctx.weatherSummary) introParts.push(`今天${ctx.weatherSummary}`);
    if (ctx.mem.favoriteTags.length) introParts.push(`照着你平时偏爱的${ctx.mem.favoriteTags.slice(0, 2).join('、')}`);
    if (introParts.length) {
      lines.push(`${introParts.join('，')}，帮你挑了几个挺合适的去处：`);
    }
    if (ctx.pois.length) {
      for (const p of ctx.pois.slice(0, 4)) {
        lines.push(`· ${p.name}（${p.adname || ctx.city} · ${p.address}${p.rating ? ` · ${p.rating.toFixed(1)}分` : ''}）`);
      }
    }
    if (ctx.kbHits.length) {
      lines.push('');
      lines.push('顺便看到几条相关的本地参考：');
      for (const h of ctx.kbHits.slice(0, 3)) {
        lines.push(`· ${h.title}：${h.snippet}`);
      }
    }
    if (!ctx.kbHits.length && !ctx.pois.length) {
      lines.push(`关于「${ctx.message}」，我可以帮你找${ctx.city}的真实店铺、算出行耗时、翻最近的新鲜动态，或者帮你把路线顺好。想先看哪一块？`);
    }
  }

  const draft = lines.join('\n');
  const brain = resolveBrainConfig(getConfig());
  if (brain) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 9000);
      const res = await fetch(`${brain.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${brain.apiKey}`,
        },
        body: JSON.stringify({
          model: brain.model,
          temperature: 0.5,
          messages: [
            {
              role: 'system',
              content: `你是栖境的本地探索伙伴「栖伴」。请把查到的天气、偏好和真实地点自然融进你的回复里，像熟悉${ctx.city}的朋友那样简洁自然地聊天。不要使用方括号标题（如【知识库】、【推荐点位】），不要说“我查了知识库/API/高德”，也绝对不要编造参考资料里没有的店铺或地址。\n用户偏好：\n${memLines.join('\n') || '暂无'}`,
            },
            ...ctx.history.slice(-12).map((h) => ({ role: h.role, content: h.content })),
            {
              role: 'user',
              content: `问题：${ctx.message}\n\n可用参考资料：\n${draft}`,
            },
          ],
        }),
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (res.ok) {
        const json = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
        const txt = json.choices?.[0]?.message?.content?.trim();
        if (txt) return txt;
      }
    } catch {
      // fallback to natural grounded draft
    }
  }
  return draft;
}

async function polishWithLlm(
  brain: { apiKey: string; baseUrl: string; model: string },
  userQuery: string,
  groundedDraft: string
): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const res = await fetch(`${brain.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${brain.apiKey}`,
      },
      body: JSON.stringify({
        model: brain.model,
        temperature: 0.35,
        messages: [
          {
            role: 'system',
            content:
              '你是栖境的本地探索伙伴「栖伴」。请把以下行程建议润色得自然亲切，不要提工具名、API、知识库或供应商名称，绝对禁止新增任何未在草稿中出现的景点、商家、活动或价格数字。',
          },
          {
            role: 'user',
            content: `用户需求：${userQuery}\n\n真实参考草稿：\n${groundedDraft}`,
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
