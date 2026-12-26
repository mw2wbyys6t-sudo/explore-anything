<script setup lang="ts">
import { Footprints, Hand, Navigation, Sparkles, Square } from 'lucide-vue-next';
import { Motion } from 'motion-v';
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { api } from '../../api/client';
import { qianyuApi, v1Api } from '../../api/v1';
import type { ActivityRecord, AvatarConfig, MomentPostRecord, PublicMapUser, RuntimeConfigInfo, UnifiedPoi } from '../../types';
import { shortName, toast } from '../../utils/human';
import { getSavedTimbre, speakText, stopSpeaking } from '../../utils/voiceEngine';
import AnimeAvatar from './AnimeAvatar.vue';
import Avatar3D from './Avatar3D.vue';
import CommunityComments from './CommunityComments.vue';
import NearbyRadarPanel from './NearbyRadarPanel.vue';

/*
 * 漫游·地图 —— 高德开放平台能力集中展示：
 *  JS API 2.0 + 插件：Geolocation 定位 / Geocoder 逆地理（当前所在区）/ Weather 实时天气 /
 *  MarkerCluster 点聚合 / HeatMap 打卡热力 / Circle 步行 15 分钟可达圈 / Polyline 路线绘制
 *  Web 服务（经后端代理，保护 Key）：POI 关键字 & 周边搜索、步行/骑行/驾车/公交 四种路线对比、天气兜底
 *  任一环节失败都会降级：JS 失败 → 用后端数据 + 列表；定位失败 → 城市中心；天气失败 → 隐藏卡片
 */

const props = defineProps<{
  city: string;
  signedIn?: boolean;
  config: RuntimeConfigInfo | null;
  avatarConfig?: Partial<AvatarConfig> | null;
  focusTarget?: {
    city: string;
    placeName?: string;
    lng?: number;
    lat?: number;
    routeStops?: Array<{ name: string; lng: number; lat: number }>;
  } | null;
  isochroneOverlay?: { label: string; geojson: Record<string, unknown> } | null;
}>();
const emit = defineEmits<{
  (e: 'openActivity', id: number): void;
  (e: 'openCreateActivity'): void;
  (e: 'openVr', sceneId: string, title: string): void;
  (e: 'openReport', keyword?: string): void;
  (e: 'openProfile', poi: { poiId: string; name: string; lng: number; lat: number }): void;
  (e: 'cityChange', city: string): void;
  (e: 'clearIsochrone'): void;
  (e: 'requireLogin'): void;
  (e: 'consumeFocus'): void;
}>();

const showRadarOverlay = ref(false);
const CITY_VR_MAP: Record<string, string> = {
  杭州: 'hangzhou-westlake',
  成都: 'chengdu-yulin',
  上海: 'shanghai-westbund',
  北京: 'beijing-798',
  广州: 'chengdu-yulin',
  深圳: 'shanghai-westbund',
};

function quickEtaLabel(dest: { lng: number; lat: number }) {
  const m = distance(origin.value, dest);
  const road = Math.max(50, m * 1.24);
  if (m <= 1200) return `步行约 ${Math.max(1, Math.round(road / 78))} 分钟`;
  if (m <= 4200) return `骑行约 ${Math.max(1, Math.round(road / 235))} 分钟`;
  if (m <= 12000) return `地铁约 ${Math.max(4, Math.round(road / 310) + 6)} 分钟`;
  return `驾车约 ${Math.max(5, Math.round(road / 480) + 3)} 分钟`;
}

type Mode = 'explore' | 'social' | 'data';
type RouteMode = 'walking' | 'bicycling' | 'driving' | 'transit';
const mapMode = ref<Mode>('explore');
const searchQuery = ref('咖啡');
const pois = ref<UnifiedPoi[]>([]);
const activities = ref<ActivityRecord[]>([]);
const mapUsers = ref<PublicMapUser[]>([]);
const checkins = ref<MomentPostRecord[]>([]);
const selectedPoi = ref<UnifiedPoi | null>(null);
const loading = ref(false);
const mapReady = ref(false);
const mapFailed = ref(false);

const CITY_CENTERS: Record<string, { lng: number; lat: number }> = {
  杭州: { lng: 120.1551, lat: 30.2588 },
  上海: { lng: 121.4737, lat: 31.2304 },
  成都: { lng: 104.0668, lat: 30.657 },
  北京: { lng: 116.4074, lat: 39.9042 },
  广州: { lng: 113.2644, lat: 23.1291 },
  深圳: { lng: 114.0579, lat: 22.5431 },
};
const center = ref({ ...(CITY_CENTERS[props.city] ?? CITY_CENTERS['杭州']) });
const me = ref<{ lng: number; lat: number; source: 'gps' | 'ip' | 'city' } | null>(null);
const locateBusy = ref(false);
const district = ref('');
const weather = ref<{ text: string; temp: string; wind: string; humidity: string; tip: string } | null>(null);
const showWalkCircle = ref(true);
const routes = ref<Array<{ mode: RouteMode; label: string; distance: number; duration: number; polyline: Array<[number, number]> }>>([]);
const routing = ref(false);
const activeRoute = ref<RouteMode | null>(null);

const QUICK = ['咖啡', '书店', '小吃', '公园', '展览', '酒馆'];
const ROUTE_LABEL: Record<RouteMode, string> = { walking: '走路', bicycling: '骑车', driving: '打车', transit: '公交地铁' };
const mapContainerRef = ref<HTMLDivElement | null>(null);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
let map: Any = null;
let cluster: Any = null;
let heat: Any = null;
let walkCircle: Any = null;
let meMarker: Any = null;
let routeLine: Any = null;
let plainMarkers: Any[] = [];
const AMapG = () => (window as Any).AMap as Any;

const origin = computed(() => me.value ?? { ...center.value, source: 'city' as const });

/** 15 分钟步行可达圈：按 4.8km/h 的城市平均步速 ≈ 1200 米（直线估算，实际受路网影响） */
const WALK_RADIUS = 1200;
const withinWalk = computed(() =>
  pois.value.filter((p) => distance(origin.value, p) <= WALK_RADIUS).length
);

/** 简单的“区域分析”：按行政区统计 POI 数量与平均评分，用于数据模式 */
const districtStats = computed(() => {
  const m = new Map<string, { n: number; rating: number }>();
  for (const p of pois.value) {
    const k = p.adname || '未知';
    const cur = m.get(k) ?? { n: 0, rating: 0 };
    cur.n += 1;
    cur.rating += p.rating || 0;
    m.set(k, cur);
  }
  return [...m.entries()]
    .map(([name, v]) => ({ name, n: v.n, avg: v.n ? v.rating / v.n : 0 }))
    .sort((a, b) => b.n - a.n)
    .slice(0, 5);
});
const maxStat = computed(() => Math.max(1, ...districtStats.value.map((d) => d.n)));

function distance(a: { lng: number; lat: number }, b: { lng: number; lat: number }) {
  const R = 6371000;
  const toR = (d: number) => (d * Math.PI) / 180;
  const dLat = toR(b.lat - a.lat);
  const dLng = toR(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toR(a.lat)) * Math.cos(toR(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
function fmtDist(m: number) {
  return m < 1000 ? `${Math.round(m)} 米` : `${(m / 1000).toFixed(1)} 公里`;
}
function fmtDur(s: number) {
  const m = Math.round(s / 60);
  return m < 60 ? `${m} 分钟` : `${Math.floor(m / 60)} 小时 ${m % 60} 分`;
}

function weatherTip(text: string, temp: number) {
  if (/雨/.test(text)) return '有雨，带把伞。适合找家书店或咖啡馆坐着。';
  if (/雪/.test(text)) return '下雪了，路滑慢点走，拍照倒是好时候。';
  if (temp >= 32) return '挺热的，尽量走树荫，午后别在外面晒太久。';
  if (temp <= 5) return '有点冷，多穿一件，热乎的小吃会很香。';
  if (/晴/.test(text)) return '天气不错，傍晚的光会很好看。';
  return '天气还行，随便走走都舒服。';
}

async function loadWeather() {
  weather.value = null;
  const fromBackend = async () => {
    const r = await v1Api.getWeather(props.city).catch(() => null);
    const w = r?.weather;
    if (w?.weather) {
      const t = Number(w.temperature);
      weather.value = { text: w.weather, temp: String(w.temperature), wind: `${w.winddirection ?? ''}风 ${w.windpower ?? ''}级`, humidity: String(w.humidity ?? '-'), tip: weatherTip(w.weather, t) };
    }
  };
  const AMap = AMapG();
  if (AMap?.Weather) {
    try {
      new AMap.Weather().getLive(props.city, (err: unknown, d: Any) => {
        if (!err && d?.weather) {
          weather.value = { text: d.weather, temp: String(d.temperature), wind: `${d.windDirection}风 ${d.windPower}级`, humidity: String(d.humidity), tip: weatherTip(d.weather, Number(d.temperature)) };
        } else void fromBackend();
      });
      return;
    } catch {
      // fall through
    }
  }
  await fromBackend();
}

function wgs84ToGcj02(lng: number, lat: number): [number, number] {
  // Outside China bounding box: return untouched
  if (lng < 72.004 || lng > 137.8347 || lat < 0.8293 || lat > 55.8271) return [lng, lat];
  const a = 6378245.0;
  const ee = 0.006693421622965943;
  const tLat = (x: number, y: number) => {
    let r = -100.0 + 2.0 * x + 3.0 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * Math.sqrt(Math.abs(x));
    r += ((20.0 * Math.sin(6.0 * x * Math.PI) + 20.0 * Math.sin(2.0 * x * Math.PI)) * 2.0) / 3.0;
    r += ((20.0 * Math.sin(y * Math.PI) + 40.0 * Math.sin((y / 3.0) * Math.PI)) * 2.0) / 3.0;
    r += ((160.0 * Math.sin((y / 12.0) * Math.PI) + 320 * Math.sin((y * Math.PI) / 30.0)) * 2.0) / 3.0;
    return r;
  };
  const tLng = (x: number, y: number) => {
    let r = 300.0 + x + 2.0 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * Math.sqrt(Math.abs(x));
    r += ((20.0 * Math.sin(6.0 * x * Math.PI) + 20.0 * Math.sin(2.0 * x * Math.PI)) * 2.0) / 3.0;
    r += ((20.0 * Math.sin(x * Math.PI) + 40.0 * Math.sin((x / 3.0) * Math.PI)) * 2.0) / 3.0;
    r += ((150.0 * Math.sin((x / 12.0) * Math.PI) + 300.0 * Math.sin((x / 30.0) * Math.PI)) * 2.0) / 3.0;
    return r;
  };
  let dLat = tLat(lng - 105.0, lat - 35.0);
  let dLng = tLng(lng - 105.0, lat - 35.0);
  const radLat = (lat / 180.0) * Math.PI;
  let magic = Math.sin(radLat);
  magic = 1 - ee * magic * magic;
  const sqrtMagic = Math.sqrt(magic);
  dLat = (dLat * 180.0) / (((a * (1 - ee)) / (magic * sqrtMagic)) * Math.PI);
  dLng = (dLng * 180.0) / ((a / sqrtMagic) * Math.cos(radLat) * Math.PI);
  return [Number((lng + dLng).toFixed(6)), Number((lat + dLat).toFixed(6))];
}

function isInChina(lng: number, lat: number): boolean {
  return lng >= 72.004 && lng <= 137.8347 && lat >= 0.8293 && lat <= 55.8271;
}

async function reverseGeocode() {
  const o = origin.value;
  const AMap = AMapG();
  if (AMap?.Geocoder) {
    try {
      new AMap.Geocoder({ city: props.city }).getAddress([o.lng, o.lat], (status: string, r: Any) => {
        if (status === 'complete' && r?.regeocode) {
          const c = r.regeocode.addressComponent ?? {};
          district.value = [c.district, c.township, c.street].filter(Boolean).join(' · ') || r.regeocode.formattedAddress || '';
        }
      });
      return;
    } catch {
      // fall through to backend proxy
    }
  }
  try {
    const r = await api.regeo(o.lng, o.lat, props.city);
    const label = [r.district, r.businessArea].filter(Boolean).join(' · ') || r.formattedAddress || r.city || '';
    if (label) district.value = label;
  } catch {
    // keep previous label quietly
  }
}

function applyLocatedPosition(lng: number, lat: number, source: 'gps' | 'ip' | 'city', toastMsg?: string, tone: 'ok' | 'warn' = 'ok') {
  me.value = { lng, lat, source };
  center.value = { lng, lat };
  fitTileBounds([[lng, lat]], { maxZoom: source === 'gps' ? 15 : source === 'ip' ? 12 : 13 });
  map?.setZoomAndCenter(source === 'gps' ? 15 : 13, [lng, lat]);
  drawMe();
  void reverseGeocode();
  void searchNearby();
  if (toastMsg) toast(toastMsg, tone);
}

function locateMe() {
  if (locateBusy.value) return;
  locateBusy.value = true;

  const finish = () => {
    locateBusy.value = false;
  };

  const done = (lng: number, lat: number, source: 'gps' | 'ip' | 'city', msg?: string, tone: 'ok' | 'warn' = 'ok') => {
    applyLocatedPosition(lng, lat, source, msg, tone);
    finish();
  };

  const fallbackViaIpOrCity = async () => {
    try {
      const r = await qianyuApi.ipLocation();
      const d = (r.data || {}) as Record<string, unknown>;
      const cityName = String(d.city || '').replace(/市$/, '');
      const ipLng = Number(d.lng);
      const ipLat = Number(d.lat);
      if (cityName && CITY_CENTERS[cityName]) {
        const c = CITY_CENTERS[cityName];
        if (cityName !== props.city) emit('cityChange', cityName);
        done(c.lng, c.lat, 'ip', `已按网络位置定位到 ${cityName}，周边按距离排序`);
        return;
      }
      if (Number.isFinite(ipLng) && Number.isFinite(ipLat) && ipLng > 0 && ipLat > 0) {
        done(ipLng, ipLat, 'ip', `已按网络位置定位到 ${cityName || '附近区域'}`);
        return;
      }
    } catch {
      // fall through to current city center
    }
    const c = CITY_CENTERS[props.city] ?? CITY_CENTERS['杭州'];
    done(c.lng, c.lat, 'city', `未获取到精确定位，已回到${props.city}中心`, 'warn');
  };

  const AMap = AMapG();
  if (AMap?.Geolocation) {
    try {
      new AMap.Geolocation({ enableHighAccuracy: true, timeout: 6000 }).getCurrentPosition((status: string, r: Any) => {
        if (status === 'complete' && r?.position) {
          done(r.position.lng, r.position.lat, 'gps', '已定位到你的当前位置，周边结果按距离排序');
        } else {
          browserLocate(
            (lng, lat) => done(lng, lat, 'gps', '已定位到你的当前位置，周边结果按距离排序'),
            () => void fallbackViaIpOrCity()
          );
        }
      });
      return;
    } catch {
      // fall through
    }
  }
  browserLocate(
    (lng, lat) => done(lng, lat, 'gps', '已定位到你的当前位置，周边结果按距离排序'),
    () => void fallbackViaIpOrCity()
  );
}

function browserLocate(done: (lng: number, lat: number) => void, fallback: () => void) {
  if (!navigator.geolocation) return fallback();
  navigator.geolocation.getCurrentPosition(
    (p) => {
      const [rawLng, rawLat] = [p.coords.longitude, p.coords.latitude];
      // If browser reports a coordinate outside China (e.g. overseas VPN / cloud sandbox), fall back to IP/city
      if (!isInChina(rawLng, rawLat)) {
        fallback();
        return;
      }
      const [lng, lat] = wgs84ToGcj02(rawLng, rawLat);
      done(lng, lat);
    },
    fallback,
    { enableHighAccuracy: true, timeout: 6000, maximumAge: 60_000 }
  );
}

async function searchKeyword() {
  loading.value = true;
  try {
    const r = await v1Api.searchPlaces(searchQuery.value || '景点', props.city);
    pois.value = r.places;
    if (!r.places.length) toast(`没搜到“${searchQuery.value}”，换个说法试试？`, 'warn');
  } catch {
    toast('搜索暂时不可用，稍后再试', 'warn');
  } finally {
    loading.value = false;
    renderPois();
  }
}

async function searchNearby() {
  loading.value = true;
  try {
    const o = origin.value;
    const r = await v1Api.nearbyPlaces(o.lng, o.lat, searchQuery.value, props.city, 2000);
    pois.value = r.places.sort((a, b) => distance(o, a) - distance(o, b));
  } catch {
    await searchKeyword();
    return;
  } finally {
    loading.value = false;
  }
  renderPois();
}

async function loadSocial() {
  const [actRes, userRes, postRes] = await Promise.all([
    v1Api.listActivities({ city: props.city }).catch(() => ({ activities: [] as ActivityRecord[] })),
    v1Api.getMapUsers(props.city).catch(() => ({ users: [] as PublicMapUser[] })),
    v1Api.listPosts(props.city).catch(() => ({ posts: [] as MomentPostRecord[] })),
  ]);
  activities.value = actRes.activities;
  mapUsers.value = userRes.users;
  checkins.value = postRes.posts.filter((p) => p.lng != null && p.lat != null);
  renderHeat();
}

async function compareRoutes(p: UnifiedPoi) {
  routing.value = true;
  routes.value = [];
  tripWaypoints.value = [];
  activeRoute.value = null;
  const o = origin.value;
  // Auto-zoom immediately so user watches route planning unfold in frame
  fitTileBounds([[o.lng, o.lat], [p.lng, p.lat]], { maxZoom: 15 });
  const modes: RouteMode[] = ['walking', 'bicycling', 'transit', 'driving'];
  const res = await Promise.all(
    modes.map((m) =>
      v1Api
        .planRoute(o.lng, o.lat, p.lng, p.lat, m, props.city)
        .then((r) => ({ mode: m, label: ROUTE_LABEL[m], distance: r.route?.distance ?? 0, duration: r.route?.duration ?? 0, polyline: r.route?.polyline ?? [] }))
        .catch(() => null)
    )
  );
  routes.value = res.filter((x): x is NonNullable<typeof x> => !!x && x.duration > 0);
  routing.value = false;
  if (!routes.value.length) toast('路线暂时算不出来，可以先按直线距离估一下', 'warn');
  else showRoute(fastest.value!.mode);
}
const fastest = computed(() => (routes.value.length ? [...routes.value].sort((a, b) => a.duration - b.duration)[0] : null));
function routeAdvice() {
  const w = routes.value.find((r) => r.mode === 'walking');
  const f = fastest.value;
  if (!f) return '';
  if (w && w.duration <= 20 * 60) return `走过去 ${fmtDur(w.duration)}，不远，顺路还能看看街边的店。`;
  if (f.mode === 'bicycling') return '骑车最快，路边找辆共享单车就行。';
  if (f.mode === 'transit') return '坐地铁/公交最稳，高峰期也不太会堵。';
  return `打车最快（约 ${fmtDur(f.duration)}），但晚高峰可能翻倍。`;
}

const isoBusy = ref(false);

async function submitPoiIsochrone(p: UnifiedPoi) {
  isoBusy.value = true;
  try {
    await qianyuApi.submitIsochrone({
      location: `${p.lng.toFixed(6)},${p.lat.toFixed(6)}`,
      travelTimeMinutes: 15,
      transportModeCode: 2,
      originName: p.name,
      label: `${p.name} 15分钟步行出行圈`,
    });
    toast('已开始测算步行出行圈，稍后可在「选址与 ROI 报告 → 商圈与客群」查看并叠加到地图');
  } catch (err) {
    toast(err instanceof Error ? err.message : '请先登录后再测算出行圈', 'warn');
  } finally {
    isoBusy.value = false;
  }
}

function selectPoi(p: UnifiedPoi) {
  selectedPoi.value = p;
  aoiInfo.value = null;
  routes.value = [];
  tripWaypoints.value = [];
  activeRoute.value = null;
  if (routeLine && map) {
    map.remove(routeLine);
    routeLine = null;
  }
  fitTileBounds([[p.lng, p.lat]], { maxZoom: Math.max(tileZoom.value, 14) });
  map?.setZoomAndCenter(16, [p.lng, p.lat]);
}

const aoiInfo = ref<{ poiId: string; formattedAddress: string; aoiName: string; district: string } | null>(null);
const aoiBusy = ref(false);
const ipBusy = ref(false);
const geoBusy = ref(false);
let isoPolygonOverlay: Any = null;

async function locateByIp() {
  if (ipBusy.value) return;
  ipBusy.value = true;
  try {
    const r = await qianyuApi.ipLocation();
    const d = (r.data || {}) as Record<string, unknown>;
    const cityName = String(d.city || '').replace(/市$/, '');
    const ipLng = Number(d.lng);
    const ipLat = Number(d.lat);
    if (cityName && CITY_CENTERS[cityName]) {
      const c = CITY_CENTERS[cityName];
      if (cityName !== props.city) emit('cityChange', cityName);
      applyLocatedPosition(c.lng, c.lat, 'ip', `已自动识别并切换至 ${cityName}`);
      return;
    }
    if (Number.isFinite(ipLng) && Number.isFinite(ipLat) && ipLng > 0 && ipLat > 0) {
      applyLocatedPosition(ipLng, ipLat, 'ip', `已自动识别并定位至 ${cityName || '当前城市'}`);
      return;
    }
    // Graceful fallback when running on local/overseas network without domestic IP match
    const settled = await new Promise<boolean>((resolve) => {
      browserLocate(
        (lng, lat) => {
          applyLocatedPosition(lng, lat, 'gps', '已通过设备位置识别当前区域');
          resolve(true);
        },
        () => resolve(false)
      );
    });
    if (!settled) {
      const c = CITY_CENTERS[props.city] ?? CITY_CENTERS['杭州'];
      applyLocatedPosition(c.lng, c.lat, 'city', `当前网络未能识别国内城市，已定位到${props.city}中心`, 'warn');
    }
  } catch (err) {
    toast(err instanceof Error ? err.message : '自动定城暂时不可用，请稍后再试', 'warn');
  } finally {
    ipBusy.value = false;
  }
}

async function locateByGeoAddress() {
  const addr = searchQuery.value.trim();
  if (!addr) return;
  geoBusy.value = true;
  try {
    const r = await qianyuApi.geo(addr, props.city);
    const d = (r.data || {}) as Record<string, unknown>;
    const list = Array.isArray(d.geocodes) ? (d.geocodes as Array<Record<string, unknown>>) : [];
    const hit = list[0];
    const coord = (hit?.coordinate || {}) as { longitude?: number; latitude?: number };
    const [lngS, latS] = String(hit?.location || '').split(',');
    const lng = typeof coord.longitude === 'number' ? coord.longitude : Number(lngS);
    const lat = typeof coord.latitude === 'number' ? coord.latitude : Number(latS);
    if (Number.isFinite(lng) && Number.isFinite(lat)) {
      center.value = { lng, lat };
      map?.setZoomAndCenter(16, [lng, lat]);
      toast(`已定位至：${String(hit?.formattedAddress || addr)}`);
    } else {
      toast('未找到精确位置，请补充路名或门牌号', 'warn');
    }
  } catch (err) {
    toast(err instanceof Error ? err.message : '请先登录后再定位地址', 'warn');
  } finally {
    geoBusy.value = false;
  }
}

async function resolvePoiAoi(p: UnifiedPoi) {
  aoiBusy.value = true;
  try {
    const r = await qianyuApi.regeocode({ longitude: p.lng, latitude: p.lat, withAoi: true });
    const d = (r.data || {}) as Record<string, unknown>;
    const comp = (d.addressComponent || d.address_component || {}) as Record<string, unknown>;
    const aois = Array.isArray(d.aois) ? (d.aois as Array<Record<string, unknown>>) : [];
    aoiInfo.value = {
      poiId: p.id,
      formattedAddress: String(d.formattedAddress || d.formatted_address || p.address || ''),
      district: String(comp.district || p.adname || ''),
      aoiName: String(aois[0]?.name || d.aoiName || ''),
    };
    toast(aoiInfo.value.aoiName ? `所属片区：${aoiInfo.value.aoiName}` : '已更新所在片区信息');
  } catch (err) {
    toast(err instanceof Error ? err.message : '请先登录后再查看所属片区', 'warn');
  } finally {
    aoiBusy.value = false;
  }
}

function extractIsoRings(geojson: Record<string, unknown> | undefined): Array<Array<[number, number]>> {
  if (!geojson) return [];
  const rings: Array<Array<[number, number]>> = [];
  const pushCoords = (coords: unknown) => {
    if (!Array.isArray(coords) || !coords.length) return;
    if (typeof coords[0]?.[0] === 'number') {
      rings.push(coords.map((pt: number[]) => [Number(pt[0]), Number(pt[1])] as [number, number]));
    } else if (Array.isArray(coords[0])) {
      pushCoords(coords[0]);
    }
  };
  const gType = geojson.type;
  if (gType === 'Polygon') pushCoords(geojson.coordinates);
  else if (gType === 'MultiPolygon' && Array.isArray(geojson.coordinates)) {
    for (const poly of geojson.coordinates) pushCoords(poly);
  } else if (gType === 'Feature' && geojson.geometry && typeof geojson.geometry === 'object') {
    rings.push(...extractIsoRings(geojson.geometry as Record<string, unknown>));
  } else if (gType === 'FeatureCollection' && Array.isArray(geojson.features)) {
    for (const f of geojson.features) {
      if (f && typeof f === 'object') rings.push(...extractIsoRings(f as Record<string, unknown>));
    }
  }
  return rings;
}

const isochroneRings = computed(() => extractIsoRings(props.isochroneOverlay?.geojson));

function renderIsochroneOnAmap() {
  const AMap = AMapG();
  if (!map || !AMap) return;
  if (isoPolygonOverlay) {
    map.remove(isoPolygonOverlay);
    isoPolygonOverlay = null;
  }
  const ring = isochroneRings.value[0];
  if (!ring || ring.length < 3) return;
  isoPolygonOverlay = new AMap.Polygon({
    path: ring,
    fillColor: '#10b981',
    fillOpacity: 0.16,
    strokeColor: '#059669',
    strokeWeight: 2.5,
  });
  map.add(isoPolygonOverlay);
  map.setFitView([isoPolygonOverlay]);
}

watch(
  () => props.isochroneOverlay,
  () => {
    renderIsochroneOnAmap();
    const ring = isochroneRings.value[0];
    if (ring && ring.length >= 3) {
      const avgLng = ring.reduce((s, p) => s + p[0], 0) / ring.length;
      const avgLat = ring.reduce((s, p) => s + p[1], 0) / ring.length;
      center.value = { lng: avgLng, lat: avgLat };
      fitTileBounds(ring, { padTop: 150, padBottom: 90, maxZoom: 15 });
    }
  },
  { deep: true }
);

// ---------------- 地图渲染 ----------------
function renderPois() {
  const AMap = AMapG();
  if (!map || !AMap) return;
  if (cluster) {
    cluster.setMap(null);
    cluster = null;
  }
  if (plainMarkers.length) {
    map.remove(plainMarkers);
    plainMarkers = [];
  }
  if (mapMode.value !== 'explore') return;
  const points = pois.value.map((p) => ({ lnglat: [p.lng, p.lat], poi: p }));
  if (AMap.MarkerCluster) {
    cluster = new AMap.MarkerCluster(map, points, {
      gridSize: 60,
      renderMarker: (ctx: Any) => {
        const p = ctx.data[0].poi as UnifiedPoi;
        ctx.marker.setContent(`<div class="cm-pin" title="${p.name}"><span>${p.name.slice(0, 8)}</span></div>`);
        ctx.marker.setOffset(new AMap.Pixel(-12, -30));
        ctx.marker.on('click', () => selectPoi(p));
      },
    });
  } else {
    plainMarkers = pois.value.map((p) => {
      const mk = new AMap.Marker({ position: [p.lng, p.lat], title: p.name });
      mk.on('click', () => selectPoi(p));
      return mk;
    });
    map.add(plainMarkers);
  }
  if (pois.value.length && !me.value) map.setFitView(null, false, [80, 80, 380, 80]);
}

function drawMe() {
  const AMap = AMapG();
  if (!map || !AMap) return;
  const o = origin.value;
  if (meMarker) map.remove(meMarker);
  meMarker = new AMap.Marker({ position: [o.lng, o.lat], content: '<div class="cm-me"></div>', offset: new AMap.Pixel(-9, -9), zIndex: 200 });
  map.add(meMarker);
  if (walkCircle) map.remove(walkCircle);
  walkCircle = null;
  if (showWalkCircle.value) {
    walkCircle = new AMap.Circle({ center: [o.lng, o.lat], radius: WALK_RADIUS, strokeColor: '#2563eb', strokeOpacity: 0.5, strokeWeight: 1.5, strokeStyle: 'dashed', fillColor: '#3b82f6', fillOpacity: 0.07, bubble: true });
    map.add(walkCircle);
  }
  map.setZoomAndCenter(15, [o.lng, o.lat]);
}

function renderHeat() {
  const AMap = AMapG();
  if (!map || !AMap) return;
  if (mapMode.value !== 'data') {
    heat?.hide?.();
    return;
  }
  // 热力来源：真实打卡笔记（权重高）+ 活动地点 + 公开位置用户 + 当前 POI（权重低）
  const data = [
    ...checkins.value.map((p) => ({ lng: p.lng!, lat: p.lat!, count: 6 + p.likesCount })),
    ...activities.value.map((a) => ({ lng: a.lng, lat: a.lat, count: 4 + a.memberCount })),
    ...mapUsers.value.map((u) => ({ lng: u.lng, lat: u.lat, count: 3 })),
    ...pois.value.map((p) => ({ lng: p.lng, lat: p.lat, count: Math.max(1, Math.round(p.rating)) })),
  ];
  try {
    if (!heat && AMap.HeatMap) heat = new AMap.HeatMap(map, { radius: 32, opacity: [0, 0.75] });
    heat?.setDataSet({ data, max: 12 });
    heat?.show?.();
  } catch {
    // 热力插件不可用时静默降级，右侧统计仍然可看
  }
}

function showRoute(mode: RouteMode) {
  const AMap = AMapG();
  activeRoute.value = mode;
  routeAnimKey.value += 1;
  const r = routes.value.find((x) => x.mode === mode);
  if (r?.polyline.length) {
    fitTileBounds(r.polyline);
  }
  if (!map || !AMap || !r?.polyline.length) return;
  if (routeLine) map.remove(routeLine);
  routeLine = new AMap.Polyline({
    path: r.polyline,
    strokeColor: ROUTE_COLOR[mode],
    strokeWeight: 6,
    strokeOpacity: 0.9,
    lineJoin: 'round',
    lineCap: 'round',
    showDir: true,
    isOutline: true,
    outlineColor: '#ffffff',
    borderWeight: 2,
  });
  map.add(routeLine);
  map.setFitView([routeLine], false, [140, 100, 380, 80]);
}

function initMap() {
  const cfg = props.config;
  if (!cfg?.amapJsConfigured || !cfg.amapJsKey || !mapContainerRef.value) {
    mapFailed.value = true;
    return;
  }
  const w = window as Any;
  if (cfg.useSecurityProxy) w._AMapSecurityConfig = { serviceHost: `${window.location.origin}/_AMapService` };
  const corePlugins = 'AMap.Scale,AMap.ToolBar';
  const extraPlugins = ['AMap.Geolocation', 'AMap.Geocoder', 'AMap.Weather', 'AMap.MarkerCluster', 'AMap.HeatMap'];
  const create = () => {
    if (!mapContainerRef.value || !w.AMap) return;
    try {
      map = new w.AMap.Map(mapContainerRef.value, { zoom: 13, center: [center.value.lng, center.value.lat], mapStyle: 'amap://styles/whitesmoke', viewMode: '2D' });
      if (w.AMap.Scale) map.addControl(new w.AMap.Scale());
      if (w.AMap.ToolBar) map.addControl(new w.AMap.ToolBar({ position: 'RB', offset: [16, 90] }));
      mapReady.value = true;
      mapFailed.value = false;
      map.on?.('mapmove', syncCompanionScreen);
      map.on?.('zoomchange', syncCompanionScreen);
      syncCompanionScreen();
      try { renderPois(); } catch { /* ignore */ }
      w.AMap.plugin?.(extraPlugins, () => {
        try {
          renderPois();
          renderHeat();
          void loadWeather();
          reverseGeocode();
        } catch {
          // optional plugins failed gracefully
        }
      });
    } catch (err) {
      console.error('[ExploreMap] AMap.Map init failed:', err);
      mapFailed.value = true;
    }
  };
  if (w.AMap) {
    create();
    return;
  }
  const s = document.createElement('script');
  s.src = `https://webapi.amap.com/maps?v=2.0&key=${cfg.amapJsKey}&plugin=${corePlugins}`;
  s.async = true;
  s.onload = create;
  s.onerror = () => {
    mapFailed.value = true;
    void loadWeather();
  };
  document.head.appendChild(s);
}

function retryMap() {
  mapFailed.value = false;
  initMap();
}

// ---------------- 同源高德瓦片底图（Web Mercator 精确投影，外链受限时无缝渲染真实高德街道） ----------------
const tileZoom = ref(13);
const tileCenter = ref({ ...(CITY_CENTERS[props.city] ?? CITY_CENTERS['杭州']) });
const wrapSize = ref({ w: 1280, h: 720 });
let wrapObserver: ResizeObserver | null = null;

function lngLatToWorldPx(lng: number, lat: number, z: number) {
  const scale = 256 * Math.pow(2, z);
  const wx = ((lng + 180) / 360) * scale;
  const sinLat = Math.max(-0.9999, Math.min(0.9999, Math.sin((lat * Math.PI) / 180)));
  const wy = (0.5 - Math.log((1 + sinLat) / (1 - sinLat)) / (4 * Math.PI)) * scale;
  return { wx, wy };
}

function worldPxToLngLat(wx: number, wy: number, z: number) {
  const scale = 256 * Math.pow(2, z);
  const lng = (wx / scale) * 360 - 180;
  const n = Math.PI - (2 * Math.PI * wy) / scale;
  const lat = (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
  return { lng, lat };
}

function proj(lng: number, lat: number) {
  const sidebarOffset = wrapSize.value.w > 860 ? 350 : 0;
  const scx = sidebarOffset + (wrapSize.value.w - sidebarOffset) / 2;
  const scy = wrapSize.value.h / 2;
  const cw = lngLatToWorldPx(tileCenter.value.lng, tileCenter.value.lat, tileZoom.value);
  const pw = lngLatToWorldPx(lng, lat, tileZoom.value);
  return {
    x: scx + (pw.wx - cw.wx),
    y: scy + (pw.wy - cw.wy),
  };
}

const visibleTiles = computed(() => {
  const z = tileZoom.value;
  const sidebarOffset = wrapSize.value.w > 860 ? 350 : 0;
  const scx = sidebarOffset + (wrapSize.value.w - sidebarOffset) / 2;
  const scy = wrapSize.value.h / 2;
  const cw = lngLatToWorldPx(tileCenter.value.lng, tileCenter.value.lat, z);
  const minWx = cw.wx - scx;
  const minWy = cw.wy - scy;
  const maxWx = minWx + wrapSize.value.w;
  const maxWy = minWy + wrapSize.value.h;
  const maxTile = Math.pow(2, z) - 1;
  const tx0 = Math.max(0, Math.floor(minWx / 256));
  const ty0 = Math.max(0, Math.floor(minWy / 256));
  const tx1 = Math.min(maxTile, Math.floor(maxWx / 256));
  const ty1 = Math.min(maxTile, Math.floor(maxWy / 256));
  const list: Array<{ key: string; left: number; top: number; url: string }> = [];
  for (let x = tx0; x <= tx1; x++) {
    for (let y = ty0; y <= ty1; y++) {
      list.push({
        key: `${z}-${x}-${y}`,
        left: x * 256 - minWx,
        top: y * 256 - minWy,
        url: `/api/v1/map/tile?z=${z}&x=${x}&y=${y}`,
      });
    }
  }
  return list;
});

const walkCirclePx = computed(() => {
  const mPerPx = (156543.03392 * Math.cos((origin.value.lat * Math.PI) / 180)) / Math.pow(2, tileZoom.value);
  return Math.max(24, WALK_RADIUS / Math.max(0.1, mPerPx));
});

let dragState: { startX: number; startY: number; startWx: number; startWy: number } | null = null;
let tileViewRaf = 0;

function cancelTileViewAnim() {
  if (tileViewRaf) {
    cancelAnimationFrame(tileViewRaf);
    tileViewRaf = 0;
  }
}

function fitTileBounds(
  pts: Array<[number, number]>,
  opts?: { padTop?: number; padBottom?: number; padRight?: number; maxZoom?: number; animate?: boolean }
) {
  const valid = pts.filter(([lng, lat]) => Number.isFinite(lng) && Number.isFinite(lat));
  if (!valid.length) return;
  if (valid.length === 1) {
    const z = Math.min(16, opts?.maxZoom ?? 15);
    tileZoom.value = z;
    tileCenter.value = { lng: valid[0][0], lat: valid[0][1] };
    return;
  }
  let minLng = Infinity, maxLng = -Infinity, minLat = Infinity, maxLat = -Infinity;
  for (const [lng, lat] of valid) {
    if (lng < minLng) minLng = lng;
    if (lng > maxLng) maxLng = lng;
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
  }
  const sidebarOffset = wrapSize.value.w > 860 ? 350 : 0;
  const padTop = opts?.padTop ?? 186;
  const padBottom = opts?.padBottom ?? 112;
  const padRight = opts?.padRight ?? 76;
  const availW = Math.max(220, wrapSize.value.w - sidebarOffset - padRight - 48);
  const availH = Math.max(200, wrapSize.value.h - padTop - padBottom);
  const maxZ = opts?.maxZoom ?? 16;

  let chosenZ = 11;
  for (let z = maxZ; z >= 11; z--) {
    const p1 = lngLatToWorldPx(minLng, maxLat, z);
    const p2 = lngLatToWorldPx(maxLng, minLat, z);
    const spanX = Math.abs(p2.wx - p1.wx);
    const spanY = Math.abs(p2.wy - p1.wy);
    if (spanX <= availW && spanY <= availH) {
      chosenZ = z;
      break;
    }
  }

  const pMin = lngLatToWorldPx(minLng, maxLat, chosenZ);
  const pMax = lngLatToWorldPx(maxLng, minLat, chosenZ);
  // Shift center slightly to keep route clear of top HUD & bottom companion dock
  const centerWx = (pMin.wx + pMax.wx) / 2 + (padRight - 24) / 2;
  const centerWy = (pMin.wy + pMax.wy) / 2 - (padTop - padBottom) / 2;
  const target = worldPxToLngLat(centerWx, centerWy, chosenZ);

  cancelTileViewAnim();
  const prevLng = tileCenter.value.lng;
  const prevLat = tileCenter.value.lat;
  tileZoom.value = chosenZ;
  if (opts?.animate === false || (Math.abs(prevLng - target.lng) < 1e-5 && Math.abs(prevLat - target.lat) < 1e-5)) {
    tileCenter.value = target;
    return;
  }
  const start = performance.now();
  const dur = 420;
  const step = (now: number) => {
    const raw = Math.min(1, (now - start) / dur);
    const t = 1 - Math.pow(1 - raw, 3);
    tileCenter.value = {
      lng: prevLng + (target.lng - prevLng) * t,
      lat: prevLat + (target.lat - prevLat) * t,
    };
    if (raw < 1) {
      tileViewRaf = requestAnimationFrame(step);
    } else {
      tileViewRaf = 0;
    }
  };
  tileViewRaf = requestAnimationFrame(step);
}

function onTilePointerDown(e: PointerEvent) {
  if ((e.target as HTMLElement)?.closest('button, g')) return;
  cancelTileViewAnim();
  const cw = lngLatToWorldPx(tileCenter.value.lng, tileCenter.value.lat, tileZoom.value);
  dragState = { startX: e.clientX, startY: e.clientY, startWx: cw.wx, startWy: cw.wy };
}
function onTilePointerMove(e: PointerEvent) {
  if (!dragState) return;
  const dx = e.clientX - dragState.startX;
  const dy = e.clientY - dragState.startY;
  tileCenter.value = worldPxToLngLat(dragState.startWx - dx, dragState.startWy - dy, tileZoom.value);
}
function onTilePointerUp() {
  dragState = null;
}
function zoomTiles(delta: number) {
  tileZoom.value = Math.max(11, Math.min(16, tileZoom.value + delta));
}

const ROUTE_COLOR: Record<RouteMode, string> = {
  walking: '#10b981',
  bicycling: '#f59e0b',
  transit: '#2563eb',
  driving: '#ec4899',
};
const routeAnimKey = ref(0);
const tripWaypoints = ref<Array<{ name: string; lng: number; lat: number }>>([]);
const activeRouteObj = computed(() => routes.value.find((x) => x.mode === activeRoute.value) ?? routes.value[0] ?? null);
const activeRouteColor = computed(() => ROUTE_COLOR[activeRouteObj.value?.mode || 'transit']);
const activeRoutePoints = computed(() => {
  const r = activeRouteObj.value;
  if (!r?.polyline.length) return '';
  return r.polyline.map(([lng, lat]) => {
    const p = proj(lng, lat);
    return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
  }).join(' ');
});
const activeRouteStart = computed(() => {
  const r = activeRouteObj.value;
  return r?.polyline.length ? r.polyline[0] : null;
});
const activeRouteEnd = computed(() => {
  const r = activeRouteObj.value;
  return r?.polyline.length && r.polyline.length >= 2 ? r.polyline[r.polyline.length - 1] : null;
});
function clearActiveRoute() {
  routes.value = [];
  activeRoute.value = null;
  tripWaypoints.value = [];
  if (routeLine && map) {
    map.remove(routeLine);
    routeLine = null;
  }
  stopCompanionWalk();
}

// ---------------- 栖伴 · 地图 3D 巡游与动作语音同步 ----------------
const showMapCompanion = ref(true);
const companionPos = ref<{ lng: number; lat: number }>({ ...(CITY_CENTERS[props.city] ?? CITY_CENTERS['杭州']) });
const companionAction = ref<'idle' | 'walk' | 'wave' | 'point' | 'cheer'>('idle');
const companionFacing = ref<'front' | 'left' | 'right'>('front');
const companionSpeaking = ref(false);
const companionBubble = ref('嗨，点一个地方，我带你沿路线走过去看看～');
const walkingRoute = ref(false);
const amapCompanionPx = ref<{ x: number; y: number } | null>(null);
let walkRaf = 0;

function syncCompanionScreen() {
  if (map && mapReady.value) {
    try {
      const px = map.lngLatToContainer([companionPos.value.lng, companionPos.value.lat]);
      if (px && Number.isFinite(px.x) && Number.isFinite(px.y)) {
        amapCompanionPx.value = { x: px.x, y: px.y };
        return;
      }
    } catch {
      // ignore
    }
  }
  amapCompanionPx.value = null;
}

const companionScreenPt = computed(() => {
  if (mapReady.value && amapCompanionPx.value) return amapCompanionPx.value;
  return proj(companionPos.value.lng, companionPos.value.lat);
});

const companionBubbleStyle = computed(() => {
  const x = companionScreenPt.value.x;
  const sidebarOffset = wrapSize.value.w > 860 ? 350 : 0;
  if (x > wrapSize.value.w - 145) {
    return { transform: 'translateX(-66px)' };
  }
  if (x < sidebarOffset + 120) {
    return { transform: 'translateX(56px)' };
  }
  return {};
});

const companionStyle = computed(() => {
  if (mapReady.value && amapCompanionPx.value) {
    return {
      left: `${amapCompanionPx.value.x}px`,
      top: `${amapCompanionPx.value.y}px`,
    };
  }
  const p = proj(companionPos.value.lng, companionPos.value.lat);
  return {
    left: `${p.x}px`,
    top: `${p.y}px`,
  };
});

function stopCompanionWalk() {
  if (walkRaf) cancelAnimationFrame(walkRaf);
  walkRaf = 0;
  walkingRoute.value = false;
  stopSpeaking();
  companionSpeaking.value = false;
  companionAction.value = 'idle';
  companionFacing.value = 'front';
}

function triggerCompanionAction(act: 'idle' | 'walk' | 'wave' | 'point' | 'cheer', line: string) {
  if (walkRaf) {
    cancelAnimationFrame(walkRaf);
    walkRaf = 0;
    walkingRoute.value = false;
  }
  showMapCompanion.value = true;
  companionAction.value = act;
  companionBubble.value = line;
  speakText(line, getSavedTimbre(), {
    onStart: () => {
      companionSpeaking.value = true;
    },
    onEnd: () => {
      companionSpeaking.value = false;
      if (!walkingRoute.value && act !== 'walk') {
        companionAction.value = 'idle';
      }
    },
  });
}

function walkPath(points: Array<[number, number]>, startLine: string, endLine: string, durationMs = 6200) {
  if (points.length < 2) return;
  if (walkRaf) cancelAnimationFrame(walkRaf);
  showMapCompanion.value = true;
  walkingRoute.value = true;
  companionAction.value = 'walk';
  companionBubble.value = startLine;
  speakText(startLine, getSavedTimbre(), {
    onStart: () => { companionSpeaking.value = true; },
    onEnd: () => { companionSpeaking.value = false; },
  });

  // Precompute cumulative arc-length so companion walks at steady speed on curves & straight roads
  const cumLen: number[] = [0];
  for (let k = 1; k < points.length; k++) {
    const seg = Math.hypot(points[k][0] - points[k - 1][0], points[k][1] - points[k - 1][1]);
    cumLen.push(cumLen[k - 1] + seg);
  }
  const totalLen = cumLen[cumLen.length - 1] || 1;

  const t0 = performance.now();
  const step = (now: number) => {
    const progress = Math.min(1, (now - t0) / durationMs);
    const targetDist = progress * totalLen;
    let i = 0;
    while (i < points.length - 2 && cumLen[i + 1] < targetDist) i++;
    const segLen = Math.max(1e-9, cumLen[i + 1] - cumLen[i]);
    const frac = Math.min(1, Math.max(0, (targetDist - cumLen[i]) / segLen));
    const [lng1, lat1] = points[i];
    const [lng2, lat2] = points[i + 1];
    const dLng = lng2 - lng1;
    companionFacing.value = dLng > 0.00002 ? 'right' : dLng < -0.00002 ? 'left' : 'front';
    companionPos.value = {
      lng: lng1 + (lng2 - lng1) * frac,
      lat: lat1 + (lat2 - lat1) * frac,
    };
    syncCompanionScreen();
    if (progress < 1) {
      walkRaf = requestAnimationFrame(step);
    } else {
      walkRaf = 0;
      walkingRoute.value = false;
      companionFacing.value = 'front';
      companionAction.value = 'cheer';
      companionBubble.value = endLine;
      speakText(endLine, getSavedTimbre(), {
        onStart: () => { companionSpeaking.value = true; },
        onEnd: () => {
          companionSpeaking.value = false;
          companionAction.value = 'wave';
          setTimeout(() => {
            if (!walkingRoute.value && companionAction.value === 'wave') {
              companionAction.value = 'idle';
            }
          }, 2600);
        },
      });
    }
  };
  walkRaf = requestAnimationFrame(step);
}

function walkRouteWithCompanion() {
  const target = selectedPoi.value;
  if (!target) {
    strollAround();
    return;
  }
  const r = routes.value.find((x) => x.mode === activeRoute.value) ?? routes.value[0];
  const pts: Array<[number, number]> =
    r?.polyline.length && r.polyline.length >= 2
      ? r.polyline
      : [
          [origin.value.lng, origin.value.lat],
          [(origin.value.lng + target.lng) / 2, (origin.value.lat + target.lat) / 2],
          [target.lng, target.lat],
        ];
  const durText = r ? fmtDur(r.duration) : fmtDist(distance(origin.value, target));
  walkPath(
    pts,
    `出发啦！我带你去${target.name}，大约需要${durText}。`,
    `到啦！这里就是${target.name}，就在${target.address || target.adname}附近～`
  );
}

function strollAround() {
  const o = origin.value;
  const rLng = 0.0045;
  const rLat = 0.0036;
  const pts: Array<[number, number]> = [];
  for (let k = 0; k <= 24; k++) {
    const a = (k / 24) * Math.PI * 2;
    pts.push([o.lng + Math.cos(a) * rLng, o.lat + Math.sin(a) * rLat]);
  }
  walkPath(
    pts,
    `在${props.city}15 分钟生活圈里散步中，看看附近有什么好去处～`,
    `逛完一圈啦！刚才路过的地方有想进去坐坐的吗？`,
    6500
  );
}

async function applyFocusTarget() {
  const ft = props.focusTarget;
  if (!ft) return;
  if (ft.routeStops && ft.routeStops.length >= 2) {
    const stops = ft.routeStops;
    const fallbackPts: Array<[number, number]> = stops.map((s) => [s.lng, s.lat]);
    tripWaypoints.value = stops;
    routing.value = true;
    fitTileBounds(fallbackPts, { maxZoom: 15 });

    // Fetch real street polylines between consecutive stops concurrently
    const segResults = await Promise.all(
      stops.slice(0, -1).map((st, idx) => {
        const nxt = stops[idx + 1];
        return v1Api
          .planRoute(st.lng, st.lat, nxt.lng, nxt.lat, 'bicycling', ft.city || props.city)
          .catch(() => null);
      })
    );
    let stitched: Array<[number, number]> = [];
    let totalDist = 0;
    let totalDur = 0;
    for (let idx = 0; idx < stops.length - 1; idx++) {
      const seg = segResults[idx]?.route;
      if (seg?.polyline?.length && seg.polyline.length >= 2) {
        stitched = stitched.concat(idx === 0 ? seg.polyline : seg.polyline.slice(1));
        totalDist += seg.distance || 0;
        totalDur += seg.duration || 0;
      } else {
        const pair: Array<[number, number]> = [
          [stops[idx].lng, stops[idx].lat],
          [stops[idx + 1].lng, stops[idx + 1].lat],
        ];
        stitched = stitched.concat(idx === 0 ? pair : pair.slice(1));
      }
    }
    const pts = stitched.length >= 2 ? stitched : fallbackPts;
    routing.value = false;
    routes.value = [
      {
        mode: 'transit',
        label: `串联 ${stops.length} 站`,
        distance: totalDist,
        duration: totalDur,
        polyline: pts,
      },
    ];
    activeRoute.value = 'transit';
    routeAnimKey.value += 1;
    fitTileBounds(pts, { maxZoom: 15 });
    if (map && mapReady.value) {
      const AMap = AMapG();
      if (AMap) {
        if (routeLine) map.remove(routeLine);
        routeLine = new AMap.Polyline({
          path: pts,
          strokeColor: '#2563eb',
          strokeWeight: 6,
          strokeOpacity: 0.92,
          showDir: true,
          isOutline: true,
          outlineColor: '#ffffff',
          borderWeight: 2,
        });
        map.add(routeLine);
        map.setFitView([routeLine], false, [140, 100, 380, 80]);
      }
    }
    walkPath(
      pts,
      `已沿真实街区串联 ${stops.length} 个行程站点，跟我一起走一遍吧～`,
      `全程 ${stops.length} 站走完啦，祝你在${ft.city}玩得开心！`,
      7800
    );
  } else if (typeof ft.lng === 'number' && typeof ft.lat === 'number') {
    tripWaypoints.value = [];
    fitTileBounds([[origin.value.lng, origin.value.lat], [ft.lng, ft.lat]], { maxZoom: 15 });
    map?.setZoomAndCenter(15, [ft.lng, ft.lat]);
    walkPath(
      [
        [origin.value.lng, origin.value.lat],
        [ft.lng, ft.lat],
      ],
      `带你看「${ft.placeName || '目标地点'}」的位置～`,
      `这里就是「${ft.placeName || '目标地点'}」，可以顺便看看周边好去处。`,
      3600
    );
  } else if (ft.placeName) {
    searchQuery.value = ft.placeName;
    void searchKeyword();
  }
  emit('consumeFocus');
}

const qianyuConnected = ref(false);
const qianyuToolCount = ref(0);
const showAmapPanel = ref(false);

async function loadAmapStatus() {
  try {
    const res = await fetch('/api/v1/qianyu/status');
    if (res.ok) {
      const data = (await res.json()) as { connected?: boolean; toolCount?: number };
      qianyuConnected.value = Boolean(data.connected);
      qianyuToolCount.value = Number(data.toolCount || 0);
    }
  } catch {
    // non-fatal
  }
}

onMounted(async () => {
  if (mapContainerRef.value) {
    const rect = mapContainerRef.value.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) wrapSize.value = { w: rect.width, h: rect.height };
    wrapObserver = new ResizeObserver((entries) => {
      const r = entries[0]?.contentRect;
      if (r && r.width > 0 && r.height > 0) wrapSize.value = { w: r.width, h: r.height };
    });
    wrapObserver.observe(mapContainerRef.value);
  }
  initMap();
  void loadAmapStatus();
  await Promise.all([searchKeyword(), loadSocial()]);
  if (mapFailed.value) void loadWeather();
  applyFocusTarget();
});
watch(() => props.focusTarget, (ft) => {
  if (ft) applyFocusTarget();
});
watch(
  () => props.config,
  (c) => {
    if (c?.amapJsConfigured && !map && !mapReady.value) {
      mapFailed.value = false;
      initMap();
    }
  }
);
watch(
  () => props.city,
  (c) => {
    center.value = { ...(CITY_CENTERS[c] ?? CITY_CENTERS['杭州']) };
    tileCenter.value = { ...center.value };
    companionPos.value = { ...center.value };
    me.value = null;
    selectedPoi.value = null;
    routes.value = [];
    tripWaypoints.value = [];
    cancelTileViewAnim();
    map?.setZoomAndCenter(13, [center.value.lng, center.value.lat]);
    void searchKeyword();
    void loadSocial();
    void loadWeather();
    reverseGeocode();
  }
);
const deepReport = ref<Awaited<ReturnType<typeof v1Api.comprehensiveAnalysis>>['report'] | null>(null);
const deepLoading = ref(false);
async function loadComprehensiveAnalysis() {
  deepLoading.value = true;
  try {
    const res = await v1Api.comprehensiveAnalysis({
      city: props.city,
      center: origin.value,
      radius: 3000,
      keyword: searchQuery.value || '咖啡',
    });
    deepReport.value = res.report;
  } catch {
    // ignore
  } finally {
    deepLoading.value = false;
  }
}

watch(mapMode, (m) => {
  renderPois();
  renderHeat();
  if (m === 'data') void loadComprehensiveAnalysis();
});
watch(showWalkCircle, drawMe);
onUnmounted(() => {
  cancelTileViewAnim();
  if (walkRaf) cancelAnimationFrame(walkRaf);
  wrapObserver?.disconnect();
  map?.destroy();
  map = null;
  cluster = heat = walkCircle = meMarker = routeLine = null;
});
</script>

<template>
  <div class="cm-map-wrap">
    <div ref="mapContainerRef" style="position: absolute; inset: 0; background: #e8eef6" />

    <!-- 高德同源瓦片底图（当外链 JS API 受限时，经后端代理无缝显示真实高德街道、水系与路网） -->
    <div
      v-if="mapFailed"
      style="position: absolute; inset: 0; z-index: 12; overflow: hidden; background: #e8eef6; cursor: grab; touch-action: none"
      @pointerdown="onTilePointerDown"
      @pointermove="onTilePointerMove"
      @pointerup="onTilePointerUp"
      @pointercancel="onTilePointerUp"
      @wheel.prevent="zoomTiles($event.deltaY < 0 ? 1 : -1)"
    >
      <img
        v-for="tile in visibleTiles"
        :key="tile.key"
        :src="tile.url"
        alt=""
        draggable="false"
        style="position: absolute; width: 256px; height: 256px; user-select: none; pointer-events: none"
        :style="{ left: `${tile.left}px`, top: `${tile.top}px` }"
      />

      <svg style="position: absolute; inset: 0; width: 100%; height: 100%; display: block; pointer-events: auto">
        <!-- 15分钟步行可达圈 -->
        <circle
          v-if="showWalkCircle"
          :cx="proj(origin.lng, origin.lat).x"
          :cy="proj(origin.lng, origin.lat).y"
          :r="walkCirclePx"
          fill="rgba(37,99,235,0.08)"
          stroke="rgba(37,99,235,0.55)"
          stroke-width="1.8"
          stroke-dasharray="6 5"
        />

        <!-- 真实等时圈 GeoJSON 多边形图层 -->
        <polygon
          v-for="(ring, rIdx) in isochroneRings"
          :key="'iso-' + rIdx"
          :points="ring.map(([lng, lat]) => `${proj(lng, lat).x},${proj(lng, lat).y}`).join(' ')"
          fill="rgba(16,185,129,0.16)"
          stroke="#059669"
          stroke-width="2.4"
        />

        <!-- 可视化动态规划路线（光晕 + 白描边 + 动画绘制 + 流动方向虚线） -->
        <g v-if="activeRoutePoints" :key="'route-' + routeAnimKey" style="pointer-events: none">
          <polyline
            :points="activeRoutePoints"
            fill="none"
            :stroke="activeRouteColor"
            stroke-opacity="0.24"
            stroke-width="13"
            stroke-linecap="round"
            stroke-linejoin="round"
            class="cm-route-halo"
          />
          <polyline
            :points="activeRoutePoints"
            fill="none"
            stroke="#ffffff"
            stroke-opacity="0.96"
            stroke-width="8"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
          <polyline
            :points="activeRoutePoints"
            fill="none"
            :stroke="activeRouteColor"
            stroke-width="5"
            stroke-linecap="round"
            stroke-linejoin="round"
            pathLength="1"
            class="cm-route-draw"
          />
          <polyline
            :points="activeRoutePoints"
            fill="none"
            stroke="#ffffff"
            stroke-opacity="0.88"
            stroke-width="2.2"
            stroke-linecap="round"
            stroke-linejoin="round"
            class="cm-route-flow"
          />
        </g>

        <!-- 多站行程编号标记（1, 2, 3...） -->
        <g v-for="(wp, wIdx) in tripWaypoints" :key="'wp-' + wIdx" style="pointer-events: none">
          <circle
            :cx="proj(wp.lng, wp.lat).x"
            :cy="proj(wp.lng, wp.lat).y"
            r="13"
            fill="#2563eb"
            stroke="#ffffff"
            stroke-width="2.5"
          />
          <text
            :x="proj(wp.lng, wp.lat).x"
            :y="proj(wp.lng, wp.lat).y + 4"
            text-anchor="middle"
            font-size="11.5"
            font-weight="800"
            fill="#ffffff"
          >{{ wIdx + 1 }}</text>
          <text
            :x="proj(wp.lng, wp.lat).x"
            :y="proj(wp.lng, wp.lat).y - 18"
            text-anchor="middle"
            font-size="11"
            font-weight="700"
            fill="#0f172a"
            stroke="rgba(255,255,255,0.95)"
            stroke-width="3.2"
            paint-order="stroke"
          >{{ wp.name.slice(0, 8) }}</text>
        </g>

        <!-- 单路线起终点标记 + 终点脉冲信标 -->
        <g v-if="!tripWaypoints.length && activeRouteStart" style="pointer-events: none">
          <circle :cx="proj(activeRouteStart[0], activeRouteStart[1]).x" :cy="proj(activeRouteStart[0], activeRouteStart[1]).y" r="11" fill="#10b981" stroke="#fff" stroke-width="2.5" />
          <text :x="proj(activeRouteStart[0], activeRouteStart[1]).x" :y="proj(activeRouteStart[0], activeRouteStart[1]).y + 3.8" text-anchor="middle" font-size="10.5" font-weight="800" fill="#fff">起</text>
        </g>
        <g v-if="!tripWaypoints.length && activeRouteEnd" style="pointer-events: none">
          <circle
            :cx="proj(activeRouteEnd[0], activeRouteEnd[1]).x"
            :cy="proj(activeRouteEnd[0], activeRouteEnd[1]).y"
            r="12"
            :fill="activeRouteColor"
            class="cm-beacon-ring"
          />
          <circle :cx="proj(activeRouteEnd[0], activeRouteEnd[1]).x" :cy="proj(activeRouteEnd[0], activeRouteEnd[1]).y" r="11" :fill="activeRouteColor" stroke="#fff" stroke-width="2.5" />
          <text :x="proj(activeRouteEnd[0], activeRouteEnd[1]).x" :y="proj(activeRouteEnd[0], activeRouteEnd[1]).y + 3.8" text-anchor="middle" font-size="10.5" font-weight="800" fill="#fff">终</text>
        </g>

        <!-- 数据模式热力点 -->
        <template v-if="mapMode === 'data'">
          <circle
            v-for="p in pois"
            :key="'h-' + p.id"
            :cx="proj(p.lng, p.lat).x"
            :cy="proj(p.lng, p.lat).y"
            r="32"
            fill="rgba(236,72,153,0.24)"
          />
        </template>

        <!-- 社交模式：附近活动 -->
        <template v-if="mapMode === 'social'">
          <g
            v-for="a in activities"
            :key="'va-' + a.id"
            style="cursor: pointer"
            @click="emit('openActivity', a.id)"
          >
            <circle :cx="proj(a.lng, a.lat).x" :cy="proj(a.lng, a.lat).y" r="9" fill="#ec4899" stroke="#fff" stroke-width="2" />
            <text :x="proj(a.lng, a.lat).x + 12" :y="proj(a.lng, a.lat).y + 4" font-size="11.5" font-weight="700" fill="#0f172a" stroke="#fff" stroke-width="3" paint-order="stroke">{{ a.title.slice(0, 10) }}</text>
          </g>
        </template>

        <!-- 探索模式：真实高德 POI 点位 -->
        <template v-else>
          <g
            v-for="p in pois"
            :key="'vp-' + p.id"
            style="cursor: pointer"
            @click="selectPoi(p)"
          >
            <circle
              :cx="proj(p.lng, p.lat).x"
              :cy="proj(p.lng, p.lat).y"
              :r="selectedPoi?.id === p.id ? 9.5 : 7"
              :fill="selectedPoi?.id === p.id ? '#e11d48' : '#2563eb'"
              stroke="#ffffff"
              stroke-width="2.2"
            />
            <text
              :x="proj(p.lng, p.lat).x + 11"
              :y="proj(p.lng, p.lat).y + 4"
              font-size="11.5"
              :font-weight="selectedPoi?.id === p.id ? '700' : '600'"
              fill="#0f172a"
              stroke="rgba(255,255,255,0.92)"
              stroke-width="3.2"
              paint-order="stroke"
            >
              {{ p.name.slice(0, 11) }}
            </text>
          </g>
        </template>

        <!-- 当前位置雷达脉冲环（开启实时雷达时同步显示在地图上） -->
        <g v-if="showRadarOverlay" style="pointer-events: none">
          <circle :cx="proj(origin.lng, origin.lat).x" :cy="proj(origin.lng, origin.lat).y" r="46" fill="rgba(16,185,129,0.08)" stroke="rgba(16,185,129,0.45)" stroke-dasharray="6 4" stroke-width="1.5" />
          <circle :cx="proj(origin.lng, origin.lat).x" :cy="proj(origin.lng, origin.lat).y" r="98" fill="rgba(37,99,235,0.05)" stroke="rgba(37,99,235,0.4)" stroke-dasharray="8 6" stroke-width="1.5" />
          <circle :cx="proj(origin.lng, origin.lat).x" :cy="proj(origin.lng, origin.lat).y" r="158" fill="none" stroke="rgba(37,99,235,0.28)" stroke-dasharray="10 8" stroke-width="1.2" />
        </g>

        <!-- 当前位置中心点 -->
        <circle :cx="proj(origin.lng, origin.lat).x" :cy="proj(origin.lng, origin.lat).y" r="8" fill="#10b981" stroke="#fff" stroke-width="2.5" />
        <text :x="proj(origin.lng, origin.lat).x + 12" :y="proj(origin.lng, origin.lat).y + 4" font-size="12" font-weight="700" fill="#047857" stroke="rgba(255,255,255,0.95)" stroke-width="3.5" paint-order="stroke">
          {{ origin.source === 'gps' ? '我的位置' : city + '中心' }}
        </text>
      </svg>

      <div class="glass-panel" style="position: absolute; top: 84px; right: 16px; z-index: 26; padding: 5px 10px; display: flex; align-items: center; gap: 6px; font-size: 12px; color: var(--ink-secondary)">
        <span>实景街道底图</span>
        <button type="button" class="glass-btn-secondary" style="padding: 2px 8px; font-size: 13px; font-weight: 700" @click="zoomTiles(1)">+</button>
        <button type="button" class="glass-btn-secondary" style="padding: 2px 8px; font-size: 13px; font-weight: 700" @click="zoomTiles(-1)">-</button>
        <button v-if="config?.amapJsConfigured" type="button" class="glass-btn-secondary" style="padding: 2px 9px; font-size: 11.5px" @click="retryMap">切换底图</button>
      </div>
    </div>

    <!-- 模式切换 + 实时雷达 / 实景快捷入口（motion-v 弹性滑块） -->
    <div class="glass-panel cm-map-modes" style="position: absolute; top: 84px; left: 50%; transform: translateX(-50%); z-index: 30; padding: 4px; display: flex; gap: 4px; border-radius: 999px; flex-wrap: nowrap; background: rgba(255,255,255,0.9); backdrop-filter: blur(14px)">
      <button
        v-for="mm in ([
          { id: 'explore', label: '找地方' },
          { id: 'social', label: '看看谁在附近' },
          { id: 'data', label: '哪儿最热闹' },
        ] as const)"
        :key="mm.id"
        type="button"
        class="glass-nav-btn cm-motion-tab-btn"
        :class="{ active: mapMode === mm.id }"
        @click="mapMode = mm.id"
      >
        <Motion
          v-if="mapMode === mm.id"
          as="span"
          layout-id="map-mode-pill"
          class="cm-motion-tab-bg-soft"
          :transition="{ type: 'spring', stiffness: 430, damping: 32 }"
        />
        <span style="position: relative; z-index: 1">{{ mm.label }}</span>
      </button>
      <button
        type="button"
        class="glass-nav-btn"
        :class="{ active: showRadarOverlay }"
        style="color: #047857; font-weight: 700"
        @click="showRadarOverlay = !showRadarOverlay"
      >
        实时雷达
      </button>
      <button
        type="button"
        class="glass-nav-btn"
        style="color: #1d4ed8; font-weight: 700"
        @click="emit('openVr', CITY_VR_MAP[city] || 'hangzhou-westlake', selectedPoi?.name || `${city}实景全景`)"
      >
        实景先看
      </button>
    </div>


    <!-- 实时雷达浮层（接入地图中心） -->
    <div
      v-if="showRadarOverlay"
      class="glass-panel-strong"
      style="position: absolute; top: 132px; right: 16px; width: min(390px, calc(100vw - 32px)); max-height: calc(100% - 216px); overflow-y: auto; z-index: 32; padding: 14px; border-radius: 18px; background: rgba(255,255,255,0.9); backdrop-filter: blur(16px)"
    >
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px">
        <strong style="font-size: 14px">地图联动 · 附近实时雷达</strong>
        <button type="button" class="glass-pill" style="padding: 2px 8px; font-size: 11px" @click="showRadarOverlay = false">收起</button>
      </div>
      <NearbyRadarPanel
        :city="city"
        :signed-in="Boolean(signedIn)"
        :origin="{ lng: origin.lng, lat: origin.lat }"
        :compact="true"
        @open-vr="(sid, t) => emit('openVr', sid, t)"
        @open-activity="(id) => emit('openActivity', id)"
        @open-on-map="(loc) => { center = { lng: loc.lng, lat: loc.lat }; fitTileBounds([[loc.lng, loc.lat]], { maxZoom: 15 }); map?.setCenter([loc.lng, loc.lat]); showRadarOverlay = false; }"
        @greet-user="(b) => { center = { lng: b.lng, lat: b.lat }; fitTileBounds([[b.lng, b.lat]], { maxZoom: 15 }); map?.setCenter([b.lng, b.lat]); }"
        @require-login="emit('requireLogin')"
      />
    </div>

    <!-- 高德开放平台 × 千舆实时状态胶囊与能力面板 -->
    <div style="position: absolute; top: 68px; right: 16px; z-index: 26; display: flex; flex-direction: column; align-items: flex-end; gap: 8px">
      <button
        type="button"
        class="glass-pill"
        style="
          display: inline-flex;
          align-items: center;
          gap: 6px;
          padding: 5px 12px;
          font-size: 11.5px;
          font-weight: 700;
          background: rgba(255, 255, 255, 0.9);
          border: 1px solid rgba(16, 185, 129, 0.32);
          color: #065f46;
          box-shadow: 0 6px 18px rgba(15, 23, 42, 0.08);
        "
        @click="showAmapPanel = !showAmapPanel"
      >
        <span style="width: 7px; height: 7px; border-radius: 50%; background: #10b981; box-shadow: 0 0 0 3px rgba(16, 185, 129, 0.22)" />
        <span>高德地图 API{{ qianyuConnected ? ` × 千舆(${qianyuToolCount}项)` : '' }} · 实时在线</span>
      </button>
      <div
        v-if="showAmapPanel"
        class="glass-panel-strong"
        style="width: min(310px, calc(100vw - 32px)); padding: 12px 14px; border-radius: 16px; background: rgba(255,255,255,0.94); font-size: 12px; display: flex; flex-direction: column; gap: 8px"
      >
        <div style="display: flex; justify-content: space-between; align-items: center">
          <strong style="font-size: 13px; color: #0f172a">高德开放平台实时能力</strong>
          <button type="button" class="glass-pill" style="padding: 1px 7px; font-size: 10.5px" @click="showAmapPanel = false">收起</button>
        </div>
        <div style="display: flex; flex-direction: column; gap: 5px; color: var(--ink-secondary); line-height: 1.5">
          <div><strong style="color: #059669">● 高德 Web 服务</strong>：定位纠偏、逆地理片区、实况天气、POI 检索、步行/骑行/公交/驾车四模式路网</div>
          <div v-if="qianyuConnected">
            <strong style="color: #2563eb">● 高德千舆空间智能</strong>：已连接 {{ qianyuToolCount }} 项空间能力（IP 定城、所属片区、15 分钟出行圈、客群画像、商圈业态统计）
          </div>
        </div>
        <button
          type="button"
          class="glass-btn-primary"
          style="width: 100%; padding: 6px 10px; font-size: 12px"
          @click="showAmapPanel = false; emit('openReport', searchQuery || '咖啡')"
        >
          查看高德商圈与选址分析 →
        </button>
      </div>
    </div>

    <!-- 左侧面板 -->
    <aside class="glass-panel-strong cm-map-side">
      <!-- 天气 & 位置 -->
      <div style="display: flex; gap: 10px; align-items: stretch">
        <div style="flex: 1; padding: 10px 12px; border-radius: 14px; background: rgba(255,255,255,.65)">
          <div class="cm-note-meta">{{ me?.source === 'gps' ? '你现在在' : me?.source === 'ip' ? '已识别到' : '正在看' }}</div>
          <div style="font-weight: 700; font-size: 13.5px; margin-top: 2px">{{ district || city }}</div>
          <div style="display: flex; gap: 4px; flex-wrap: wrap; margin-top: 6px">
            <button type="button" class="glass-pill" style="font-size: 11px; padding: 3px 8px" :disabled="locateBusy" @click="locateMe">
              {{ locateBusy ? '定位中…' : me?.source === 'gps' ? '重新定位' : '用我的位置' }}
            </button>
            <button type="button" class="glass-pill" style="font-size: 11px; padding: 3px 8px" :disabled="ipBusy" @click="locateByIp">
              {{ ipBusy ? '识别中…' : '自动定城' }}
            </button>
          </div>
        </div>
        <div v-if="weather" style="flex: 1; padding: 10px 12px; border-radius: 14px; background: rgba(239,246,255,.85)">
          <div class="cm-note-meta">{{ city }} · 高德实况</div>
          <div style="font-weight: 800; font-size: 18px">{{ weather.temp }}° <span style="font-size: 13px; font-weight: 600">{{ weather.text }}</span></div>
          <div class="cm-note-meta">{{ weather.wind }} · 湿度 {{ weather.humidity }}%</div>
        </div>
      </div>
      <div
        v-if="isochroneOverlay"
        style="padding: 6px 10px; border-radius: 10px; background: rgba(236,253,245,0.88); font-size: 11.5px; display: flex; justify-content: space-between; align-items: center; gap: 6px"
      >
        <span style="color: #065f46; font-weight: 600">当前出行圈：{{ isochroneOverlay.label }}</span>
        <button type="button" class="glass-pill" style="font-size: 10.5px; padding: 2px 7px" @click="emit('clearIsochrone')">清除</button>
      </div>
      <div v-if="weather" style="font-size: 12.5px; color: var(--ink-secondary); line-height: 1.6">{{ weather.tip }}</div>

      <form style="display: flex; gap: 6px" @submit.prevent="me ? searchNearby() : searchKeyword()">
        <input v-model="searchQuery" class="glass-input" :placeholder="me ? '附近想找点什么或门牌地址…' : `在${city}找咖啡、书店或门牌地址…`" aria-label="搜索地点" />
        <button type="submit" class="glass-btn-primary" :disabled="loading">{{ loading ? '找…' : '找' }}</button>
        <button
          type="button"
          class="glass-btn-secondary"
          style="padding: 0 9px; font-size: 11.5px; white-space: nowrap"
          :disabled="geoBusy"
          title="将门牌/路名地址精确解析为经纬度"
          @click="locateByGeoAddress"
        >
          {{ geoBusy ? '…' : '定位' }}
        </button>
      </form>
      <div style="display: flex; gap: 6px; flex-wrap: wrap">
        <button
          v-for="q in QUICK"
          :key="q"
          type="button"
          class="glass-pill"
          :class="{ active: searchQuery === q }"
          style="font-size: 12px"
          @click="searchQuery = q; me ? searchNearby() : searchKeyword()"
        >
          {{ q }}
        </button>
      </div>
      <label v-if="me" style="display: flex; align-items: center; gap: 6px; font-size: 12.5px; color: var(--ink-secondary)">
        <input v-model="showWalkCircle" type="checkbox" />
        显示步行 15 分钟范围（约 1.2 公里）· 圈内 {{ withinWalk }} 家
      </label>

      <!-- POI 详情 + 路线对比 -->
      <div v-if="selectedPoi" style="padding: 12px; border-radius: 14px; background: rgba(239, 246, 255, 0.9); display: flex; flex-direction: column; gap: 6px">
        <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px">
          <strong style="font-size: 14.5px">{{ selectedPoi.name }}</strong>
          <button type="button" class="glass-pill" style="padding: 2px 8px; font-size: 11px" @click="selectedPoi = null; clearActiveRoute()">收起</button>
        </div>
        <div style="font-size: 12px; color: var(--ink-secondary); display: flex; align-items: center; gap: 6px; flex-wrap: wrap">
          <span>{{ selectedPoi.address || selectedPoi.adname }}</span>
          <button
            type="button"
            style="border: none; background: transparent; color: #2563eb; font-size: 11px; padding: 0; cursor: pointer; text-decoration: underline"
            :disabled="aoiBusy"
            @click="resolvePoiAoi(selectedPoi)"
          >
            {{ aoiBusy ? '查询中…' : '所属片区' }}
          </button>
        </div>
        <div
          v-if="aoiInfo && aoiInfo.poiId === selectedPoi.id"
          style="padding: 5px 9px; border-radius: 8px; background: rgba(236,253,245,0.82); font-size: 11.5px; color: #065f46"
        >
          <strong>{{ aoiInfo.aoiName ? `所属片区：${aoiInfo.aoiName}` : aoiInfo.district }}</strong>
          <span v-if="aoiInfo.formattedAddress" style="opacity: 0.85"> · {{ aoiInfo.formattedAddress }}</span>
        </div>
        <div style="font-size: 12px; color: var(--ink-secondary)">
          <span v-if="selectedPoi.rating">★ {{ selectedPoi.rating.toFixed(1) }}</span>
          <span v-if="selectedPoi.cost"> · 人均 ¥{{ selectedPoi.cost }}</span>
          <span v-if="selectedPoi.opentime"> · {{ selectedPoi.opentime }}</span>
          · 离{{ me?.source === 'gps' ? '你' : '市中心' }} {{ fmtDist(distance(origin, selectedPoi)) }}
          · <strong style="color: #059669">{{ quickEtaLabel(selectedPoi) }}</strong>
        </div>
        <div v-if="selectedPoi.tel" style="font-size: 12px">电话 {{ selectedPoi.tel }}</div>
        <div v-if="selectedPoi.discoveryReason" style="font-size: 12px; color: var(--ink-muted)">{{ selectedPoi.discoveryReason }}</div>
        <div style="display: flex; gap: 6px; flex-wrap: wrap">
          <button type="button" class="glass-btn-primary" style="flex: 1" :disabled="routing" @click="compareRoutes(selectedPoi)">
            {{ routing ? '正在算四种走法…' : '怎么过去？比一比' }}
          </button>
          <button
            type="button"
            class="glass-btn-secondary"
            @click="emit('openVr', CITY_VR_MAP[city] || 'hangzhou-westlake', selectedPoi.name)"
          >
            VR 实景先看
          </button>
        </div>
        <div style="display: flex; gap: 6px; flex-wrap: wrap">
          <button
            type="button"
            class="glass-pill"
            style="font-size: 11.5px; flex: 1"
            :disabled="isoBusy"
            @click="submitPoiIsochrone(selectedPoi)"
          >
            {{ isoBusy ? '测算中…' : '15分钟出行圈' }}
          </button>
          <button
            type="button"
            class="glass-pill"
            style="font-size: 11.5px; flex: 1; color: #1d4ed8; font-weight: 600"
            @click="emit('openProfile', { poiId: selectedPoi.id, name: selectedPoi.name, lng: selectedPoi.lng, lat: selectedPoi.lat })"
          >
            客群画像
          </button>
        </div>
        <template v-if="routes.length">
          <div class="cm-note-meta" style="color: #1d4ed8; font-weight: 600">高德路径规划 · 四模式实时测算</div>
          <button
            v-for="r in routes"
            :key="r.mode"
            type="button"
            class="cm-route-row"
            :class="{ best: fastest?.mode === r.mode }"
            :style="activeRoute === r.mode ? { outline: '2px solid #2563eb' } : {}"
            style="border: none; cursor: pointer; text-align: left"
            @click="showRoute(r.mode)"
          >
            <strong>{{ r.label }}</strong>
            <span>{{ fmtDur(r.duration) }} · {{ fmtDist(r.distance) }}</span>
            <span v-if="fastest?.mode === r.mode" class="glass-tag green" style="font-size: 11px">最快</span>
            <span v-else />
          </button>
          <div style="font-size: 12.5px; color: var(--ink-secondary); line-height: 1.6">{{ routeAdvice() }}</div>
          <button
            type="button"
            class="glass-btn-secondary"
            style="width: 100%; margin-top: 2px; font-weight: 700; color: #1d4ed8; display: inline-flex; align-items: center; justify-content: center; gap: 6px"
            @click="walkRouteWithCompanion"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <circle cx="13" cy="5" r="2" />
              <path d="M9 21l2.5-6.5L14 17v4M9 11l3-2 3 2.5 3-1" />
            </svg>
            <span>{{ walkingRoute ? '栖伴正在沿路线行走中...' : '让栖伴沿路线走一遍（动作+语音）' }}</span>
          </button>
        </template>

        <CommunityComments
          target-type="place"
          :target-id="selectedPoi.id"
          title="去过的人怎么说"
          placeholder="分享这家店的体验、座位或避坑提醒..."
        />
      </div>

      <!-- 列表 -->
      <div v-if="loading && !pois.length" style="display: flex; flex-direction: column; gap: 8px">
        <div v-for="i in 4" :key="i" class="cm-skel" style="height: 46px; border-radius: 14px; margin: 0" />
      </div>
      <div v-else-if="!pois.length" class="cm-note-meta" style="text-align: center; padding: 14px">
        这附近暂时没找到。试试点上面的“公园”或“小吃”？
      </div>
      <div v-else style="display: flex; flex-direction: column; gap: 8px">
        <div class="cm-note-meta">{{ pois.length }} 个结果 · 高德实时空间检索</div>
        <div
          v-for="p in pois"
          :key="p.id"
          role="button"
          tabindex="0"
          style="padding: 10px; border-radius: 14px; background: rgba(255,255,255,0.62); cursor: pointer"
          :style="selectedPoi?.id === p.id ? { outline: '2px solid #2563eb' } : {}"
          @click="selectPoi(p)"
          @keydown.enter="selectPoi(p)"
        >
          <div style="font-weight: 700; font-size: 13.5px">{{ p.name }}</div>
          <div style="font-size: 11.5px; color: var(--ink-muted); margin-top: 2px">
            {{ p.domainLabel }} · {{ p.adname }}<span v-if="p.rating"> · ★ {{ p.rating.toFixed(1) }}</span>
            · {{ fmtDist(distance(origin, p)) }} · {{ quickEtaLabel(p) }}
          </div>
        </div>
      </div>
    </aside>

    <!-- 社交模式右栏 -->
    <aside v-if="mapMode === 'social' && !showRadarOverlay" class="glass-panel-strong cm-map-right">
      <div style="display: flex; justify-content: space-between; align-items: center; gap: 6px">
        <strong style="font-size: 14.5px">{{ city }}最近的局</strong>
        <button type="button" class="glass-btn-primary" style="padding: 5px 10px; font-size: 12px" @click="emit('openCreateActivity')">我来组一个</button>
      </div>
      <div v-if="!activities.length" class="cm-note-meta">还没人组局。周末想做点什么？起个头试试。</div>
      <div
        v-for="act in activities"
        :key="act.id"
        style="padding: 10px; border-radius: 14px; background: rgba(255,255,255,0.65); cursor: pointer; display: flex; flex-direction: column; gap: 4px"
        @click="emit('openActivity', act.id)"
      >
        <div style="display: flex; justify-content: space-between; align-items: center">
          <span class="glass-tag blue">{{ act.category }}</span>
          <span style="font-size: 11.5px; color: var(--accent-emerald); font-weight: 700">还差 {{ Math.max(0, act.capacity - act.memberCount) }} 人</span>
        </div>
        <div style="font-weight: 700; font-size: 13px">{{ act.title }}</div>
        <div style="font-size: 11.5px; color: var(--ink-muted)">{{ act.placeName }} · {{ act.startTime }}</div>
        <div style="display: flex; justify-content: space-between; align-items: center; font-size: 11px; margin-top: 2px">
          <span style="color: #059669; font-weight: 700">{{ quickEtaLabel(act) }} · ¥{{ act.budgetPerPerson || 0 }}</span>
          <button
            type="button"
            class="glass-pill"
            style="padding: 2px 7px; font-size: 10.5px"
            @click.stop="emit('openVr', CITY_VR_MAP[act.city] || 'hangzhou-westlake', `${act.placeName} · ${act.title}`)"
          >
            VR 实景
          </button>
        </div>
      </div>
    </aside>

    <!-- 数据模式右栏：高德全维深度分析 -->
    <aside v-if="mapMode === 'data' && !showRadarOverlay" class="glass-panel-strong cm-map-right" style="max-height: calc(100% - 110px); overflow-y: auto">
      <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px">
        <strong style="font-size: 14.5px">“{{ searchQuery }}”在{{ city }}全维分析</strong>
        <button type="button" class="glass-pill" style="padding: 2px 8px; font-size: 11px" :disabled="deepLoading" @click="loadComprehensiveAnalysis">
          {{ deepLoading ? '分析中…' : '刷新分析' }}
        </button>
      </div>
      <div class="cm-note-meta">整合空间密度、商业选址、盲区雷达、实况天气、社区热力与破界情报</div>

      <template v-if="deepReport">
        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 6px">
          <div class="glass-panel" style="padding: 8px 10px">
            <div class="cm-note-meta">综合选址分</div>
            <strong style="font-size: 16px; color: #2563eb">{{ deepReport.commercial.overallScore }}</strong>
          </div>
          <div class="glass-panel" style="padding: 8px 10px">
            <div class="cm-note-meta">盲区机会分</div>
            <strong style="font-size: 16px; color: #ec4899">{{ deepReport.radar.blindSpotScore }}</strong>
          </div>
          <div class="glass-panel" style="padding: 8px 10px">
            <div class="cm-note-meta">交通可达性</div>
            <strong style="font-size: 15px; color: #059669">{{ deepReport.commercial.transitScore }}</strong>
          </div>
          <div class="glass-panel" style="padding: 8px 10px">
            <div class="cm-note-meta">竞争饱和度</div>
            <strong style="font-size: 15px; color: #d97706">{{ deepReport.commercial.competitionIndex }}%</strong>
          </div>
        </div>

        <div style="font-size: 12px; color: var(--ink-secondary); line-height: 1.6; padding: 8px 10px; border-radius: 10px; background: rgba(239,246,255,0.75)">
          {{ deepReport.executiveConclusion }}
        </div>

        <div style="display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 4px; font-size: 11px; text-align: center">
          <div style="padding: 5px 4px; border-radius: 8px; background: rgba(255,255,255,0.7)">
            <div class="cm-note-meta">办公</div>
            <strong>{{ deepReport.commercial.officeCount }}</strong>
          </div>
          <div style="padding: 5px 4px; border-radius: 8px; background: rgba(255,255,255,0.7)">
            <div class="cm-note-meta">住宅</div>
            <strong>{{ deepReport.commercial.residentialCount }}</strong>
          </div>
          <div style="padding: 5px 4px; border-radius: 8px; background: rgba(255,255,255,0.7)">
            <div class="cm-note-meta">交通</div>
            <strong>{{ deepReport.commercial.transitCount }}</strong>
          </div>
          <div style="padding: 5px 4px; border-radius: 8px; background: rgba(255,255,255,0.7)">
            <div class="cm-note-meta">竞品</div>
            <strong>{{ deepReport.commercial.competitorCount }}</strong>
          </div>
        </div>

        <button type="button" class="glass-btn-primary" style="width: 100%; font-size: 12.5px" @click="emit('openReport', searchQuery)">
          打开完整商业分析与 ROI 测算
        </button>

        <div style="display: flex; flex-direction: column; gap: 5px">
          <strong style="font-size: 12.5px">领域盲区雷达（越长机会越大）</strong>
          <div v-for="dom in deepReport.radar.domains.slice(0, 4)" :key="dom.domain" style="display: flex; flex-direction: column; gap: 2px">
            <div style="display: flex; justify-content: space-between; font-size: 11.5px">
              <span>{{ dom.label }}</span>
              <span class="cm-note-meta">盲区 {{ dom.blindSpotScore }} · {{ dom.count }} 家</span>
            </div>
            <div style="height: 5px; border-radius: 5px; background: rgba(148,163,184,.25)">
              <div :style="{ width: `${dom.blindSpotScore}%`, height: '100%', borderRadius: '5px', background: 'linear-gradient(90deg,#3b82f6,#ec4899)' }" />
            </div>
          </div>
        </div>

        <div style="font-size: 12px; color: var(--ink-secondary); display: flex; flex-direction: column; gap: 3px">
          <div>天气适配：{{ deepReport.weather.text }} {{ deepReport.weather.temperature }}° · {{ deepReport.weather.outdoorSuitability }}</div>
          <div>社区生态：{{ deepReport.community.activeActivitiesCount }} 场组局 · {{ deepReport.community.totalMomentsCount }} 条笔记 · {{ deepReport.community.publicExplorersCount }} 位同城探索者</div>
          <div>破界关联：已留存 {{ deepReport.intel.totalRetained }} 条情报（本城相关 {{ deepReport.intel.cityRelatedCount }} 条）</div>
        </div>
      </template>

      <div v-for="d in districtStats" :key="d.name" style="display: flex; flex-direction: column; gap: 4px">
        <div style="display: flex; justify-content: space-between; font-size: 12.5px">
          <span>{{ d.name }}</span>
          <span class="cm-note-meta">{{ d.n }} 家 · 均分 {{ d.avg.toFixed(1) }}</span>
        </div>
        <div style="height: 6px; border-radius: 6px; background: rgba(148,163,184,.25)">
          <div :style="{ width: `${(d.n / maxStat) * 100}%`, height: '100%', borderRadius: '6px', background: 'linear-gradient(90deg,#60a5fa,#ec4899)' }" />
        </div>
      </div>
      <div class="cm-note-meta">打卡笔记 {{ checkins.length }} 条 · 活动 {{ activities.length }} 个</div>
    </aside>

    <!-- 社交模式：地图上的形象 -->
    <div v-if="mapMode === 'social'" style="position: absolute; inset: 0; pointer-events: none; z-index: 15">
      <div
        v-for="u in mapUsers.slice(0, 8)"
        :key="u.userId"
        :style="{
          position: 'absolute',
          left: `${proj(u.lng, u.lat).x}px`,
          top: `${proj(u.lng, u.lat).y}px`,
          transform: 'translate(-50%, -50%)',
          pointerEvents: 'auto',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: '4px',
          cursor: 'pointer',
        }"
        @click="fitTileBounds([[u.lng, u.lat]], { maxZoom: 15 }); map?.setCenter([u.lng, u.lat])"
      >
        <div style="border-radius: 50%; padding: 3px; background: rgba(255,255,255,0.92); border: 2px solid #2563eb; box-shadow: 0 8px 24px rgba(37,99,235,0.28)">
          <AnimeAvatar :config="u.avatarConfig" :size="48" />
        </div>
        <span style="background: rgba(15,23,42,0.82); color: #fff; font-size: 11px; font-weight: 700; padding: 2px 8px; border-radius: 999px">
          {{ shortName(u.nickname) }}
        </span>
      </div>
    </div>
    <!-- 栖伴 · 地图 3D 实时行走与动作语音同步层 -->
    <div
      v-if="showMapCompanion"
      :style="companionStyle"
      style="
        position: absolute;
        transform: translate(-50%, -86%);
        z-index: 19;
        pointer-events: none;
        display: flex;
        flex-direction: column;
        align-items: center;
      "
    >
      <Motion
        v-if="companionBubble"
        :key="companionBubble"
        :initial="{ opacity: 0, y: 6, scale: 0.96 }"
        :animate="{ opacity: 1, y: 0, scale: 1 }"
        :transition="{ type: 'spring', stiffness: 420, damping: 28 }"
        class="glass-panel cm-companion-bubble"
        :style="companionBubbleStyle"
      >
        {{ companionBubble }}
      </Motion>
      <div style="pointer-events: auto; position: relative">
        <Avatar3D
          :config="avatarConfig"
          :size="138"
          camera-view="full"
          :interactive="false"
          :transparent="true"
          :speaking="companionSpeaking"
          :action="companionAction"
          :facing="companionFacing"
        />
        <div
          style="
            width: 58px;
            height: 12px;
            border-radius: 50%;
            background: radial-gradient(ellipse, rgba(15, 23, 42, 0.22) 0%, transparent 72%);
            margin: -16px auto 0;
          "
        />
      </div>
    </div>

    <!-- 栖伴动作与语音同步控制条（修复文字重叠并接入 Lucide + motion-v 弹性高亮） -->
    <div class="glass-panel cm-companion-bar" role="toolbar" aria-label="栖伴动作控制">
      <span class="cm-companion-badge">栖伴</span>
      <button type="button" class="glass-nav-btn cm-motion-tab-btn" :class="{ active: companionAction === 'walk' }" @click="selectedPoi ? walkRouteWithCompanion() : strollAround()">
        <Motion v-if="companionAction === 'walk'" as="span" layout-id="companion-pill" class="cm-motion-tab-bg-soft" :transition="{ type: 'spring', stiffness: 430, damping: 32 }" />
        <Footprints :size="14" style="position: relative; z-index: 1" />
        <span style="position: relative; z-index: 1">巡游</span>
      </button>
      <button type="button" class="glass-nav-btn cm-motion-tab-btn" :class="{ active: companionAction === 'wave' }" @click="triggerCompanionAction('wave', `嗨！我是你的城市栖伴，今天在${city}想去哪儿逛逛？`)">
        <Motion v-if="companionAction === 'wave'" as="span" layout-id="companion-pill" class="cm-motion-tab-bg-soft" :transition="{ type: 'spring', stiffness: 430, damping: 32 }" />
        <Hand :size="14" style="position: relative; z-index: 1" />
        <span style="position: relative; z-index: 1">招手</span>
      </button>
      <button type="button" class="glass-nav-btn cm-motion-tab-btn" :class="{ active: companionAction === 'point' }" @click="triggerCompanionAction('point', selectedPoi ? `${selectedPoi.name}就在前面不远处，要看看怎么过去吗？` : '点左侧任意一家店，我指给你看怎么走～')">
        <Motion v-if="companionAction === 'point'" as="span" layout-id="companion-pill" class="cm-motion-tab-bg-soft" :transition="{ type: 'spring', stiffness: 430, damping: 32 }" />
        <Navigation :size="14" style="position: relative; z-index: 1" />
        <span style="position: relative; z-index: 1">指路</span>
      </button>
      <button type="button" class="glass-nav-btn cm-motion-tab-btn" :class="{ active: companionAction === 'cheer' }" @click="triggerCompanionAction('cheer', `太棒了！又发现一个${city}的好去处！`)">
        <Motion v-if="companionAction === 'cheer'" as="span" layout-id="companion-pill" class="cm-motion-tab-bg-soft" :transition="{ type: 'spring', stiffness: 430, damping: 32 }" />
        <Sparkles :size="14" style="position: relative; z-index: 1" />
        <span style="position: relative; z-index: 1">欢呼</span>
      </button>
      <button v-if="walkingRoute || companionSpeaking" type="button" class="glass-nav-btn" style="color: #be123c" @click="stopCompanionWalk">
        <Square :size="12" />
        <span>停下</span>
      </button>
    </div>
  </div>
</template>
