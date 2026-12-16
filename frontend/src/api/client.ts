import type {
  AuthResponse,
  CityPreset,
  CityVectorFeature,
  CollectionRecord,
  CommercialAnalysisResult,
  CommercialReportRecord,
  DomainId,
  DomainMeta,
  FootprintRecord,
  IntentAnalysis,
  RadarDomainMetric,
  RoutePlanResult,
  RuntimeConfigInfo,
  UnifiedPoi,
  UserProfile,
} from '../types';

const TOKEN_KEY = 'explore_session_token';

export function getStoredToken(): string | null {
  try {
    return window.localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token: string | null): void {
  try {
    if (token) {
      window.localStorage.setItem(TOKEN_KEY, token);
    } else {
      window.localStorage.removeItem(TOKEN_KEY);
    }
  } catch {
    // ignore storage restriction
  }
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const token = getStoredToken();
  const res = await fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init?.headers || {}),
    },
  });
  const text = await res.text();
  let data: any = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    throw new Error(`HTTP ${res.status}: ${text.slice(0, 120) || res.statusText}`);
  }
  if (!res.ok) {
    throw new Error(data.message || data.error || `请求失败 (${res.status})`);
  }
  return data as T;
}

export const api = {
  authMe: () =>
    request<{ authenticated: boolean; user: UserProfile | null }>('/api/auth/me'),

  authLogin: (payload: { email: string; password: string; rememberMe?: boolean }) =>
    request<AuthResponse>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  authRegister: (payload: {
    displayName: string;
    email: string;
    password: string;
    role: 'explorer' | 'commercial';
    defaultCity: string;
  }) =>
    request<AuthResponse>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  authDemo: (persona: 'explorer' | 'commercial') =>
    request<AuthResponse>('/api/auth/demo', {
      method: 'POST',
      body: JSON.stringify({ persona }),
    }),

  authLogout: () =>
    request<{ ok: boolean }>('/api/auth/logout', {
      method: 'POST',
    }),

  getConfig: () => request<RuntimeConfigInfo>('/api/config'),

  updateRuntimeConfig: (payload: {
    amapWebKey?: string;
    amapJsKey?: string;
    amapJsSecret?: string;
    llmApiKey?: string;
    llmBaseUrl?: string;
    llmModel?: string;
    resetToDemo?: boolean;
  }) =>
    request<RuntimeConfigInfo & { ok: boolean; message: string }>('/api/config/runtime', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getCities: () => request<{ cities: CityPreset[]; domains: DomainMeta[] }>('/api/cities'),

  getVectorMap: (city: string) =>
    request<{ city: CityPreset; vector: CityVectorFeature }>(
      `/api/vector-map/${encodeURIComponent(city)}`
    ),

  getTips: (keywords: string, city: string) =>
    request<{
      tips: Array<{
        id: string;
        name: string;
        district: string;
        address: string;
        location: string;
        typecode: string;
      }>;
    }>(`/api/tips?keywords=${encodeURIComponent(keywords)}&city=${encodeURIComponent(city)}`),

  regeo: (lng: number, lat: number, city: string) =>
    request<{
      formattedAddress: string;
      city: string;
      district: string;
      businessArea: string;
    }>(`/api/regeo?lng=${lng}&lat=${lat}&city=${encodeURIComponent(city)}`),

  exploreSearch: (payload: {
    query: string;
    city: string;
    center?: { lng: number; lat: number };
    radius?: number;
    polygon?: Array<[number, number]>;
    domain?: DomainId | 'all';
    mode?: 'explorer' | 'commercial';
    travelMode?: 'walking' | 'bicycling' | 'driving';
  }) =>
    request<{
      intent: IntentAnalysis;
      city: CityPreset;
      center: { lng: number; lat: number };
      radius: number;
      pois: UnifiedPoi[];
      radar: RadarDomainMetric[];
      commercial: CommercialAnalysisResult | null;
      source: 'amap' | 'demo';
    }>('/api/explore/search', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  scanRadar: (payload: {
    city: string;
    center: { lng: number; lat: number };
    radius: number;
    polygon?: Array<[number, number]>;
  }) =>
    request<{ metrics: RadarDomainMetric[]; source: 'amap' | 'demo' }>('/api/explore/radar', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  drawBlindbox: (payload: {
    city: string;
    center: { lng: number; lat: number };
    radius: number;
    travelMode: 'walking' | 'bicycling' | 'driving';
    excludeIds: string[];
  }) =>
    request<{ picked: UnifiedPoi | null; alternatives: UnifiedPoi[] }>('/api/explore/blindbox', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getPoiDetail: (id: string, lng: number, lat: number, city: string) =>
    request<{
      poi: UnifiedPoi;
      weather: {
        city: string;
        weather: string;
        temperature: string;
        winddirection: string;
        windpower: string;
      } | null;
      amapUri: string;
    }>(`/api/poi/detail/${encodeURIComponent(id)}?lng=${lng}&lat=${lat}&city=${encodeURIComponent(city)}`),

  planRoute: (payload: {
    stops: Array<{ id: string; name: string; lng: number; lat: number }>;
    mode: 'walking' | 'bicycling' | 'driving';
  }) =>
    request<RoutePlanResult>('/api/route/plan', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  analyzeCommercial: (payload: {
    city: string;
    center: { lng: number; lat: number };
    radius: number;
    categoryQuery: string;
    polygon?: Array<[number, number]>;
  }) =>
    request<CommercialAnalysisResult>('/api/commercial/analyze', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getFootprints: () =>
    request<{
      footprints: FootprintRecord[];
      domainCounts: Array<{ domain: DomainId; name: string; shortName: string; color: string; count: number }>;
      illuminatedCount: number;
      totalDomains: number;
    }>('/api/footprints'),

  addFootprint: (payload: {
    poiId: string;
    name: string;
    domain: DomainId;
    typecode?: string;
    city?: string;
    adname?: string;
    lng: number;
    lat: number;
    status?: 'discovered' | 'visited' | 'saved';
    note?: string;
  }) =>
    request<{ footprint: FootprintRecord }>('/api/footprints', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteFootprint: (id: number) =>
    request<{ ok: boolean }>(`/api/footprints/${id}`, { method: 'DELETE' }),

  getCollections: () => request<{ collections: CollectionRecord[] }>('/api/collections'),

  createCollection: (payload: {
    title: string;
    mode: 'explorer' | 'commercial';
    city: string;
    items: CollectionRecord['items'];
    summary: string;
  }) =>
    request<{ collection: CollectionRecord }>('/api/collections', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteCollection: (id: number) =>
    request<{ ok: boolean }>(`/api/collections/${id}`, { method: 'DELETE' }),

  getReports: () => request<{ reports: CommercialReportRecord[] }>('/api/reports'),

  saveReport: (payload: {
    title: string;
    city: string;
    center: { lng: number; lat: number };
    radius: number;
    category: string;
    opportunityScore: number;
    metrics: Record<string, unknown>;
    markdown: string;
  }) =>
    request<{ report: CommercialReportRecord }>('/api/reports', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};
