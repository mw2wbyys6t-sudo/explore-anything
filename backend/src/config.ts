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
}

const state: RuntimeConfig = {
  port: Number(process.env.PORT || 3001),
  amapWebKey: (process.env.AMAP_WEB_KEY || '0d4e7207d0d7ba8198cb8e1017a55f8d').trim(),
  amapJsKey: (process.env.AMAP_JS_KEY || '0593d52b7b7adcb53221af724b434f38').trim(),
  amapJsSecret: (process.env.AMAP_JS_SECRET || '6d54bd8b9172eee41d874f27db10ec99').trim(),
  llmApiKey: (process.env.LLM_API_KEY || '').trim(),
  llmBaseUrl: (process.env.LLM_BASE_URL || 'https://api.openai.com/v1').trim(),
  llmModel: (process.env.LLM_MODEL || 'gpt-4o-mini').trim(),
};

export function getConfig(): RuntimeConfig {
  return { ...state };
}

export function updateRuntimeConfig(partial: Partial<Omit<RuntimeConfig, 'port'>>): RuntimeConfig {
  if (typeof partial.amapWebKey === 'string') state.amapWebKey = partial.amapWebKey.trim();
  if (typeof partial.amapJsKey === 'string') state.amapJsKey = partial.amapJsKey.trim();
  if (typeof partial.amapJsSecret === 'string') state.amapJsSecret = partial.amapJsSecret.trim();
  if (typeof partial.llmApiKey === 'string') state.llmApiKey = partial.llmApiKey.trim();
  if (typeof partial.llmBaseUrl === 'string' && partial.llmBaseUrl.trim()) {
    state.llmBaseUrl = partial.llmBaseUrl.trim();
  }
  if (typeof partial.llmModel === 'string' && partial.llmModel.trim()) {
    state.llmModel = partial.llmModel.trim();
  }
  return getConfig();
}

export function isAmapLiveEnabled(): boolean {
  return state.amapWebKey.length > 0;
}

export function isLlmEnabled(): boolean {
  return state.llmApiKey.length > 0;
}
