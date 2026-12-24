import type {
  ActivityMemberRecord,
  ActivityRecord,
  AgentChatResponse,
  AvatarConfig,
  MomentPostRecord,
  PartnerRecommendation,
  PublicMapUser,
  TripRecord,
  TripStopRecord,
  UnifiedPoi,
  UserFullProfile,
} from '../types';

const TOKEN_STORAGE_KEY = 'explore_session_token';

async function v1Fetch<T>(url: string, options?: RequestInit): Promise<T> {
  const headers = new Headers(options?.headers);
  if (!headers.has('Content-Type') && options?.body) {
    headers.set('Content-Type', 'application/json');
  }
  const token = localStorage.getItem(TOKEN_STORAGE_KEY);
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  const res = await fetch(url, { ...options, headers });
  const raw = await res.text();
  let data: Record<string, unknown> = {};
  if (raw) {
    try {
      data = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      throw new Error(res.ok ? '服务返回格式异常' : `请求失败 (${res.status})`);
    }
  }
  if (!res.ok) {
    throw new Error(String(data.error || `请求失败 (${res.status})`));
  }
  return data as T;
}

export const v1Api = {
  getMe: () => v1Fetch<{ user: UserFullProfile }>('/api/v1/users/me'),
  updateMe: (patch: Partial<UserFullProfile>) =>
    v1Fetch<{ user: UserFullProfile }>('/api/v1/users/me', {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),
  getMapUsers: (city?: string) =>
    v1Fetch<{ users: PublicMapUser[] }>(`/api/v1/map/users${city ? `?city=${encodeURIComponent(city)}` : ''}`),

  // Avatar
  getAvatarAssets: () => v1Fetch<{ assets: Record<string, unknown>; compatibilityRules: Array<{ note: string }> }>('/api/v1/avatar/assets'),
  getAvatarConfig: () => v1Fetch<{ config: AvatarConfig }>('/api/v1/avatar/config'),
  saveAvatarConfig: (config: Partial<AvatarConfig>) =>
    v1Fetch<{ config: AvatarConfig }>('/api/v1/avatar/config', {
      method: 'PUT',
      body: JSON.stringify(config),
    }),
  getAvatarOutfits: () =>
    v1Fetch<{ outfits: Array<{ id: number; name: string; config: AvatarConfig; createdAt: string }> }>(
      '/api/v1/avatar/outfits'
    ),
  saveAvatarOutfit: (name: string, config: AvatarConfig) =>
    v1Fetch<{ id: number }>('/api/v1/avatar/outfits', {
      method: 'POST',
      body: JSON.stringify({ name, config }),
    }),

  // Places
  getWeather: (city: string) =>
    v1Fetch<{ weather: { city?: string; weather?: string; temperature?: string | number; winddirection?: string; windpower?: string; humidity?: string } | null; summary: string }>(
      `/api/v1/places/weather?city=${encodeURIComponent(city)}`
    ),
  nearbyPlaces: (lng: number, lat: number, keywords: string, city: string, radius = 1500) =>
    v1Fetch<{ places: UnifiedPoi[]; summary: string }>(
      `/api/v1/places/nearby?lng=${lng}&lat=${lat}&keywords=${encodeURIComponent(keywords)}&radius=${radius}&city=${encodeURIComponent(city)}`
    ),
  searchPlaces: (q: string, city: string) =>
    v1Fetch<{ places: UnifiedPoi[]; summary: string }>(
      `/api/v1/places?q=${encodeURIComponent(q)}&city=${encodeURIComponent(city)}`
    ),
  planRoute: (origLng: number, origLat: number, destLng: number, destLat: number, mode: string, city: string) =>
    v1Fetch<{
      route: { distance: number; duration: number; polyline: Array<[number, number]>; instructions: string[] };
      summary: string;
    }>(
      `/api/v1/places/route?origLng=${origLng}&origLat=${origLat}&destLng=${destLng}&destLat=${destLat}&mode=${mode}&city=${encodeURIComponent(city)}`
    ),

  // Activities
  listActivities: (params?: { city?: string; category?: string; q?: string }) => {
    const qs = new URLSearchParams();
    if (params?.city) qs.set('city', params.city);
    if (params?.category && params.category !== '全部') qs.set('category', params.category);
    if (params?.q) qs.set('q', params.q);
    return v1Fetch<{ activities: ActivityRecord[] }>(`/api/v1/activities?${qs.toString()}`);
  },
  getActivity: (id: number) =>
    v1Fetch<{
      activity: ActivityRecord;
      members: ActivityMemberRecord[];
      reviews: Array<{ id: number; rating: number; comment: string; display_name: string; created_at: string }>;
    }>(`/api/v1/activities/${id}`),
  createActivity: (payload: Record<string, unknown>) =>
    v1Fetch<{ activity: ActivityRecord }>('/api/v1/activities', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  joinActivity: (id: number) =>
    v1Fetch<{ ok: boolean; status: string; message: string; activity: ActivityRecord; members: ActivityMemberRecord[] }>(
      `/api/v1/activities/${id}/join`,
      { method: 'POST' }
    ),
  leaveActivity: (id: number) =>
    v1Fetch<{ ok: boolean; activity: ActivityRecord; members: ActivityMemberRecord[] }>(
      `/api/v1/activities/${id}/leave`,
      { method: 'POST' }
    ),

  // Matching & Social
  getMatchingRecommendations: (params?: { city?: string; interest?: string }) => {
    const qs = new URLSearchParams();
    if (params?.city) qs.set('city', params.city);
    if (params?.interest) qs.set('interest', params.interest);
    return v1Fetch<{ recommendations: PartnerRecommendation[] }>(`/api/v1/matching/recommendations?${qs.toString()}`);
  },
  sendPartnerRequest: (targetUserId: number, note?: string) =>
    v1Fetch<{ ok: boolean; conversationId: number }>('/api/v1/matching/requests', {
      method: 'POST',
      body: JSON.stringify({ targetUserId, note }),
    }),
  followUser: (targetUserId: number) =>
    v1Fetch<{ ok: boolean }>('/api/v1/social/follow', {
      method: 'POST',
      body: JSON.stringify({ targetUserId }),
    }),
  reportTarget: (targetType: string, targetId: number, reason: string) =>
    v1Fetch<{ ok: boolean; message: string }>('/api/v1/social/report', {
      method: 'POST',
      body: JSON.stringify({ targetType, targetId, reason }),
    }),

  // Trips & Agent
  listTrips: () => v1Fetch<{ trips: TripRecord[] }>('/api/v1/trips'),
  createTrip: (payload: {
    title: string;
    city: string;
    startDate: string;
    endDate: string;
    budget: number;
    preferences?: string[];
    transportMode?: string;
    source?: 'manual' | 'ai';
    aiSummary?: string;
    budgetBasis?: string;
    stops?: TripStopRecord[];
  }) =>
    v1Fetch<{ trip: TripRecord }>('/api/v1/trips', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  addTripStop: (tripId: number, stop: Partial<TripStopRecord>) =>
    v1Fetch<{ trip: TripRecord }>(`/api/v1/trips/${tripId}/stops`, {
      method: 'POST',
      body: JSON.stringify(stop),
    }),
  deleteTripStop: (tripId: number, stopId: number) =>
    v1Fetch<{ trip: TripRecord }>(`/api/v1/trips/${tripId}/stops/${stopId}`, {
      method: 'DELETE',
    }),
  agentChat: (message: string, city: string) =>
    v1Fetch<AgentChatResponse>('/api/v1/agent/chat', {
      method: 'POST',
      body: JSON.stringify({ message, city }),
    }),

  // Moments
  listPosts: (city?: string) =>
    v1Fetch<{ posts: MomentPostRecord[] }>(`/api/v1/posts${city ? `?city=${encodeURIComponent(city)}` : ''}`),
  getPulse: (city: string) =>
    v1Fetch<{
      city: string;
      nearbyActive: number;
      events: Array<{ kind: 'checkin' | 'comment' | 'like'; nickname: string; place: string; at: string }>;
    }>(`/api/v1/pulse?city=${encodeURIComponent(city)}`),
  createPost: (payload: { content: string; city: string; placeName?: string; lng?: number; lat?: number }) =>
    v1Fetch<{ post: MomentPostRecord }>('/api/v1/posts', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  likePost: (id: number) => v1Fetch<{ liked: boolean }>(`/api/v1/posts/${id}/like`, { method: 'POST' }),
  favoritePost: (id: number) => v1Fetch<{ favorited: boolean }>(`/api/v1/posts/${id}/favorite`, { method: 'POST' }),
  getPostComments: (id: number) =>
    v1Fetch<{
      comments: Array<{ id: number; content: string; createdAt: string; nickname: string; avatarConfig: AvatarConfig }>;
    }>(`/api/v1/posts/${id}/comments`),
  addPostComment: (id: number, content: string) =>
    v1Fetch<{ id: number }>(`/api/v1/posts/${id}/comments`, {
      method: 'POST',
      body: JSON.stringify({ content }),
    }),

  // Chat & Notifications
  listConversations: () =>
    v1Fetch<{
      conversations: Array<{
        id: number;
        type: string;
        title: string;
        activityId: number | null;
        lastMessage: string;
        lastTime: string;
      }>;
    }>('/api/v1/conversations'),
  getMessages: (convId: number) =>
    v1Fetch<{
      messages: Array<{
        id: number;
        senderId: number;
        senderName: string;
        avatarConfig: AvatarConfig;
        content: string;
        createdAt: string;
      }>;
    }>(`/api/v1/conversations/${convId}/messages`),
  sendMessage: (convId: number, content: string) =>
    v1Fetch<{ id: number }>(`/api/v1/conversations/${convId}/messages`, {
      method: 'POST',
      body: JSON.stringify({ content }),
    }),
  listNotifications: () =>
    v1Fetch<{
      notifications: Array<{ id: number; title: string; body: string; category: string; isRead: boolean; createdAt: string }>;
    }>('/api/v1/notifications'),
  readAllNotifications: () => v1Fetch<{ ok: boolean }>('/api/v1/notifications/read-all', { method: 'POST' }),

  // Merchants & Admin
  getPublicMerchants: () =>
    v1Fetch<{
      merchants: Array<{ id: number; merchant_name: string; store_name: string; city: string; address: string; category: string }>;
      coupons: Array<{ id: number; title: string; discount_text: string; store_name: string; city: string; valid_until: string }>;
    }>('/api/v1/merchants/public'),
  getMerchantMe: () =>
    v1Fetch<{
      merchant: Record<string, unknown> | null;
      coupons: Array<{ id: number; title: string; discount_text: string; valid_until: string; claimed_count: number; total_count: number }>;
      activities: ActivityRecord[];
    }>('/api/v1/merchants/me'),
  applyMerchant: (payload: Record<string, unknown>) =>
    v1Fetch<{ id: number; status: string }>('/api/v1/merchants/apply', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  createMerchantCoupon: (payload: Record<string, unknown>) =>
    v1Fetch<{ id: number }>('/api/v1/merchants/coupons', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  claimCoupon: (couponId: number) =>
    v1Fetch<{
      alreadyClaimed: boolean;
      code: string;
      claimedCount: number;
      totalCount: number;
      title: string;
    }>(`/api/v1/merchants/coupons/${couponId}/claim`, { method: 'POST' }),
  getBusinessSnapshot: () =>
    v1Fetch<{
      generatedAt: string;
      metrics: {
        userCount: number;
        activityCount: number;
        signupCount: number;
        merchantCount: number;
        couponTotal: number;
        couponClaimed: number;
        postCount: number;
        tripCount: number;
        intelCount: number;
        vaultCount: number;
        chatCount: number;
        reasoningCount?: number;
        webIndexCount?: number;
        qianyuTaskCount?: number;
        qianyuEnabled?: boolean;
        qianyuToolCount?: number;
        estimatedExposure: number;
        estimatedGmv: number;
        estimatedMonthlyRevenue: number;
      };
      monetizationStreams: Array<{ name: string; model: string; unit: string; status: string }>;
      capabilityHighlights: Array<{ dimension: string; scoreRef: string; evidence: string }>;
    }>('/api/v1/business/snapshot'),
  getMerchantStats: () =>
    v1Fetch<{
      stats: { publishedActivities: number; totalSignups: number; couponClaims?: number; estimatedExposure: number; conversionRatePct: number };
    }>('/api/v1/merchants/statistics'),
  getAdminOverview: () =>
    v1Fetch<{
      stats: {
        userCount: number;
        actCount: number;
        memberCount: number;
        merchantCount: number;
        postCount: number;
        tripCount: number;
        pendingReports: number;
      };
    }>('/api/v1/admin/overview'),
  getAdminUsers: () =>
    v1Fetch<{
      users: Array<{ id: number; email: string; display_name: string; role: string; default_city: string; status: string }>;
    }>('/api/v1/admin/users'),
  getAdminMerchants: () =>
    v1Fetch<{
      merchants: Array<{ id: number; merchant_name: string; store_name: string; city: string; status: string }>;
    }>('/api/v1/admin/merchants'),
  getAdminReports: () =>
    v1Fetch<{
      reports: Array<{ id: number; target_type: string; target_id: number; reason: string; status: string; created_at: string }>;
    }>('/api/v1/admin/reports'),
  reviewMerchant: (id: number, status: 'approved' | 'rejected') =>
    v1Fetch<{ ok: boolean }>(`/api/v1/admin/merchants/${id}/review`, { method: 'PATCH', body: JSON.stringify({ status }) }),
  toggleUserBan: (id: number, status: 'active' | 'banned') =>
    v1Fetch<{ ok: boolean }>(`/api/v1/admin/users/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) }),
  resolveReport: (id: number, status: string) =>
    v1Fetch<{ ok: boolean }>(`/api/v1/admin/reports/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) }),

  // AI Intel Hub
  listIntel: (category?: string, q?: string) => {
    const qs = new URLSearchParams();
    if (category && category !== 'all') qs.set('category', category);
    if (q) qs.set('q', q);
    return v1Fetch<{
      items: Array<{
        id: number;
        category:
          | 'ai_contest'
          | 'opc_community'
          | 'free_api'
          | 'dev_tool'
          | 'industry_biz'
          | 'design_media'
          | 'policy_grant';
        title: string;
        summary: string;
        sourceName: string;
        url: string;
        tags: string[];
        highlight: string;
        city?: string;
        placeName?: string;
        lng?: number;
        lat?: number;
        isLive: boolean;
        createdAt: string;
      }>;
    }>(`/api/v1/intel?${qs.toString()}`);
  },
  refreshIntel: () =>
    v1Fetch<{ added: number; sources: string[]; items: Array<Record<string, unknown>> }>('/api/v1/intel/refresh', {
      method: 'POST',
    }),
  createIntel: (payload: Record<string, unknown>) =>
    v1Fetch<{ item: Record<string, unknown> }>('/api/v1/intel', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  listIntelVault: () =>
    v1Fetch<{ items: Array<Record<string, unknown>>; ids: number[] }>('/api/v1/intel/vault'),
  saveIntelToVault: (intelId: number, note = '') =>
    v1Fetch<{ items: Array<Record<string, unknown>>; ids: number[] }>('/api/v1/intel/vault', {
      method: 'POST',
      body: JSON.stringify({ intelId, note }),
    }),
  removeIntelFromVault: (intelId: number) =>
    v1Fetch<{ items: Array<Record<string, unknown>>; ids: number[] }>(`/api/v1/intel/vault/${intelId}`, {
      method: 'DELETE',
    }),
  uploadImage: (dataUrl: string) =>
    v1Fetch<{ url: string; size: number }>('/api/v1/uploads', {
      method: 'POST',
      body: JSON.stringify({ dataUrl }),
    }),

  // Comprehensive Analysis & Personalized Recommendations
  comprehensiveAnalysis: (payload: {
    city: string;
    center?: { lng: number; lat: number };
    radius?: number;
    keyword?: string;
  }) =>
    v1Fetch<{
      report: {
        city: string;
        keyword: string;
        commercial: {
          districtLabel: string;
          overallScore: number;
          competitionIndex: number;
          transitScore: number;
          officeCount: number;
          residentialCount: number;
          transitCount: number;
          competitorCount: number;
          summary: string;
        };
        radar: {
          topOpportunityDomain: string;
          blindSpotScore: number;
          domains: Array<{ domain: string; label: string; count: number; blindSpotScore: number }>;
        };
        weather: { text: string; temperature: string; outdoorSuitability: string };
        community: {
          activeActivitiesCount: number;
          totalMomentsCount: number;
          publicExplorersCount: number;
          hotCategories: Array<{ category: string; count: number }>;
        };
        intel: {
          totalRetained: number;
          cityRelatedCount: number;
          highlights: Array<{ id: number; title: string; category: string; highlight: string }>;
        };
        executiveConclusion: string;
      };
    }>('/api/v1/analysis/comprehensive', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  personalizedRecommendations: (payload: {
    city: string;
    identity?: string;
    goal?: string;
    pace?: string;
    budget?: string;
  }) =>
    v1Fetch<{
      city: string;
      places: Array<{ poi: UnifiedPoi; score: number; reasons: string[] }>;
      activities: Array<{ activity: ActivityRecord; score: number; reasons: string[] }>;
      intel: Array<{ item: { id: number; title: string; highlight: string; category: string }; score: number }>;
    }>('/api/v1/recommendations/personalized', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Unified Community Comments
  listCommunityComments: (targetType: 'place' | 'activity' | 'intel' | 'post', targetId: string) =>
    v1Fetch<{
      comments: Array<{
        id: number;
        targetType: string;
        targetId: string;
        userId: number;
        nickname: string;
        avatarConfig: AvatarConfig;
        replyToId: number | null;
        replyToName: string;
        content: string;
        likesCount: number;
        createdAt: string;
      }>;
    }>(`/api/v1/community/comments?targetType=${encodeURIComponent(targetType)}&targetId=${encodeURIComponent(targetId)}`),
  addCommunityComment: (payload: {
    targetType: 'place' | 'activity' | 'intel' | 'post';
    targetId: string;
    content: string;
    replyToId?: number | null;
    replyToName?: string;
  }) =>
    v1Fetch<{ comment: Record<string, unknown> }>('/api/v1/community/comments', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  likeCommunityComment: (id: number) =>
    v1Fetch<{ likesCount: number }>(`/api/v1/community/comments/${id}/like`, { method: 'POST' }),

  // Agent Memory & Long Context
  getAgentMemory: () =>
    v1Fetch<{
      memory: {
        userId: number;
        identity: string;
        preferredCities: string[];
        favoriteTags: string[];
        dislikedTags: string[];
        budgetPref: string;
        pacePref: string;
        customNotes: string[];
      };
      history: Array<{ id: number; role: 'user' | 'assistant'; content: string; city: string; sources: string[]; createdAt: string }>;
    }>('/api/v1/agent/memory'),
  clearAgentMemory: (clearProfile = false) =>
    v1Fetch<{ ok: boolean }>(`/api/v1/agent/memory${clearProfile ? '?clearProfile=1' : ''}`, { method: 'DELETE' }),

  // Real-Time Radar & ETA
  scanRadar: (params: { city: string; lng?: number; lat?: number; radius?: number }) => {
    const qs = new URLSearchParams({ city: params.city });
    if (params.lng !== undefined) qs.set('lng', String(params.lng));
    if (params.lat !== undefined) qs.set('lat', String(params.lat));
    if (params.radius !== undefined) qs.set('radius', String(params.radius));
    return v1Fetch<{
      city: string;
      origin: { lng: number; lat: number };
      radiusMeters: number;
      scannedAt: string;
      blips: import('../types').RadarBlip[];
      stats: { onlineUsers: number; openActivities: number; geoIntel: number; nearestMinutes: number };
      myPresence: import('../types').UserPresenceInfo | null;
    }>(`/api/v1/radar/nearby?${qs.toString()}`);
  },
  updatePresence: (payload: {
    city: string;
    lng: number;
    lat: number;
    statusText?: string;
    activityIntent?: string;
    visible?: boolean;
  }) =>
    v1Fetch<{ presence: import('../types').UserPresenceInfo }>('/api/v1/radar/presence', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getMultiModeEta: (params: {
    origLng: number;
    origLat: number;
    destLng: number;
    destLat: number;
    city: string;
  }) => {
    const qs = new URLSearchParams({
      origLng: String(params.origLng),
      origLat: String(params.origLat),
      destLng: String(params.destLng),
      destLat: String(params.destLat),
      city: params.city,
    });
    return v1Fetch<{
      distanceMeters: number;
      modes: import('../types').EtaModeItem[];
      bestMode: import('../types').EtaModeItem;
      hasLiveAmap: boolean;
    }>(`/api/v1/eta?${qs.toString()}`);
  },

  // Real-Time City Chatroom
  listCityChat: (city: string, channel?: string) => {
    const qs = new URLSearchParams({ city });
    if (channel && channel !== '全部') qs.set('channel', channel);
    return v1Fetch<{ city: string; channel: string; messages: import('../types').CityChatMessage[] }>(
      `/api/v1/chatroom/messages?${qs.toString()}`
    );
  },
  postCityChat: (payload: { city: string; channel: string; content: string; msgType?: 'text' | 'invite' | 'location' }) =>
    v1Fetch<{ message: import('../types').CityChatMessage }>('/api/v1/chatroom/messages', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // 灵枢推理与实时元搜索
  getReasoningStatus: () =>
    v1Fetch<{
      enabled: boolean;
      engineLabel: string;
      flashLabel: string;
      deepLabel: string;
      contextWindow: string;
      liveSearchCount: number;
      totalSearchCount: number;
    }>('/api/v1/reasoning/status'),
  listSearchSources: () =>
    v1Fetch<{ sources: WebSearchSourceMeta[] }>('/api/v1/search/sources'),
  runWebSearch: (payload: { query: string; city?: string; sources?: string[]; limit?: number; bypassCache?: boolean }) =>
    v1Fetch<{ search: MetaSearchResponse }>('/api/v1/search/web', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  runReasoningExplore: (payload: { query: string; city: string; radius?: number; mode?: 'flash' | 'deep'; searchSources?: string[] }) =>
    v1Fetch<{ result: ReasoningExploreResult }>('/api/v1/reasoning/explore', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  listReasoningHistory: (limit = 20) =>
    v1Fetch<{ history: ReasoningHistoryEntry[] }>(`/api/v1/reasoning/history?limit=${limit}`),
  getReasoningHistoryItem: (id: number) =>
    v1Fetch<{ result: ReasoningExploreResult }>(`/api/v1/reasoning/history/${id}`),
  deleteReasoningHistoryItem: (id: number) =>
    v1Fetch<{ deleted: boolean }>(`/api/v1/reasoning/history/${id}`, { method: 'DELETE' }),
};

export type WebSourceCategory =
  | 'news'
  | 'video'
  | 'article'
  | 'encyclopedia'
  | 'opensource'
  | 'community'
  | 'academic'
  | 'web'
  | 'local_index';

export interface WebSearchSourceMeta {
  id: string;
  label: string;
  category: WebSourceCategory;
  live: boolean;
  requiresKey: boolean;
  configured: boolean;
  description: string;
}

export interface WebSearchResultItem {
  id: string;
  title: string;
  url: string;
  snippet: string;
  sourceId: string;
  sourceLabel: string;
  category: WebSourceCategory;
  publishedAt?: string;
  freshnessDays?: number;
  relevanceScore: number;
  authorityScore: number;
  domainHost: string;
  isLive: boolean;
  metrics?: string;
}

export interface EngineExecutionStat {
  sourceId: string;
  sourceLabel: string;
  category: WebSourceCategory;
  status: 'ok' | 'cached' | 'empty' | 'error' | 'skipped';
  latencyMs: number;
  rawCount: number;
  keptCount: number;
}

export interface MetaSearchMetrics {
  totalRaw: number;
  totalUnique: number;
  freshRatioPct: number;
  diversityScore: number;
  avgRelevance: number;
  indexSize: number;
  sourceMix: Array<{ sourceId: string; label: string; category: WebSourceCategory; count: number; pct: number }>;
  freshnessBuckets: Array<{ bucket: string; count: number }>;
}

export interface MetaSearchResponse {
  query: string;
  expandedTerms: string[];
  englishQuery: string;
  latencyMs: number;
  cacheHit: boolean;
  engines: EngineExecutionStat[];
  items: WebSearchResultItem[];
  metrics: MetaSearchMetrics;
  searchedAt: string;
}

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

export interface ReasoningHistoryEntry {
  id: number;
  query: string;
  city: string;
  mode: string;
  headline: string;
  modelUsed: string;
  latencyMs: number;
  createdAt: string;
}

export interface ReasoningExploreResult {
  historyId?: number;
  query: string;
  city: string;
  radius: number;
  mode: 'flash' | 'deep';
  modelUsed: string;
  brainActive: boolean;
  latencyMs: number;
  tokenUsage: { promptTokens: number; completionTokens: number; reasoningTokens: number };
  generatedAt: string;
  headline: string;
  executiveSummary: string;
  rawReasoningContent: string;
  reasoningSteps: Array<{ step: number; title: string; thought: string; evidenceSource: string }>;
  knowledgeGraph: {
    nodes: ReasoningNode[];
    edges: Array<{ source: string; target: string; relation: string }>;
  };
  insights: Array<{
    title: string;
    category: '机会' | '盲区' | '趋势' | '避坑' | '跨界';
    confidence: number;
    detail: string;
    evidence: string;
  }>;
  unexploredDomains: Array<{
    name: string;
    whyNew: string;
    entryPath: string;
    valuePotential: string;
    difficulty: '低' | '中' | '高';
    relatedPoiNames: string[];
  }>;
  actionPlan: Array<{
    step: number;
    horizon: '今天' | '本周' | '本月';
    action: string;
    expectedOutcome: string;
    metric: string;
  }>;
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

export interface QianyuCapabilityMeta {
  name: string;
  label: string;
  category: 'foundation' | 'spatial_stats' | 'async_bigdata' | 'task_control';
  billing: 'free' | 'credits';
  description: string;
}

export interface QianyuTaskRecord {
  taskId: string;
  taskType: string;
  toolName: string;
  requestId: string;
  label: string;
  params: Record<string, unknown>;
  statusCode: number;
  statusName: string;
  result: unknown;
  errorMsg: string;
  createdAt: string;
  updatedAt: string;
}

export const qianyuApi = {
  getStatus: () =>
    v1Fetch<{
      enabled: boolean;
      connected: boolean;
      serverName: string;
      serverVersion: string;
      toolCount: number;
      tools: QianyuCapabilityMeta[];
      note: string;
    }>('/api/v1/qianyu/status'),

  // Free App deep-links
  schemaNavi: (lon: number, lat: number) =>
    v1Fetch<{ ok: boolean; schemaUrl: string; cached?: boolean }>('/api/v1/qianyu/schema-navi', {
      method: 'POST',
      body: JSON.stringify({ lon, lat }),
    }),
  schemaTaxi: (payload: { dlon: number; dlat: number; dname: string; slon?: number; slat?: number; sname?: string }) =>
    v1Fetch<{ ok: boolean; schemaUrl: string; cached?: boolean }>('/api/v1/qianyu/schema-taxi', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Foundation LBS
  geo: (address: string, city?: string) =>
    v1Fetch<{ ok: boolean; data: Record<string, unknown> }>('/api/v1/qianyu/geo', {
      method: 'POST',
      body: JSON.stringify({ address, city }),
    }),
  regeocode: (payload: { longitude?: number; latitude?: number; locations?: Array<{ longitude: number; latitude: number }>; withAoi?: boolean }) =>
    v1Fetch<{ ok: boolean; data: Record<string, unknown> }>('/api/v1/qianyu/regeocode', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  search: (payload: { keywords?: string; city?: string; queries?: Array<{ keywords: string; city?: string }>; cityLimit?: boolean; extensions?: 'base' | 'all' }) =>
    v1Fetch<{ ok: boolean; data: Record<string, unknown> }>('/api/v1/qianyu/search', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  direction: (payload: { mode: 'walking' | 'driving' | 'transit' | 'bicycling'; origin: string; destination: string; city?: string; cityd?: string }) =>
    v1Fetch<{ ok: boolean; data: Record<string, unknown> }>('/api/v1/qianyu/direction', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  ipLocation: (ip?: string) =>
    v1Fetch<{ ok: boolean; ip?: string; isPrivateIp?: boolean; data: Record<string, unknown> }>('/api/v1/qianyu/ip-location', {
      method: 'POST',
      body: JSON.stringify({ ip }),
    }),
  createPersonalMap: (payload: {
    orgName: string;
    city?: string;
    lineList: Array<{ title: string; pointInfoList: Array<{ name: string; lon: number; lat: number; poiId: string }> }>;
    sceneType?: number;
  }) =>
    v1Fetch<{ ok: boolean; data: Record<string, unknown> }>('/api/v1/qianyu/personal-map', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Sync spatial & brand analytics
  searchBrands: (brandNames: string) =>
    v1Fetch<{ ok: boolean; data: Record<string, unknown> }>('/api/v1/qianyu/brands/search', {
      method: 'POST',
      body: JSON.stringify({ brandNames }),
    }),
  poiCategoryStats: (payload: { area: Record<string, unknown>; categoryIds?: string; nameKeywords?: string }) =>
    v1Fetch<{ ok: boolean; data: Record<string, unknown> }>('/api/v1/qianyu/stats/poi-category', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  poiBrandStats: (payload: { area: Record<string, unknown>; brandCodes: string }) =>
    v1Fetch<{ ok: boolean; data: Record<string, unknown> }>('/api/v1/qianyu/stats/poi-brand', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  gridPoiCategoryStats: (payload: { area: Record<string, unknown>; categoryIds?: string; nameKeywords?: string; gridSize?: 100 | 500 }) =>
    v1Fetch<{ ok: boolean; data: Record<string, unknown> }>('/api/v1/qianyu/stats/grid-category', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  gridPoiBrandStats: (payload: { area: Record<string, unknown>; brandCodes: string; gridSize?: 100 | 500 }) =>
    v1Fetch<{ ok: boolean; data: Record<string, unknown> }>('/api/v1/qianyu/stats/grid-brand', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Async big-data submitters
  submitIsochrone: (payload: {
    location: string;
    travelTimeMinutes: number;
    transportModeCode?: 1 | 2 | 3 | 4 | 5 | 6;
    originName?: string;
    label?: string;
  }) =>
    v1Fetch<{ task: QianyuTaskRecord; raw: Record<string, unknown> }>('/api/v1/qianyu/async/isochrone', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  submitAreaSelect: (payload: { busLines: Array<{ citycode: string; keyName: string; bufferRadius?: number }>; label?: string }) =>
    v1Fetch<{ task: QianyuTaskRecord }>('/api/v1/qianyu/async/area-select', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  submitGridTraffic: (payload: { area: Record<string, unknown>; startTime: string; endTime: string; label?: string }) =>
    v1Fetch<{ task: QianyuTaskRecord }>('/api/v1/qianyu/async/grid-traffic', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  submitRoadTraffic: (payload: { area: Record<string, unknown>; startTime: string; endTime: string; label?: string }) =>
    v1Fetch<{ task: QianyuTaskRecord }>('/api/v1/qianyu/async/road-traffic', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  submitStayStats: (payload: { poiId: string; startTime: string; endTime: string; hourly?: boolean; includeProfile?: boolean; label?: string }) =>
    v1Fetch<{ task: QianyuTaskRecord }>('/api/v1/qianyu/async/stay-stats', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  submitCrowdSetCount: (payload: { query: Record<string, unknown>; label?: string }) =>
    v1Fetch<{ task: QianyuTaskRecord }>('/api/v1/qianyu/async/crowd-set-count', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  submitSingleProfile: (payload: { area: Record<string, unknown>; startTime: string; endTime: string; label?: string }) =>
    v1Fetch<{ task: QianyuTaskRecord }>('/api/v1/qianyu/async/profile/single', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  submitAggregateProfile: (payload: { locations: Array<Record<string, unknown>>; startTime: string; endTime: string; label?: string }) =>
    v1Fetch<{ task: QianyuTaskRecord }>('/api/v1/qianyu/async/profile/aggregate', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  submitBatchProfile: (payload: { ranges: Array<{ label: string; area: Record<string, unknown> }>; startTime: string; endTime: string; label?: string }) =>
    v1Fetch<{ task: QianyuTaskRecord }>('/api/v1/qianyu/async/profile/batch', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Task tracking (free)
  listTasks: () => v1Fetch<{ tasks: QianyuTaskRecord[] }>('/api/v1/qianyu/tasks'),
  refreshTask: (taskId: string, taskType?: string) =>
    v1Fetch<{ task: QianyuTaskRecord | null; status: Record<string, unknown>; result: unknown }>(
      `/api/v1/qianyu/tasks/${encodeURIComponent(taskId)}${taskType ? `?taskType=${encodeURIComponent(taskType)}` : ''}`
    ),
  getTaskResult: (taskId: string, taskType?: string) =>
    v1Fetch<{ ok: boolean; taskId: string; result: unknown }>(
      `/api/v1/qianyu/tasks/${encodeURIComponent(taskId)}/result${taskType ? `?taskType=${encodeURIComponent(taskType)}` : ''}`
    ),
};

