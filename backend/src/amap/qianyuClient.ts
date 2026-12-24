import crypto from 'node:crypto';
import { getConfig, isQianyuEnabled } from '../config.js';
import {
  getCached,
  getQianyuTask,
  setCached,
  updateQianyuTask,
  upsertQianyuTask,
  type QianyuTaskRecord,
} from '../db.js';

export type QianyuToolName =
  | 'geo'
  | 'regeocode'
  | 'text_search'
  | 'direction'
  | 'ip_location'
  | 'personal_map'
  | 'schema_navi'
  | 'schema_take_taxi'
  | 'brand_search'
  | 'poi_category_stats'
  | 'poi_brand_stats'
  | 'grid_poi_category_stats'
  | 'grid_poi_brand_stats'
  | 'isochrone'
  | 'area_select'
  | 'grid_traffic_stats'
  | 'road_traffic_count'
  | 'stay_statistics'
  | 'crowd_set_count'
  | 'single_location_profile'
  | 'crowd_aggregate_profile'
  | 'crowd_batch_profile'
  | 'get_task_status'
  | 'get_task_result';

export interface QianyuCapabilityMeta {
  name: QianyuToolName;
  label: string;
  category: 'foundation' | 'spatial_stats' | 'async_bigdata' | 'task_control';
  billing: 'free' | 'credits';
  description: string;
}

/**
 * Complete catalog of all 24 tools exposed by the Qianyu Open Platform MCP server.
 * Used for capability introspection without ever leaking API credentials.
 */
export const QIANYU_CAPABILITIES: QianyuCapabilityMeta[] = [
  // Foundation & Deep-Links (8)
  { name: 'geo', label: '地理编码', category: 'foundation', billing: 'credits', description: '结构化地址转 GCJ-02 坐标' },
  { name: 'regeocode', label: '逆地理编码与 AOI', category: 'foundation', billing: 'credits', description: '单点或批量（≤10）坐标反解地址与商圈面' },
  { name: 'text_search', label: '关键词检索与消歧', category: 'foundation', billing: 'credits', description: '单查或批量（≤10组）POI 检索' },
  { name: 'direction', label: '四模式路径规划', category: 'foundation', billing: 'credits', description: '步行 / 骑行 / 公交 / 驾车路径与耗时' },
  { name: 'ip_location', label: 'IP 城市定位', category: 'foundation', billing: 'credits', description: '国内公网 IPv4 归属城市与行政区' },
  { name: 'personal_map', label: '可分享路线地图', category: 'foundation', billing: 'credits', description: '多点位与路线生成分享链接与二维码' },
  { name: 'schema_navi', label: '一键唤起导航', category: 'foundation', billing: 'free', description: '生成目的地导航 App 唤起链接' },
  { name: 'schema_take_taxi', label: '一键唤起打车', category: 'foundation', billing: 'free', description: '生成起终点打车 App 唤起链接' },
  // Sync Spatial & Brand Stats (5)
  { name: 'brand_search', label: '品牌编码检索', category: 'spatial_stats', billing: 'credits', description: '品牌名模糊查询标准编码，供统计联动' },
  { name: 'poi_category_stats', label: '围栏品类统计', category: 'spatial_stats', billing: 'credits', description: '圆形/多边形/GeoJSON 围栏内精准 POI 品类分布' },
  { name: 'poi_brand_stats', label: '围栏品牌统计', category: 'spatial_stats', billing: 'credits', description: '围栏内各品牌门店数量矩阵' },
  { name: 'grid_poi_category_stats', label: '网格品类热力统计', category: 'spatial_stats', billing: 'credits', description: '100m / 500m 网格内业态品类分布' },
  { name: 'grid_poi_brand_stats', label: '网格品牌热力统计', category: 'spatial_stats', billing: 'credits', description: '100m / 500m 网格内品牌分布密度' },
  // Async Spatio-Temporal & Crowd Big-Data (9)
  { name: 'isochrone', label: '多模式等时圈', category: 'async_bigdata', billing: 'credits', description: '6 种交通方式 × 1–60 分钟真实可达圈 GeoJSON' },
  { name: 'area_select', label: '公交线路圈选', category: 'async_bigdata', billing: 'credits', description: '公交线路缓冲区 GeoJSON 围栏生成' },
  { name: 'grid_traffic_stats', label: '网格客流与常驻', category: 'async_bigdata', billing: 'credits', description: '区域网格客流、常驻规模及工作日/节假日统计' },
  { name: 'road_traffic_count', label: '道路车流统计', category: 'async_bigdata', billing: 'credits', description: '指定范围每条道路按天车辆数与车次数' },
  { name: 'stay_statistics', label: 'POI 驻留人数', category: 'async_bigdata', billing: 'credits', description: '地点驻留人数（支持逐小时曲线与画像）' },
  { name: 'crowd_set_count', label: '人群集合交并差', category: 'async_bigdata', billing: 'credits', description: '多地点到访/驻留客群去重交并差计数' },
  { name: 'single_location_profile', label: '单地点客群画像', category: 'async_bigdata', billing: 'credits', description: '单地点到访规模、年龄/学历/消费力/常驻城市画像' },
  { name: 'crowd_aggregate_profile', label: '多地点聚合画像', category: 'async_bigdata', billing: 'credits', description: '1–200 个地点人群取并集去重整体画像' },
  { name: 'crowd_batch_profile', label: '多地点对比画像', category: 'async_bigdata', billing: 'credits', description: '5–40 个候选范围分别画像横向对比' },
  // Task Control (2)
  { name: 'get_task_status', label: '任务进度查询', category: 'task_control', billing: 'free', description: '按 taskId 查询异步任务排队/运行/完成状态' },
  { name: 'get_task_result', label: '任务结果读取', category: 'task_control', billing: 'free', description: '按 taskId 拉取结果或下载引用' },
];

export interface QianyuArea {
  location?: string;
  radius?: number;
  poiId?: string;
  polygon?: string;
  geojson?: Record<string, unknown>;
  adcode?: string;
  transportModeCode?: 1 | 2 | 3 | 4 | 5 | 6;
  travelTimeMinutes?: number;
  calculateMethod?: 1 | 2 | 3;
}

export interface QianyuCallResult<T = Record<string, unknown>> {
  ok: boolean;
  tool: QianyuToolName;
  data: T;
  requestId?: string;
  cached?: boolean;
}

let rpcSeq = 1;

function nextRequestId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${crypto.randomBytes(4).toString('hex')}`;
}

function getQianyuKey(): string {
  const cfg = getConfig();
  return (cfg.qianyuApiKey || cfg.amapWebKey || '').trim();
}

function roundCoord(val: number): number {
  return Number(val.toFixed(6));
}

function stableHash(input: unknown): string {
  return crypto.createHash('sha1').update(JSON.stringify(input)).digest('hex').slice(0, 16);
}

function extractMcpPayload<T>(raw: Record<string, unknown>): T {
  if (raw.error && typeof raw.error === 'object') {
    const err = raw.error as { message?: string; code?: number };
    throw new Error(`千舆平台错误 [${err.code ?? 'RPC'}]: ${err.message || '调用失败'}`);
  }
  const result = (raw.result && typeof raw.result === 'object' ? raw.result : raw) as {
    isError?: boolean;
    structuredContent?: unknown;
    content?: Array<{ type?: string; text?: string }>;
  };

  if (result.isError) {
    const text = result.content?.map((c) => c.text || '').join('\n').trim() || '上游返回错误';
    throw new Error(`千舆工具执行失败: ${text}`);
  }

  if (result.structuredContent !== undefined) {
    return result.structuredContent as T;
  }

  const firstText = result.content?.find((c) => c.type === 'text' && c.text)?.text;
  if (firstText) {
    try {
      return JSON.parse(firstText) as T;
    } catch {
      return { text: firstText } as T;
    }
  }
  return result as unknown as T;
}

function parseSseOrJson(rawText: string): Record<string, unknown> {
  const trimmed = rawText.trim();
  if (trimmed.startsWith('{')) {
    return JSON.parse(trimmed) as Record<string, unknown>;
  }
  // Handle SSE fallback (`data: {...}`)
  const lines = trimmed.split(/\r?\n/);
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i].trim();
    if (line.startsWith('data:')) {
      const jsonPart = line.slice(5).trim();
      if (jsonPart && jsonPart !== '[DONE]') {
        return JSON.parse(jsonPart) as Record<string, unknown>;
      }
    }
  }
  throw new Error('千舆平台返回了无法解析的响应格式');
}

/**
 * Low-level JSON-RPC 2.0 `tools/call` client for Qianyu MCP Server.
 * Never logs or exposes API keys. Supports SQLite caching for safe read/stat calls.
 */
export async function callQianyuTool<T = Record<string, unknown>>(
  tool: QianyuToolName,
  args: Record<string, unknown>,
  options?: { cacheTtlMs?: number; timeoutMs?: number; skipCache?: boolean }
): Promise<QianyuCallResult<T>> {
  const key = getQianyuKey();
  if (!key) {
    throw new Error('QIANYU_API_KEY / AMAP_WEB_KEY 未配置');
  }

  const cacheTtlMs = options?.cacheTtlMs ?? 0;
  const cacheKey = cacheTtlMs > 0 ? `qianyu:${tool}:${stableHash(args)}` : '';
  if (cacheKey && !options?.skipCache) {
    const cached = getCached<T>(cacheKey);
    if (cached !== null) {
      return { ok: true, tool, data: cached, cached: true };
    }
  }

  const { qianyuMcpUrl } = getConfig();
  const payload = {
    jsonrpc: '2.0',
    id: rpcSeq++,
    method: 'tools/call',
    params: {
      name: tool,
      arguments: args,
    },
  };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options?.timeoutMs ?? 25000);
  try {
    const res = await fetch(qianyuMcpUrl, {
      method: 'POST',
      headers: {
        key,
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    const text = await res.text();
    if (!res.ok) {
      throw new Error(`千舆平台 HTTP ${res.status}: ${text.slice(0, 200)}`);
    }
    const parsed = parseSseOrJson(text);
    const data = extractMcpPayload<T>(parsed);
    if (cacheKey && cacheTtlMs > 0) {
      setCached(cacheKey, data, cacheTtlMs);
    }
    return {
      ok: true,
      tool,
      data,
      requestId: typeof args.requestId === 'string' ? args.requestId : undefined,
      cached: false,
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Also supports direct Qianyu REST gateway calls (e.g. POST /lbs/geo) as an explicit helper.
 */
export async function callQianyuRest<T = Record<string, unknown>>(
  path: string,
  requestBody: Record<string, unknown>,
  timeoutMs = 15000
): Promise<T> {
  const key = getQianyuKey();
  if (!key) throw new Error('QIANYU_API_KEY / AMAP_WEB_KEY 未配置');
  const { qianyuRestBase } = getConfig();
  const url = `${qianyuRestBase.replace(/\/$/, '')}/${path.replace(/^\//, '')}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ request: requestBody }),
      signal: controller.signal,
    });
    const json = (await res.json()) as { code?: number; message?: string; data?: T };
    if (!res.ok || (typeof json.code === 'number' && json.code !== 0)) {
      throw new Error(`千舆 REST 错误 [${json.code ?? res.status}]: ${json.message || '请求失败'}`);
    }
    return (json.data ?? (json as unknown as T)) as T;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Probe Qianyu MCP server connectivity & tool count (free metadata request, does not deduct credits).
 */
export async function getQianyuStatus(): Promise<{
  enabled: boolean;
  connected: boolean;
  serverName: string;
  serverVersion: string;
  toolCount: number;
  tools: QianyuCapabilityMeta[];
  note: string;
}> {
  if (!isQianyuEnabled()) {
    return {
      enabled: false,
      connected: false,
      serverName: 'qianyu-platform',
      serverVersion: '',
      toolCount: QIANYU_CAPABILITIES.length,
      tools: QIANYU_CAPABILITIES,
      note: '尚未配置空间平台凭据',
    };
  }
  const cacheKey = 'qianyu:status:probe';
  const cached = getCached<{ connected: boolean; serverName: string; serverVersion: string; toolCount: number }>(cacheKey);
  if (cached) {
    return {
      enabled: true,
      ...cached,
      tools: QIANYU_CAPABILITIES,
      note: '已接入全部 24 项空间与客群分析能力（免费唤起直连，深度大数据按需触发防误扣）',
    };
  }
  try {
    const { qianyuMcpUrl } = getConfig();
    const res = await fetch(qianyuMcpUrl, {
      method: 'POST',
      headers: {
        key: getQianyuKey(),
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: rpcSeq++,
        method: 'tools/list',
        params: {},
      }),
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const parsed = parseSseOrJson(text) as { result?: { tools?: Array<{ name: string }> } };
    const count = parsed.result?.tools?.length ?? QIANYU_CAPABILITIES.length;
    const probe = { connected: true, serverName: 'qianyu-platform', serverVersion: '0.1.0', toolCount: count };
    setCached(cacheKey, probe, 1000 * 60 * 10);
    return {
      enabled: true,
      ...probe,
      tools: QIANYU_CAPABILITIES,
      note: '已接入全部 24 项空间与客群分析能力（免费唤起直连，深度大数据按需触发防误扣）',
    };
  } catch (err) {
    return {
      enabled: true,
      connected: false,
      serverName: 'qianyu-platform',
      serverVersion: '',
      toolCount: QIANYU_CAPABILITIES.length,
      tools: QIANYU_CAPABILITIES,
      note: err instanceof Error ? err.message : '连接探测失败',
    };
  }
}

// =========================================================================
// Group A: Foundation LBS & Free App Deep-Links (8 tools)
// =========================================================================

export async function qianyuGeo(address: string, city?: string, requestId?: string) {
  const args: Record<string, unknown> = { address };
  if (city) args.city = city;
  if (requestId) args.requestId = requestId;
  return callQianyuTool('geo', args, { cacheTtlMs: 1000 * 60 * 60 * 12 });
}

export async function qianyuRegeocode(params: {
  longitude?: number;
  latitude?: number;
  locations?: Array<{ longitude: number; latitude: number }>;
  withAoi?: boolean;
  requestId?: string;
}) {
  const args: Record<string, unknown> = {};
  if (Array.isArray(params.locations) && params.locations.length > 0) {
    args.locations = params.locations.slice(0, 10).map((p) => ({
      longitude: roundCoord(p.longitude),
      latitude: roundCoord(p.latitude),
    }));
  } else if (typeof params.longitude === 'number' && typeof params.latitude === 'number') {
    args.longitude = roundCoord(params.longitude);
    args.latitude = roundCoord(params.latitude);
  } else {
    throw new Error('请提供单点经纬度或批量坐标数组（最多10点）');
  }
  if (typeof params.withAoi === 'boolean') args.withAoi = params.withAoi;
  if (params.requestId) args.requestId = params.requestId;
  return callQianyuTool('regeocode', args, { cacheTtlMs: 1000 * 60 * 60 * 6 });
}

export async function qianyuTextSearch(params: {
  keywords?: string;
  city?: string;
  queries?: Array<{ keywords: string; city?: string }>;
  cityLimit?: boolean;
  extensions?: 'base' | 'all';
  page?: number;
  offset?: number;
  requestId?: string;
}) {
  const args: Record<string, unknown> = {};
  if (Array.isArray(params.queries) && params.queries.length > 0) {
    args.queries = params.queries.slice(0, 10);
  } else if (params.keywords) {
    args.keywords = params.keywords;
    if (params.city) args.city = params.city;
  } else {
    throw new Error('请提供 keywords 或批量 queries');
  }
  if (typeof params.cityLimit === 'boolean') args.cityLimit = params.cityLimit;
  if (params.extensions) args.extensions = params.extensions;
  if (params.page) args.page = params.page;
  if (params.offset) args.offset = params.offset;
  if (params.requestId) args.requestId = params.requestId;
  return callQianyuTool('text_search', args, { cacheTtlMs: 1000 * 60 * 20 });
}

export async function qianyuDirection(params: {
  mode: 'walking' | 'driving' | 'transit' | 'bicycling';
  origin: string;
  destination: string;
  city?: string;
  cityd?: string;
  requestId?: string;
}) {
  const args: Record<string, unknown> = {
    mode: params.mode,
    origin: params.origin,
    destination: params.destination,
  };
  if (params.city) args.city = params.city;
  if (params.cityd) args.cityd = params.cityd;
  if (params.requestId) args.requestId = params.requestId;
  return callQianyuTool('direction', args, { cacheTtlMs: 1000 * 60 * 15 });
}

export async function qianyuIpLocation(ip: string, requestId?: string) {
  const args: Record<string, unknown> = { ip };
  if (requestId) args.requestId = requestId;
  return callQianyuTool('ip_location', args, { cacheTtlMs: 1000 * 60 * 60 * 6 });
}

/** FREE: Generate native map App navigation deep-link */
export async function qianyuSchemaNavi(lon: number, lat: number, requestId?: string) {
  const args: Record<string, unknown> = { lon: roundCoord(lon), lat: roundCoord(lat) };
  if (requestId) args.requestId = requestId;
  return callQianyuTool<{ schemaUrl?: string }>('schema_navi', args, { cacheTtlMs: 1000 * 60 * 60 * 24 });
}

/** FREE: Generate ride-hailing deep-link */
export async function qianyuSchemaTakeTaxi(params: {
  dlon: number;
  dlat: number;
  dname: string;
  slon?: number;
  slat?: number;
  sname?: string;
  requestId?: string;
}) {
  const args: Record<string, unknown> = {
    dlon: roundCoord(params.dlon),
    dlat: roundCoord(params.dlat),
    dname: params.dname,
  };
  if (typeof params.slon === 'number' && typeof params.slat === 'number') {
    args.slon = roundCoord(params.slon);
    args.slat = roundCoord(params.slat);
    if (params.sname) args.sname = params.sname;
  }
  if (params.requestId) args.requestId = params.requestId;
  return callQianyuTool<{ schemaUrl?: string }>('schema_take_taxi', args, { cacheTtlMs: 1000 * 60 * 60 * 6 });
}

export async function qianyuPersonalMap(params: {
  orgName: string;
  lineList: Array<{
    title: string;
    pointInfoList: Array<{ name: string; lon: number; lat: number; poiId: string }>;
  }>;
  sceneType?: number;
  requestId?: string;
}) {
  const args: Record<string, unknown> = {
    orgName: params.orgName.slice(0, 256),
    lineList: params.lineList.slice(0, 20).map((line) => ({
      title: line.title,
      pointInfoList: line.pointInfoList.slice(0, 16).map((pt) => ({
        name: pt.name,
        lon: roundCoord(pt.lon),
        lat: roundCoord(pt.lat),
        poiId: pt.poiId,
      })),
    })),
    requestId: params.requestId || nextRequestId('pmap'),
  };
  if (typeof params.sceneType === 'number') args.sceneType = params.sceneType;
  return callQianyuTool('personal_map', args, { cacheTtlMs: 1000 * 60 * 60 });
}

// =========================================================================
// Group B: Sync Spatial & Brand Analytics (5 tools)
// =========================================================================

export async function qianyuBrandSearch(brandNames: string, requestId?: string) {
  return callQianyuTool(
    'brand_search',
    {
      request: { brandNames },
      requestId: requestId || nextRequestId('brand'),
    },
    { cacheTtlMs: 1000 * 60 * 60 * 24 }
  );
}

export async function qianyuPoiCategoryStats(
  request: { area: QianyuArea; categoryIds?: string; nameKeywords?: string },
  requestId?: string
) {
  return callQianyuTool(
    'poi_category_stats',
    { request, requestId: requestId || nextRequestId('poicat') },
    { cacheTtlMs: 1000 * 60 * 60 }
  );
}

export async function qianyuPoiBrandStats(
  request: { area: QianyuArea; brandCodes: string },
  requestId?: string
) {
  return callQianyuTool(
    'poi_brand_stats',
    { request, requestId: requestId || nextRequestId('poibrand') },
    { cacheTtlMs: 1000 * 60 * 60 }
  );
}

export async function qianyuGridPoiCategoryStats(
  request: { area: QianyuArea; categoryIds?: string; nameKeywords?: string; gridSize?: 100 | 500 },
  requestId?: string
) {
  return callQianyuTool(
    'grid_poi_category_stats',
    { request, requestId: requestId || nextRequestId('gridcat') },
    { cacheTtlMs: 1000 * 60 * 60 }
  );
}

export async function qianyuGridPoiBrandStats(
  request: { area: QianyuArea; brandCodes: string; gridSize?: 100 | 500 },
  requestId?: string
) {
  return callQianyuTool(
    'grid_poi_brand_stats',
    { request, requestId: requestId || nextRequestId('gridbrand') },
    { cacheTtlMs: 1000 * 60 * 60 }
  );
}

// =========================================================================
// Group C: Async Big-Data & Crowd Intelligence (9 submitters + 2 pollers)
// =========================================================================

async function submitAsyncTask(
  tool: QianyuToolName,
  request: Record<string, unknown>,
  userId: number,
  label: string,
  requestId?: string
): Promise<{ task: QianyuTaskRecord; raw: Record<string, unknown> }> {
  const rid = requestId || nextRequestId(tool.slice(0, 8));
  const res = await callQianyuTool<Record<string, unknown>>(
    tool,
    { request, requestId: rid },
    { timeoutMs: 30000, skipCache: true }
  );
  const raw = res.data || {};
  const taskId = String((raw.taskId ?? (raw.data as Record<string, unknown> | undefined)?.taskId ?? '')).trim();
  const taskType = String((raw.taskType ?? (raw.data as Record<string, unknown> | undefined)?.taskType ?? '')).trim();
  if (!taskId) {
    throw new Error(`千舆异步任务未返回 taskId：${JSON.stringify(raw).slice(0, 180)}`);
  }
  const task = upsertQianyuTask({
    taskId,
    userId,
    taskType,
    toolName: tool,
    requestId: rid,
    label,
    params: request,
    statusCode: 0,
    statusName: '已提交排队',
    result: null,
  });
  return { task, raw };
}

export async function submitIsochroneTask(
  request: {
    location: string;
    travelTimeMinutes: number;
    transportModeCode?: 1 | 2 | 3 | 4 | 5 | 6;
    calculateMethod?: 1 | 2 | 3;
    smooth?: boolean;
    excludeWater?: boolean;
    originName?: string;
  },
  userId: number,
  label?: string,
  requestId?: string
) {
  return submitAsyncTask(
    'isochrone',
    request,
    userId,
    label || `${request.originName || request.location} ${request.travelTimeMinutes}分钟等时圈`,
    requestId
  );
}

export async function submitAreaSelectTask(
  request: { busLines: Array<{ citycode: string; keyName: string; bufferRadius?: number }> },
  userId: number,
  label?: string,
  requestId?: string
) {
  return submitAsyncTask('area_select', request, userId, label || `公交线路圈选 (${request.busLines.length}条)`, requestId);
}

export async function submitGridTrafficTask(
  request: { area: QianyuArea; startTime: string; endTime: string; holidays?: string },
  userId: number,
  label?: string,
  requestId?: string
) {
  return submitAsyncTask('grid_traffic_stats', request, userId, label || `网格客流 ${request.startTime}–${request.endTime}`, requestId);
}

export async function submitRoadTrafficTask(
  request: { area: QianyuArea; startTime: string; endTime: string },
  userId: number,
  label?: string,
  requestId?: string
) {
  return submitAsyncTask('road_traffic_count', request, userId, label || `道路车流 ${request.startTime}–${request.endTime}`, requestId);
}

export async function submitStayStatisticsTask(
  request: {
    poiId: string;
    startTime: string;
    endTime: string;
    hourly?: boolean;
    includeProfile?: boolean;
    profileKeys?: string[];
  },
  userId: number,
  label?: string,
  requestId?: string
) {
  return submitAsyncTask('stay_statistics', request, userId, label || `驻留统计 (${request.poiId})`, requestId);
}

export async function submitCrowdSetCountTask(
  request: { query: Record<string, unknown> },
  userId: number,
  label?: string,
  requestId?: string
) {
  return submitAsyncTask('crowd_set_count', request, userId, label || '人群集合交并差统计', requestId);
}

export async function submitSingleLocationProfileTask(
  request: {
    area: QianyuArea;
    startTime: string;
    endTime: string;
    exact?: boolean;
    lowConf?: boolean;
    profileKeys?: string[];
  },
  userId: number,
  label?: string,
  requestId?: string
) {
  return submitAsyncTask('single_location_profile', request, userId, label || `单地点画像 ${request.startTime}–${request.endTime}`, requestId);
}

export async function submitCrowdAggregateProfileTask(
  request: {
    locations: Array<QianyuArea>;
    startTime: string;
    endTime: string;
    profileKeys?: string[];
  },
  userId: number,
  label?: string,
  requestId?: string
) {
  return submitAsyncTask('crowd_aggregate_profile', request, userId, label || `多地点聚合画像 (${request.locations.length}点)`, requestId);
}

export async function submitCrowdBatchProfileTask(
  request: {
    ranges: Array<{ label: string; area: QianyuArea }>;
    startTime: string;
    endTime: string;
    profileKeys?: string[];
  },
  userId: number,
  label?: string,
  requestId?: string
) {
  return submitAsyncTask('crowd_batch_profile', request, userId, label || `多地点对比画像 (${request.ranges.length}范围)`, requestId);
}

/** FREE: Query existing async task status & auto-fetch result if completed */
export async function refreshQianyuTask(taskId: string, taskType?: string) {
  const existing = getQianyuTask(taskId);
  const tType = taskType || existing?.taskType || undefined;

  const statusRes = await callQianyuTool<Record<string, unknown>>(
    'get_task_status',
    tType ? { taskId, taskType: tType } : { taskId },
    { skipCache: true }
  );
  const sData = statusRes.data || {};
  const inner = (sData.data && typeof sData.data === 'object' ? sData.data : sData) as Record<string, unknown>;
  const statusCode = Number(inner.status ?? inner.statusCode ?? existing?.statusCode ?? 0);
  const statusLabelMap: Record<number, string> = { 0: '排队中', 1: '运行中', 2: '已完成', 3: '失败' };
  const statusName = String(inner.statusName ?? inner.phase ?? statusLabelMap[statusCode] ?? '处理中');

  let resultPayload: unknown = existing?.result ?? null;
  let errorMsg = '';

  if (statusCode === 2 && !resultPayload) {
    try {
      const rRes = await callQianyuTool<Record<string, unknown>>(
        'get_task_result',
        tType ? { taskId, taskType: tType } : { taskId },
        { skipCache: true, timeoutMs: 30000 }
      );
      resultPayload = rRes.data;
    } catch (err) {
      errorMsg = err instanceof Error ? err.message : '结果拉取失败';
    }
  } else if (statusCode === 3) {
    errorMsg = String(inner.message ?? inner.errorMsg ?? '任务执行失败');
  }

  if (existing) {
    const updated = updateQianyuTask(taskId, {
      statusCode,
      statusName,
      result: resultPayload,
      errorMsg,
    });
    return { task: updated, status: sData, result: resultPayload };
  }

  return { task: null, status: sData, result: resultPayload };
}

/** FREE: Explicit result read endpoint */
export async function fetchQianyuTaskResult(taskId: string, taskType?: string) {
  const existing = getQianyuTask(taskId);
  const tType = taskType || existing?.taskType || undefined;
  const rRes = await callQianyuTool<Record<string, unknown>>(
    'get_task_result',
    tType ? { taskId, taskType: tType } : { taskId },
    { skipCache: true, timeoutMs: 30000 }
  );
  if (existing) {
    updateQianyuTask(taskId, {
      statusCode: 2,
      statusName: '已完成',
      result: rRes.data,
      errorMsg: '',
    });
  }
  return rRes.data;
}
