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
  | 'brand_search'
  | 'poi_category_stats'
  | 'isochrone'
  | 'grid_traffic_stats'
  | 'single_location_profile'
  | 'get_task_status'
  | 'get_task_result';

export interface QianyuCapabilityMeta {
  name: QianyuToolName;
  label: string;
  category: 'foundation' | 'spatial_stats' | 'async_bigdata' | 'task_control';
  billing: 'free' | 'credits';
  description: string;
}

/** Actively integrated spatial capabilities used across the site. */
export const QIANYU_CAPABILITIES: QianyuCapabilityMeta[] = [
  { name: 'geo', label: '地址找点', category: 'foundation', billing: 'credits', description: '结构化地址转坐标' },
  { name: 'regeocode', label: '所属片区识别', category: 'foundation', billing: 'credits', description: '坐标查询地址与所属商圈' },
  { name: 'text_search', label: '多主题地点搜索', category: 'foundation', billing: 'credits', description: '单查或批量地点检索' },
  { name: 'direction', label: '出行路线规划', category: 'foundation', billing: 'credits', description: '步行 / 骑行 / 公交 / 驾车耗时与路线' },
  { name: 'ip_location', label: '所在城市识别', category: 'foundation', billing: 'credits', description: '根据网络地址识别所在城市' },
  { name: 'personal_map', label: '分享路线图', category: 'foundation', billing: 'credits', description: '将行程生成可分享地图与二维码' },
  { name: 'brand_search', label: '品牌检索', category: 'spatial_stats', billing: 'credits', description: '查询品牌标准编码' },
  { name: 'poi_category_stats', label: '周边业态分布', category: 'spatial_stats', billing: 'credits', description: '商圈围栏内业态数量统计' },
  { name: 'isochrone', label: '真实出行圈', category: 'async_bigdata', billing: 'credits', description: '按路网计算指定时长可达范围' },
  { name: 'grid_traffic_stats', label: '片区客流热度', category: 'async_bigdata', billing: 'credits', description: '区域客流与常驻热度统计' },
  { name: 'single_location_profile', label: '到店客群画像', category: 'async_bigdata', billing: 'credits', description: '单地点或商圈到店人群特征画像' },
  { name: 'get_task_status', label: '分析进度查询', category: 'task_control', billing: 'free', description: '查询异步测算任务状态' },
  { name: 'get_task_result', label: '分析结果读取', category: 'task_control', billing: 'free', description: '读取已完成任务的结果' },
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
    throw new Error(`空间服务错误 [${err.code ?? 'RPC'}]: ${err.message || '调用失败'}`);
  }
  const result = (raw.result && typeof raw.result === 'object' ? raw.result : raw) as {
    isError?: boolean;
    structuredContent?: unknown;
    content?: Array<{ type?: string; text?: string }>;
  };

  if (result.isError) {
    const text = result.content?.map((c) => c.text || '').join('\n').trim() || '上游返回错误';
    throw new Error(`空间服务执行失败: ${text}`);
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
  throw new Error('空间服务返回了无法解析的响应格式');
}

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
    params: { name: tool, arguments: args },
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
      throw new Error(`空间服务 HTTP ${res.status}: ${text.slice(0, 200)}`);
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
      serverName: 'spatial-platform',
      serverVersion: '',
      toolCount: QIANYU_CAPABILITIES.length,
      tools: QIANYU_CAPABILITIES,
      note: '尚未配置空间服务凭据',
    };
  }
  const cacheKey = 'qianyu:status:probe:v2';
  const cached = getCached<{ connected: boolean; serverName: string; serverVersion: string; toolCount: number }>(cacheKey);
  const cleanNote = '空间数据与客群研判服务运行正常';
  if (cached) {
    return { enabled: true, ...cached, tools: QIANYU_CAPABILITIES, note: cleanNote };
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
      body: JSON.stringify({ jsonrpc: '2.0', id: rpcSeq++, method: 'tools/list', params: {} }),
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    parseSseOrJson(text);
    const probe = { connected: true, serverName: 'spatial-platform', serverVersion: '0.1.0', toolCount: QIANYU_CAPABILITIES.length };
    setCached(cacheKey, probe, 1000 * 60 * 10);
    return { enabled: true, ...probe, tools: QIANYU_CAPABILITIES, note: cleanNote };
  } catch (err) {
    return {
      enabled: true,
      connected: false,
      serverName: 'spatial-platform',
      serverVersion: '',
      toolCount: QIANYU_CAPABILITIES.length,
      tools: QIANYU_CAPABILITIES,
      note: err instanceof Error ? err.message : '连接探测失败',
    };
  }
}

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
    throw new Error('请提供有效经纬度');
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
    throw new Error('请提供搜索关键词');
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

export async function qianyuBrandSearch(brandNames: string, requestId?: string) {
  return callQianyuTool(
    'brand_search',
    { request: { brandNames }, requestId: requestId || nextRequestId('brand') },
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
    throw new Error(`分析任务未返回有效编号：${JSON.stringify(raw).slice(0, 180)}`);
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
    label || `${request.originName || request.location} ${request.travelTimeMinutes}分钟出行圈`,
    requestId
  );
}

export async function submitGridTrafficTask(
  request: { area: QianyuArea; startTime: string; endTime: string; holidays?: string },
  userId: number,
  label?: string,
  requestId?: string
) {
  return submitAsyncTask('grid_traffic_stats', request, userId, label || `片区客流 ${request.startTime}–${request.endTime}`, requestId);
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
  return submitAsyncTask('single_location_profile', request, userId, label || `到店客群画像 ${request.startTime}–${request.endTime}`, requestId);
}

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
    errorMsg = String(inner.message ?? inner.errorMsg ?? '分析执行失败');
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
