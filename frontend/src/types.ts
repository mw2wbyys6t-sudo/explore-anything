export type DomainId =
  | 'coffee_third_space'
  | 'book_thought'
  | 'art_exhibition'
  | 'craft_heritage'
  | 'nature_trail'
  | 'night_flavor'
  | 'sport_community'
  | 'tech_creator';

export interface DomainMeta {
  id: DomainId;
  name: string;
  shortName: string;
  color: string;
  typecodes: string[];
  keywords: string[];
  description: string;
}

export interface UnifiedPoi {
  id: string;
  name: string;
  lng: number;
  lat: number;
  address: string;
  city: string;
  adname: string;
  businessArea: string;
  type: string;
  typecode: string;
  domain: DomainId;
  domainLabel: string;
  rating: number;
  cost: number | null;
  opentime: string;
  tel: string;
  tags: string[];
  photos: { title: string; url: string }[];
  distanceMeters: number;
  estimatedMinutes: number;
  discoveryScore: number;
  discoveryReason: string;
  noveltyLevel: 'blindspot' | 'hidden_gem' | 'popular';
  isExplored: boolean;
  isChain: boolean;
  commercialBadge?: {
    type: 'partner_featured' | 'rising_potential' | 'gap_opportunity';
    label: string;
    highlight: string;
  };
  source: 'amap' | 'demo';
}

export interface IntentAnalysis {
  rawQuery: string;
  mode: 'explorer' | 'commercial';
  city: string;
  targetDomains: DomainId[];
  keywords: string[];
  attributes: string[];
  travelMode: 'walking' | 'bicycling' | 'driving';
  suggestedRadius: number;
  explanation: string;
  usedLlm: boolean;
}

export interface RadarDomainMetric {
  domain: DomainId;
  name: string;
  shortName: string;
  color: string;
  description: string;
  poiCount: number;
  avgRating: number;
  avgCost: number | null;
  exploredCount: number;
  blindSpotScore: number;
  status: 'unexplored' | 'emerging' | 'familiar';
  topPick: UnifiedPoi | null;
}

export interface CommercialAnalysisResult {
  city: string;
  districtLabel: string;
  center: { lng: number; lat: number };
  radius: number;
  targetCategory: string;
  opportunityScore: number;
  opportunityGrade: '蓝海高潜' | '差异化突围' | '稳健竞争' | '红海预警';
  saturationIndex: number;
  qualityGapIndex: number;
  catchmentVitalityIndex: number;
  competitorCount: number;
  chainSharePct: number;
  avgRating: number;
  avgCost: number | null;
  recommendedPriceBand: string;
  priceDistribution: { band: string; count: number; pct: number }[];
  ratingDistribution: { bucket: string; count: number }[];
  ecosystemComposition: { label: string; count: number; role: string }[];
  peakPeriods: { window: string; score: number; audience: string }[];
  strategicInsights: string[];
  riskWarnings: string[];
  monetizationChannels: { title: string; model: string; valueProp: string }[];
  topCompetitors: UnifiedPoi[];
  recommendedSpots: { name: string; lng: number; lat: number; reason: string; score: number }[];
  markdownReport: string;
  source: 'amap' | 'demo';
}

export interface CityPreset {
  id: string;
  name: string;
  adcode: string;
  center: { lng: number; lat: number };
  defaultZoom: number;
  tagline: string;
  hotDistricts: { name: string; lng: number; lat: number; focus: string }[];
}

export interface CityVectorFeature {
  city: string;
  water: Array<{ name: string; points: Array<[number, number]>; closed?: boolean }>;
  parks: Array<{ name: string; points: Array<[number, number]> }>;
  roads: Array<{ name: string; width: number; points: Array<[number, number]> }>;
  metros: Array<{ name: string; line: string; lng: number; lat: number }>;
  officesCount: number;
  residentialCount: number;
  transitCount: number;
}

export interface RuntimeConfigInfo {
  mode: 'live' | 'demo';
  amapWebConfigured: boolean;
  amapJsConfigured: boolean;
  amapJsKey: string;
  useSecurityProxy: boolean;
  llmEnabled: boolean;
  llmModel: string;
}

export interface FootprintRecord {
  id: number;
  poiId: string;
  name: string;
  domain: DomainId;
  typecode: string;
  city: string;
  adname: string;
  lng: number;
  lat: number;
  status: 'discovered' | 'visited' | 'saved';
  note: string;
  createdAt: string;
}

export interface CollectionRecord {
  id: number;
  title: string;
  mode: 'explorer' | 'commercial';
  city: string;
  items: {
    poiId: string;
    name: string;
    lng: number;
    lat: number;
    domain: string;
    cost: number | null;
    rating: number;
    address: string;
  }[];
  summary: string;
  createdAt: string;
}

export interface CommercialReportRecord {
  id: number;
  title: string;
  city: string;
  centerLng: number;
  centerLat: number;
  radius: number;
  category: string;
  opportunityScore: number;
  markdown: string;
  createdAt: string;
}

export interface RoutePlanResult {
  mode: 'walking' | 'bicycling' | 'driving';
  totalDistance: number;
  totalMinutes: number;
  legs: Array<{ from: string; to: string; distance: number; durationMin: number }>;
  polyline: Array<[number, number]>;
  amapRouteUri: string;
  source: 'amap' | 'demo';
}

export interface UserProfile {
  id: number;
  email: string;
  displayName: string;
  role: 'explorer' | 'commercial' | 'admin';
  defaultCity: string;
  createdAt: string;
}

export interface AuthResponse {
  ok: boolean;
  token: string;
  user: UserProfile;
  message: string;
}

export interface AvatarConfig {
  bodyType: 'slim' | 'standard' | 'athletic';
  faceShape: 'oval' | 'round' | 'sharp';
  skinTone: string;
  eyes: 'sparkle' | 'calm' | 'cat' | 'gentle';
  eyebrows: 'natural' | 'arch' | 'soft';
  mouth: 'smile' | 'grin' | 'cat_mouth' | 'cool';
  frontHair: 'bangs' | 'side_part' | 'airy' | 'spiky' | 'curtain';
  backHair: 'short' | 'bob' | 'long_straight' | 'ponytail' | 'twin_tails';
  hairColor: string;
  top: 'hoodie' | 'shirt' | 'tee' | 'knit' | 'sailor';
  topColor: string;
  bottom: 'jeans' | 'shorts' | 'skirt' | 'cargo';
  coat: 'none' | 'trench' | 'denim_jacket' | 'cardigan';
  shoes: 'sneakers' | 'boots' | 'loafers';
  hat: 'none' | 'beret' | 'cap' | 'beanie';
  glasses: 'none' | 'round' | 'square' | 'sunglasses';
  earrings: 'none' | 'stud' | 'hoop';
  bag: 'none' | 'crossbody' | 'backpack' | 'camera_bag';
  accessory: 'none' | 'camera' | 'headphones' | 'scarf';
  bgColor: string;
  vrmModel?: 'vroid_a' | 'vroid_b' | 'vroid_c';
  expression?: 'neutral' | 'happy' | 'relaxed' | 'surprised';
  lighting?: 'studio' | 'sunset' | 'sakura' | 'cyber';
  cameraView?: 'bust' | 'full';
}

export interface UserFullProfile extends UserProfile {
  bio: string;
  ageRange: string;
  residentCity: string;
  interests: string[];
  travelPreferences: string[];
  budgetPref: string;
  socialPref: string;
  showOnMap: boolean;
  showCity: boolean;
  avatarConfig: AvatarConfig;
  status?: 'active' | 'banned';
}

export type ActivityCategory =
  | '旅游'
  | '美食'
  | '摄影'
  | '运动'
  | '看展'
  | '桌游'
  | '咖啡社交'
  | '其他';

export interface ActivityRecord {
  id: number;
  creatorId: number;
  creatorName: string;
  creatorAvatar: AvatarConfig;
  title: string;
  coverUrl: string;
  category: ActivityCategory;
  timeType: 'instant' | 'short' | 'long';
  description: string;
  placeName: string;
  poiId: string;
  city: string;
  address: string;
  lng: number;
  lat: number;
  startTime: string;
  endTime: string;
  capacity: number;
  memberCount: number;
  waitlistCount: number;
  budgetPerPerson: number;
  conditions: string;
  isPaid: boolean;
  price: number;
  needsApproval: boolean;
  contactInfo: string;
  status: string;
  isMerchantActivity: boolean;
  isAd: boolean;
  joinedByMe?: boolean;
  myStatus?: 'approved' | 'pending' | 'waitlist' | 'rejected' | null;
  createdAt: string;
}

export interface ActivityMemberRecord {
  id: number;
  activityId: number;
  userId: number;
  nickname: string;
  avatarConfig: AvatarConfig;
  interests: string[];
  status: 'approved' | 'pending' | 'waitlist' | 'rejected';
  joinedAt: string;
}

export interface TripStopRecord {
  id?: number;
  tripId?: number;
  dayIndex: number;
  orderIndex: number;
  poiId: string;
  name: string;
  address: string;
  category: string;
  lng: number;
  lat: number;
  estimatedCost: number;
  durationMinutes: number;
  note: string;
  source: 'amap' | 'db' | 'manual';
}

export interface TripRecord {
  id: number;
  userId: number;
  title: string;
  city: string;
  startDate: string;
  endDate: string;
  budget: number;
  preferences: string[];
  transportMode: 'walking' | 'bicycling' | 'driving' | 'transit';
  source: 'manual' | 'ai';
  aiSummary: string;
  budgetBasis: string;
  stops: TripStopRecord[];
  createdAt: string;
}

export interface MomentPostRecord {
  id: number;
  userId: number;
  nickname: string;
  avatarConfig: AvatarConfig;
  content: string;
  images: string[];
  city: string;
  placeName: string;
  poiId: string;
  lng: number | null;
  lat: number | null;
  activityId: number | null;
  activityTitle?: string;
  likesCount: number;
  commentsCount: number;
  likedByMe: boolean;
  favoritedByMe: boolean;
  createdAt: string;
}

export interface PartnerRecommendation {
  user: UserFullProfile;
  score: number;
  breakdown: {
    interest: number;
    time: number;
    destination: number;
    budget: number;
  };
  commonInterests: string[];
  relationStatus: 'none' | 'following' | 'requested' | 'connected' | 'blocked';
}

export interface AgentToolTrace {
  tool: string;
  input: Record<string, unknown>;
  summary: string;
  ok: boolean;
}

export interface AgentChatResponse {
  reply: string;
  toolTraces: AgentToolTrace[];
  extractedNeeds?: {
    city: string;
    days: number;
    budget: number | null;
    interests: string[];
    transport: 'walking' | 'bicycling' | 'driving' | 'transit';
    wantPartners: boolean;
  };
  suggestedTrip?: {
    title: string;
    city: string;
    budget: number;
    estimatedTotalCost: number;
    budgetBasis: string;
    transportMode: 'walking' | 'bicycling' | 'driving' | 'transit';
    stops: TripStopRecord[];
    routeSummary: string;
  };
  matchedActivities?: ActivityRecord[];
  matchedPartners?: PartnerRecommendation[];
  warnings: string[];
  knowledgeSources?: string[];
}

export interface PublicMapUser {
  userId: number;
  nickname: string;
  city: string;
  interests: string[];
  bio: string;
  avatarConfig: AvatarConfig;
  lng: number;
  lat: number;
}

export interface EtaModeItem {
  mode: 'walking' | 'bicycling' | 'transit' | 'driving';
  label: string;
  durationMinutes: number;
  distanceMeters: number;
  costEstimate: number;
  source: 'amap' | 'estimate';
}

export interface RadarBlip {
  id: string;
  kind: 'user' | 'activity' | 'intel';
  refId: number;
  name: string;
  subtitle: string;
  category: string;
  city: string;
  lng: number;
  lat: number;
  distanceMeters: number;
  bearingDeg: number;
  statusText: string;
  online: boolean;
  isLivePresence: boolean;
  avatarConfig?: AvatarConfig;
  slotsLeft?: number;
  capacity?: number;
  budgetPerPerson?: number;
  startTime?: string;
  isVerified?: boolean;
  sourceLabel: string;
  vrSceneId: string;
  eta: {
    walkingMinutes: number;
    bicyclingMinutes: number;
    transitMinutes: number;
    drivingMinutes: number;
    recommendedMode: 'walking' | 'bicycling' | 'transit' | 'driving';
    recommendedMinutes: number;
    recommendedLabel: string;
    source: 'estimate';
  };
}

export interface UserPresenceInfo {
  city: string;
  lng?: number;
  lat?: number;
  statusText: string;
  activityIntent?: string;
  visible: boolean;
  updatedAt: string;
}

export interface CityChatMessage {
  id: number;
  city: string;
  channel: string;
  userId: number;
  nickname: string;
  avatarConfig: AvatarConfig;
  content: string;
  msgType: 'text' | 'invite' | 'location';
  createdAt: string;
}



