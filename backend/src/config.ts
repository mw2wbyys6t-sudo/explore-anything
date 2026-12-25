import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootEnvPath = path.resolve(__dirname, '../../.env');
dotenv.config({ path: rootEnvPath });
dotenv.config();

export interface RuntimeConfig {
  port: number;
  amapWebKey: string;
  amapJsKey: string;
  amapJsSecret: string;
  llmApiKey: string;
  llmBaseUrl: string;
  llmModel: string;
  deepseekApiKey: string;
  deepseekBaseUrl: string;
  deepseekModel: string;
  deepseekDeepModel: string;
  tavilyApiKey: string;
  serperApiKey: string;
  bochaApiKey: string;
  qianyuApiKey: string;
  qianyuMcpUrl: string;
  qianyuRestBase: string;
}

const state: RuntimeConfig = {
  port: Number(process.env.PORT || 3001),
  amapWebKey: (process.env.AMAP_WEB_KEY || '').trim(),
  amapJsKey: (process.env.AMAP_JS_KEY || '').trim(),
  amapJsSecret: (process.env.AMAP_JS_SECRET || '').trim(),
  llmApiKey: (process.env.LLM_API_KEY || '').trim(),
  llmBaseUrl: (process.env.LLM_BASE_URL || 'https://api.openai.com/v1').trim(),
  llmModel: (process.env.LLM_MODEL || 'gpt-4o-mini').trim(),
  deepseekApiKey: (process.env.DEEPSEEK_API_KEY || '').trim(),
  deepseekBaseUrl: (process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com').trim(),
  deepseekModel: (process.env.DEEPSEEK_MODEL || 'deepseek-flash').trim(),
  deepseekDeepModel: (process.env.DEEPSEEK_DEEP_MODEL || 'deepseek-v4-pro').trim(),
  tavilyApiKey: (process.env.TAVILY_API_KEY || '').trim(),
  serperApiKey: (process.env.SERPER_API_KEY || '').trim(),
  bochaApiKey: (process.env.BOCHA_API_KEY || '').trim(),
  qianyuApiKey: (process.env.QIANYU_API_KEY || process.env.AMAP_WEB_KEY || '').trim(),
  qianyuMcpUrl: (process.env.QIANYU_MCP_URL || 'https://aicloud.amap.com/rest/api/qianyu/mcp').trim(),
  qianyuRestBase: (process.env.QIANYU_REST_BASE || 'https://aicloud.amap.com/rest/api/qianyu').trim(),
};

export function getConfig(): RuntimeConfig {
  return { ...state };
}

export function updateRuntimeConfig(partial: Partial<Omit<RuntimeConfig, 'port'>>): RuntimeConfig {
  if (typeof partial.amapWebKey === 'string') {
    state.amapWebKey = partial.amapWebKey.trim();
    if (!state.qianyuApiKey) state.qianyuApiKey = state.amapWebKey;
  }
  if (typeof partial.amapJsKey === 'string') state.amapJsKey = partial.amapJsKey.trim();
  if (typeof partial.amapJsSecret === 'string') state.amapJsSecret = partial.amapJsSecret.trim();
  if (typeof partial.llmApiKey === 'string') state.llmApiKey = partial.llmApiKey.trim();
  if (typeof partial.llmBaseUrl === 'string' && partial.llmBaseUrl.trim()) {
    state.llmBaseUrl = partial.llmBaseUrl.trim();
  }
  if (typeof partial.llmModel === 'string' && partial.llmModel.trim()) {
    state.llmModel = partial.llmModel.trim();
  }
  if (typeof partial.deepseekApiKey === 'string') state.deepseekApiKey = partial.deepseekApiKey.trim();
  if (typeof partial.deepseekBaseUrl === 'string' && partial.deepseekBaseUrl.trim()) {
    state.deepseekBaseUrl = partial.deepseekBaseUrl.trim();
  }
  if (typeof partial.deepseekModel === 'string' && partial.deepseekModel.trim()) {
    state.deepseekModel = partial.deepseekModel.trim();
  }
  if (typeof partial.deepseekDeepModel === 'string' && partial.deepseekDeepModel.trim()) {
    state.deepseekDeepModel = partial.deepseekDeepModel.trim();
  }
  if (typeof partial.tavilyApiKey === 'string') state.tavilyApiKey = partial.tavilyApiKey.trim();
  if (typeof partial.serperApiKey === 'string') state.serperApiKey = partial.serperApiKey.trim();
  if (typeof partial.bochaApiKey === 'string') state.bochaApiKey = partial.bochaApiKey.trim();
  if (typeof partial.qianyuApiKey === 'string') state.qianyuApiKey = partial.qianyuApiKey.trim();
  if (typeof partial.qianyuMcpUrl === 'string' && partial.qianyuMcpUrl.trim()) {
    state.qianyuMcpUrl = partial.qianyuMcpUrl.trim();
  }
  if (typeof partial.qianyuRestBase === 'string' && partial.qianyuRestBase.trim()) {
    state.qianyuRestBase = partial.qianyuRestBase.trim();
  }
  return getConfig();
}

export function isAmapLiveEnabled(): boolean {
  return state.amapWebKey.length > 0;
}

export function isQianyuEnabled(): boolean {
  return (state.qianyuApiKey || state.amapWebKey).length > 0;
}

export function isLlmEnabled(): boolean {
  return state.llmApiKey.length > 0 || state.deepseekApiKey.length > 0;
}

export function isDeepSeekEnabled(): boolean {
  return state.deepseekApiKey.length > 0;
}

export const UPLOADS_DIR = path.join(
  process.env.TMPDIR || process.env.TEMP || '/tmp',
  'citymate',
  'uploads'
);
