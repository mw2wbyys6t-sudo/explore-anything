<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { qianyuApi, type QianyuCapabilityMeta, type QianyuTaskRecord } from '../../api/v1';

const props = defineProps<{
  city: string;
  keyword: string;
  center?: { lng: number; lat: number };
  radius?: number;
  focusPoi?: { poiId?: string; name?: string; lng?: number; lat?: number } | null;
}>();

const emit = defineEmits<{
  (e: 'locateOnMap', loc: { city: string; placeName?: string; lng: number; lat: number }): void;
  (e: 'drawIsochrone', payload: { label: string; geojson: Record<string, unknown>; lng?: number; lat?: number }): void;
  (e: 'cityChange', city: string): void;
}>();

const CITY_CENTERS: Record<string, { lng: number; lat: number; adcode: string; citycode: string }> = {
  杭州: { lng: 120.148732, lat: 30.259244, adcode: '330106', citycode: '0571' },
  上海: { lng: 121.4596, lat: 31.1705, adcode: '310104', citycode: '021' },
  成都: { lng: 104.0545, lat: 30.6352, adcode: '510107', citycode: '028' },
  北京: { lng: 116.4959, lat: 39.9841, adcode: '110105', citycode: '010' },
  广州: { lng: 113.2939, lat: 23.1243, adcode: '440104', citycode: '020' },
  深圳: { lng: 113.9245, lat: 22.5364, adcode: '440305', citycode: '0755' },
};

const SUPPORTED_CITIES = Object.keys(CITY_CENTERS);

function fmtYmd(daysAgo: number): string {
  const d = new Date(Date.now() - daysAgo * 86400_000);
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
}

type WorkbenchTab = 'lbs' | 'stats' | 'bigdata' | 'tasks';
const activeBench = ref<WorkbenchTab>('lbs');
const selectedTool = ref<string>(props.focusPoi?.poiId ? 'single_location_profile' : 'geo');
const capSearch = ref('');

const statusLoading = ref(false);
const connected = ref(false);
const toolCount = ref(24);
const tools = ref<QianyuCapabilityMeta[]>([]);
const statusNote = ref('');

const tasks = ref<QianyuTaskRecord[]>([]);
const busyAction = ref('');
const feedback = ref('');
const feedbackTone = ref<'ok' | 'err'>('ok');

// Current center metadata
const currentCityMeta = computed(() => {
  const preset = CITY_CENTERS[props.city] || CITY_CENTERS['杭州'];
  return {
    lng: props.focusPoi?.lng ?? props.center?.lng ?? preset.lng,
    lat: props.focusPoi?.lat ?? props.center?.lat ?? preset.lat,
    adcode: preset.adcode,
    citycode: preset.citycode,
  };
});
const locationStr = computed(
  () => `${currentCityMeta.value.lng.toFixed(6)},${currentCityMeta.value.lat.toFixed(6)}`
);
const areaCircle = computed(() => ({
  location: locationStr.value,
  radius: Math.min(10000, Math.max(100, props.radius || 3000)),
}));

// ---- Core 8 Interactive Tool States ----
// 1. geo
const geoAddress = ref(props.city === '北京' ? '北京市东城区景山前街4号' : `${props.city}市西湖区北山街84号`);
const geoResults = ref<Array<{ formattedAddress: string; lng: number; lat: number; adcode: string; level: string }>>([]);

// 2. regeocode (single or batch)
const regeoInput = ref(`${currentCityMeta.value.lng.toFixed(6)},${currentCityMeta.value.lat.toFixed(6)}`);
const regeoResults = ref<Array<{ formattedAddress: string; district: string; aoiName: string; lng?: number; lat?: number }>>([]);

// 3. text_search (single or batch)
const searchInput = ref('咖啡; 独立书店; 展馆');
const searchResults = ref<Array<{ id: string; name: string; address: string; lng: number; lat: number; category?: string }>>([]);

// 4. direction
const dirMode = ref<'walking' | 'bicycling' | 'driving' | 'transit'>('walking');
const dirOrigin = ref(`${currentCityMeta.value.lng.toFixed(6)},${currentCityMeta.value.lat.toFixed(6)}`);
const dirDest = ref(`${(currentCityMeta.value.lng + 0.015).toFixed(6)},${(currentCityMeta.value.lat + 0.01).toFixed(6)}`);
const dirResult = ref<{ distance: number; duration: number; steps: string[] } | null>(null);

// 5. ip_location
const ipInput = ref('');
const ipResult = ref<{ ip: string; province: string; city: string; adcode: string; message?: string; isPrivateIp?: boolean } | null>(null);

// 6. personal_map
const mapTitle = ref(`${props.city}探索精选路线`);
const mapShareResult = ref<{ url: string; qrUrl: string; raw: string } | null>(null);
const selectedMapPois = ref<Array<{ id: string; name: string; lng: number; lat: number }>>([]);

// 7. isochrone & 8. single_location_profile (+ other bigdata)
const travelMinutes = ref(15);
const transportMode = ref<1 | 2 | 3 | 4 | 5 | 6>(2);
const startDate = ref(fmtYmd(9));
const endDate = ref(fmtYmd(3));
const profileScope = ref<'circle' | 'poi'>(props.focusPoi?.poiId ? 'poi' : 'circle');
const profilePoiId = ref(props.focusPoi?.poiId || '');
const stayPoiId = ref(props.focusPoi?.poiId || '');
const stayHourly = ref(true);
const busLineName = ref('1路');

// Sync stats
const brandInput = ref('星巴克,瑞幸咖啡,Manner');
const categoryKeyword = ref(props.keyword || '咖啡');
const gridSize = ref<100 | 500>(500);
const syncResult = ref<{ title: string; payload: unknown } | null>(null);

watch(
  () => props.focusPoi,
  (fp) => {
    if (!fp) return;
    if (fp.lng && fp.lat) {
      regeoInput.value = `${fp.lng.toFixed(6)},${fp.lat.toFixed(6)}`;
      dirDest.value = `${fp.lng.toFixed(6)},${fp.lat.toFixed(6)}`;
    }
    if (fp.poiId) {
      profilePoiId.value = fp.poiId;
      stayPoiId.value = fp.poiId;
      profileScope.value = 'poi';
      activeBench.value = 'bigdata';
      selectedTool.value = 'single_location_profile';
    }
  },
  { immediate: true }
);

const filteredTools = computed(() => {
  const q = capSearch.value.trim().toLowerCase();
  if (!q) return tools.value;
  return tools.value.filter(
    (t) =>
      t.label.toLowerCase().includes(q) ||
      t.name.toLowerCase().includes(q) ||
      t.description.toLowerCase().includes(q)
  );
});

const CATEGORY_LABELS: Record<string, string> = {
  foundation: '基础服务',
  spatial_stats: '业态统计',
  async_bigdata: '空间分析',
  task_control: '任务管理',
};

function notify(msg: string, tone: 'ok' | 'err' = 'ok') {
  feedback.value = msg;
  feedbackTone.value = tone;
}

function jumpToTool(tool: QianyuCapabilityMeta) {
  selectedTool.value = tool.name;
  if (tool.category === 'foundation') activeBench.value = 'lbs';
  else if (tool.category === 'spatial_stats') activeBench.value = 'stats';
  else if (tool.category === 'async_bigdata') activeBench.value = 'bigdata';
  else activeBench.value = 'tasks';
}

function extractGeojsonFromResult(result: unknown): Record<string, unknown> | null {
  if (!result || typeof result !== 'object') return null;
  const r = result as Record<string, unknown>;
  if (r.type === 'Polygon' || r.type === 'MultiPolygon' || r.type === 'Feature' || r.type === 'FeatureCollection') {
    return r;
  }
  for (const key of ['geojson', 'polygon', 'data', 'result', 'geometry']) {
    const nested = r[key];
    if (nested && typeof nested === 'object') {
      const hit = extractGeojsonFromResult(nested);
      if (hit) return hit;
    } else if (typeof nested === 'string' && nested.trim().startsWith('{')) {
      try {
        const parsed = JSON.parse(nested) as Record<string, unknown>;
        const hit = extractGeojsonFromResult(parsed);
        if (hit) return hit;
      } catch {
        // ignore
      }
    }
  }
  return null;
}

/** Extract friendly horizontal bar items from single_location_profile / stay_statistics results */
function extractProfileBars(result: unknown): Array<{ group: string; items: Array<{ label: string; pct: number; raw: string }> }> {
  if (!result || typeof result !== 'object') return [];
  const obj = result as Record<string, unknown>;
  const root = (obj.data && typeof obj.data === 'object' ? obj.data : obj) as Record<string, unknown>;
  const profileObj = (root.profile && typeof root.profile === 'object' ? root.profile : root) as Record<string, unknown>;
  const groups: Array<{ group: string; items: Array<{ label: string; pct: number; raw: string }> }> = [];
  const NAME_MAP: Record<string, string> = {
    sex: '性别分布',
    age: '年龄分层',
    education: '学历分布',
    occupation: '职业构成',
    consumption_level_new: '消费水平',
    dining_consum_level: '餐饮消费力',
    has_car: '有车比例',
    pmnt_city_list: '常驻城市',
  };
  for (const [k, label] of Object.entries(NAME_MAP)) {
    const val = profileObj[k];
    if (!val) continue;
    const entries: Array<{ label: string; pct: number; raw: string }> = [];
    if (Array.isArray(val)) {
      for (const it of val.slice(0, 6)) {
        if (it && typeof it === 'object') {
          const item = it as Record<string, unknown>;
          const n = String(item.name ?? item.label ?? item.key ?? '');
          const ratio = Number(item.ratio ?? item.pct ?? item.percent ?? item.value ?? 0);
          const pct = ratio > 1 ? Math.min(100, Math.round(ratio)) : Math.round(ratio * 100);
          if (n) entries.push({ label: n, pct, raw: `${pct}%` });
        }
      }
    } else if (typeof val === 'object') {
      for (const [sk, sv] of Object.entries(val as Record<string, unknown>).slice(0, 6)) {
        const num = Number(sv);
        if (Number.isFinite(num)) {
          const pct = num > 1 ? Math.min(100, Math.round(num)) : Math.round(num * 100);
          entries.push({ label: sk, pct, raw: `${pct}%` });
        }
      }
    }
    if (entries.length) groups.push({ group: label, items: entries });
  }
  return groups;
}

async function loadStatus() {
  statusLoading.value = true;
  try {
    const s = await qianyuApi.getStatus();
    connected.value = s.connected;
    toolCount.value = s.toolCount;
    tools.value = s.tools;
    statusNote.value = s.note;
  } catch (err) {
    statusNote.value = err instanceof Error ? err.message : '状态读取失败';
  } finally {
    statusLoading.value = false;
  }
}

async function loadTasks() {
  try {
    const r = await qianyuApi.listTasks();
    tasks.value = r.tasks;
  } catch {
    // guest mode ignores task list
  }
}

// ---- Core 8 Runners ----
async function runGeo() {
  if (!geoAddress.value.trim()) return;
  busyAction.value = 'geo';
  geoResults.value = [];
  try {
    const r = await qianyuApi.geo(geoAddress.value.trim(), props.city);
    const data = (r.data || {}) as Record<string, unknown>;
    const list = Array.isArray(data.geocodes) ? (data.geocodes as Array<Record<string, unknown>>) : [];
    geoResults.value = list
      .map((g) => {
        const coord = (g.coordinate || {}) as { longitude?: number; latitude?: number };
        const [lngS, latS] = String(g.location || '').split(',');
        const lng = typeof coord.longitude === 'number' ? coord.longitude : Number(lngS);
        const lat = typeof coord.latitude === 'number' ? coord.latitude : Number(latS);
        return {
          formattedAddress: String(g.formattedAddress || g.formatted_address || geoAddress.value),
          lng,
          lat,
          adcode: String(g.adcode || ''),
          level: String(g.level || ''),
        };
      })
      .filter((x) => Number.isFinite(x.lng) && Number.isFinite(x.lat));
    notify(geoResults.value.length ? `已编码 ${geoResults.value.length} 个地址坐标` : '未匹配到坐标，请补充城市与门牌');
  } catch (err) {
    notify(err instanceof Error ? err.message : '请先登录后调用地理编码', 'err');
  } finally {
    busyAction.value = '';
  }
}

async function runRegeo() {
  const lines = regeoInput.value
    .split(/[\n;]+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 10);
  const coords = lines
    .map((l) => {
      const [lngS, latS] = l.split(/[,，\s]+/);
      return { longitude: Number(lngS), latitude: Number(latS) };
    })
    .filter((c) => Number.isFinite(c.longitude) && Number.isFinite(c.latitude));
  if (!coords.length) {
    notify('请输入有效的经纬度（格式：120.1487,30.2592）', 'err');
    return;
  }
  busyAction.value = 'regeo';
  regeoResults.value = [];
  try {
    const payload =
      coords.length === 1
        ? { longitude: coords[0].longitude, latitude: coords[0].latitude, withAoi: true }
        : { locations: coords, withAoi: true };
    const r = await qianyuApi.regeocode(payload);
    const data = (r.data || {}) as Record<string, unknown>;
    const rawItems = Array.isArray(data.results)
      ? (data.results as Array<Record<string, unknown>>)
      : Array.isArray(data.regeocodes)
        ? (data.regeocodes as Array<Record<string, unknown>>)
        : [data];
    regeoResults.value = rawItems.map((it, idx) => {
      const addr = (it.formattedAddress || it.formatted_address || '') as string;
      const comp = (it.addressComponent || it.address_component || {}) as Record<string, unknown>;
      const aois = Array.isArray(it.aois) ? (it.aois as Array<Record<string, unknown>>) : [];
      return {
        formattedAddress: addr || JSON.stringify(it).slice(0, 120),
        district: String(comp.district || it.district || ''),
        aoiName: String(aois[0]?.name || it.aoiName || ''),
        lng: coords[idx]?.longitude,
        lat: coords[idx]?.latitude,
      };
    });
    notify(`已完成 ${regeoResults.value.length} 个坐标逆地理与 AOI 解析`);
  } catch (err) {
    notify(err instanceof Error ? err.message : '请先登录后调用逆地理编码', 'err');
  } finally {
    busyAction.value = '';
  }
}

async function runBatchSearch() {
  const parts = searchInput.value
    .split(/[;；\n]+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 10);
  if (!parts.length) return;
  busyAction.value = 'text_search';
  searchResults.value = [];
  try {
    const r =
      parts.length === 1
        ? await qianyuApi.search({ keywords: parts[0], city: props.city, offset: 8, extensions: 'all' })
        : await qianyuApi.search({ queries: parts.map((k) => ({ keywords: k, city: props.city })), extensions: 'all' });
    const collect = (node: unknown, out: Array<Record<string, unknown>>) => {
      if (!node || typeof node !== 'object') return;
      if (Array.isArray(node)) {
        for (const x of node) collect(x, out);
        return;
      }
      const o = node as Record<string, unknown>;
      if (o.name && (o.location || o.coordinate)) {
        out.push(o);
        return;
      }
      for (const k of ['pois', 'results', 'data', 'items']) {
        if (o[k]) collect(o[k], out);
      }
    };
    const found: Array<Record<string, unknown>> = [];
    collect(r.data, found);
    searchResults.value = found
      .slice(0, 20)
      .map((p) => {
        const coord = (p.coordinate || {}) as { longitude?: number; latitude?: number };
        const [lngS, latS] = String(p.location || '').split(',');
        const lng = typeof coord.longitude === 'number' ? coord.longitude : Number(lngS);
        const lat = typeof coord.latitude === 'number' ? coord.latitude : Number(latS);
        return {
          id: String(p.id || p.poiId || ''),
          name: String(p.name || '未命名'),
          address: String(p.address || p.adname || ''),
          lng,
          lat,
          category: String(p.type || '').split(';').pop() || '',
        };
      })
      .filter((x) => Number.isFinite(x.lng) && Number.isFinite(x.lat));
    notify(`检索命中 ${searchResults.value.length} 个实景地点`);
  } catch (err) {
    notify(err instanceof Error ? err.message : '请先登录后调用关键词批量搜索', 'err');
  } finally {
    busyAction.value = '';
  }
}

async function runDirection() {
  busyAction.value = 'direction';
  dirResult.value = null;
  try {
    const r = await qianyuApi.direction({
      mode: dirMode.value,
      origin: dirOrigin.value.trim(),
      destination: dirDest.value.trim(),
      city: props.city,
      cityd: props.city,
    });
    const d = (r.data || {}) as Record<string, unknown>;
    const routeObj = (d.route || d) as Record<string, unknown>;
    const path0 = Array.isArray(routeObj.paths) ? (routeObj.paths[0] as Record<string, unknown>) : routeObj;
    const stepsRaw = Array.isArray(path0?.steps) ? (path0.steps as Array<Record<string, unknown>>) : [];
    dirResult.value = {
      distance: Number(path0?.distance ?? d.distance ?? 0),
      duration: Number(path0?.duration ?? d.duration ?? 0),
      steps: stepsRaw.map((s) => String(s.instruction || '')).filter(Boolean).slice(0, 8),
    };
    notify('路径规划已完成');
  } catch (err) {
    notify(err instanceof Error ? err.message : '请先登录后调用路径规划', 'err');
  } finally {
    busyAction.value = '';
  }
}

async function runIpLocation() {
  busyAction.value = 'ip_location';
  ipResult.value = null;
  try {
    const r = await qianyuApi.ipLocation(ipInput.value.trim() || undefined);
    const d = (r.data || {}) as Record<string, unknown>;
    ipResult.value = {
      ip: String(r.ip || ipInput.value || ''),
      province: String(d.province || ''),
      city: String(d.city || '').replace(/市$/, ''),
      adcode: String(d.adcode || ''),
      message: String(d.message || ''),
      isPrivateIp: r.isPrivateIp,
    };
    notify(r.isPrivateIp ? '检测到内网/本地 IP，可输入公网 IP 测试' : `已识别归属：${ipResult.value.province} ${ipResult.value.city}`);
  } catch (err) {
    notify(err instanceof Error ? err.message : '请先登录后调用 IP 定位', 'err');
  } finally {
    busyAction.value = '';
  }
}

function toggleMapPoi(p: { id: string; name: string; lng: number; lat: number }) {
  const exists = selectedMapPois.value.find((x) => x.name === p.name);
  if (exists) {
    selectedMapPois.value = selectedMapPois.value.filter((x) => x.name !== p.name);
  } else if (selectedMapPois.value.length < 16) {
    selectedMapPois.value = [...selectedMapPois.value, p];
  }
}

async function runPersonalMap() {
  if (!selectedMapPois.value.length) {
    notify('请先在「关键词搜索」中点选至少 1 个地点加入路线', 'err');
    return;
  }
  busyAction.value = 'personal_map';
  mapShareResult.value = null;
  try {
    const r = await qianyuApi.createPersonalMap({
      orgName: mapTitle.value.trim() || `${props.city}探索地图`,
      city: props.city,
      lineList: [
        {
          title: mapTitle.value.trim() || `${props.city}路线`,
          pointInfoList: selectedMapPois.value.map((p) => ({
            name: p.name,
            lon: p.lng,
            lat: p.lat,
            poiId: p.id,
          })),
        },
      ],
    });
    const d = (r.data || {}) as Record<string, unknown>;
    const url = String(d.url ?? d.shareUrl ?? d.mapUrl ?? d.h5Url ?? d.shortUrl ?? '');
    const qrUrl = String(d.qrcode ?? d.qrCodeUrl ?? d.qr_url ?? '');
    mapShareResult.value = { url, qrUrl, raw: url ? '' : JSON.stringify(d).slice(0, 260) };
    notify(url ? '已生成可分享地图与二维码！' : '已返回地图创建结果');
  } catch (err) {
    notify(err instanceof Error ? err.message : '请先登录后生成个人地图', 'err');
  } finally {
    busyAction.value = '';
  }
}

// ---- Sync Stats & Async Big-Data Runners ----
async function runSyncAction(key: string, title: string, fn: () => Promise<{ data: Record<string, unknown> }>) {
  busyAction.value = key;
  try {
    const res = await fn();
    syncResult.value = { title, payload: res.data };
    notify(`已完成：${title}`);
  } catch (err) {
    notify(err instanceof Error ? err.message : '请先登录后再调用深度空间分析', 'err');
  } finally {
    busyAction.value = '';
  }
}

async function runAsyncAction(key: string, fn: () => Promise<{ task: QianyuTaskRecord }>) {
  busyAction.value = key;
  try {
    const res = await fn();
    tasks.value = [res.task, ...tasks.value.filter((t) => t.taskId !== res.task.taskId)];
    activeBench.value = 'tasks';
    notify(`已提交异步任务：${res.task.label}（点击刷新进度即可取结果）`);
  } catch (err) {
    notify(err instanceof Error ? err.message : '请先登录后再发起异步大数据分析', 'err');
  } finally {
    busyAction.value = '';
  }
}

async function handleBrandSearch() {
  await runSyncAction('brand_search', '品牌标准编码检索', () => qianyuApi.searchBrands(brandInput.value.trim()));
}
async function handleCategoryStats() {
  await runSyncAction('poi_cat', `${props.city}「${categoryKeyword.value}」围栏品类统计`, () =>
    qianyuApi.poiCategoryStats({ area: areaCircle.value, nameKeywords: categoryKeyword.value.trim() || '咖啡' })
  );
}
async function handleGridCategoryStats() {
  await runSyncAction('grid_cat', `${props.city} ${gridSize.value}m 网格品类分布`, () =>
    qianyuApi.gridPoiCategoryStats({ area: areaCircle.value, nameKeywords: categoryKeyword.value.trim() || '咖啡', gridSize: gridSize.value })
  );
}

async function handleIsochrone() {
  await runAsyncAction('isochrone', () =>
    qianyuApi.submitIsochrone({
      location: locationStr.value,
      travelTimeMinutes: travelMinutes.value,
      transportModeCode: transportMode.value,
      originName: props.focusPoi?.name || `${props.city}中心商圈`,
      label: `${props.focusPoi?.name || props.city} ${travelMinutes.value}分钟等时圈`,
    })
  );
}

async function handleSingleProfile() {
  const area =
    profileScope.value === 'poi' && profilePoiId.value.trim()
      ? { poiId: profilePoiId.value.trim() }
      : areaCircle.value;
  await runAsyncAction('single_profile', () =>
    qianyuApi.submitSingleProfile({
      area,
      startTime: startDate.value,
      endTime: endDate.value,
      label: `${props.focusPoi?.name || props.city} 单地点客群画像 (${startDate.value}–${endDate.value})`,
    })
  );
}

async function handleStayStats() {
  const pid = stayPoiId.value.trim() || profilePoiId.value.trim();
  if (!pid) {
    notify('请先从地图选择一个地点，或填入有效 POI ID', 'err');
    return;
  }
  await runAsyncAction('stay_stats', () =>
    qianyuApi.submitStayStats({
      poiId: pid,
      startTime: startDate.value,
      endTime: endDate.value,
      hourly: stayHourly.value,
      includeProfile: true,
      label: `驻留人数统计 (${pid})`,
    })
  );
}

async function handleGridTraffic() {
  await runAsyncAction('grid_traffic', () =>
    qianyuApi.submitGridTraffic({
      area: { adcode: currentCityMeta.value.adcode },
      startTime: startDate.value,
      endTime: endDate.value,
      label: `${props.city}网格客流与常驻 (${startDate.value}–${endDate.value})`,
    })
  );
}

async function handleRoadTraffic() {
  await runAsyncAction('road_traffic', () =>
    qianyuApi.submitRoadTraffic({
      area: areaCircle.value,
      startTime: startDate.value,
      endTime: endDate.value,
      label: `${props.city}道路车流统计 (${startDate.value}–${endDate.value})`,
    })
  );
}

async function handleAreaSelect() {
  await runAsyncAction('area_select', () =>
    qianyuApi.submitAreaSelect({
      busLines: [{ citycode: currentCityMeta.value.citycode, keyName: busLineName.value.trim() || '1路', bufferRadius: 500 }],
      label: `${props.city} ${busLineName.value} 缓冲圈选`,
    })
  );
}

async function handleRefreshTask(task: QianyuTaskRecord) {
  busyAction.value = `poll-${task.taskId}`;
  try {
    const r = await qianyuApi.refreshTask(task.taskId, task.taskType);
    if (r.task) {
      tasks.value = tasks.value.map((t) => (t.taskId === task.taskId ? r.task! : t));
      notify(`任务「${task.label}」状态：${r.task.statusName}`);
    }
  } catch (err) {
    notify(err instanceof Error ? err.message : '进度查询失败', 'err');
  } finally {
    busyAction.value = '';
  }
}

function previewJson(val: unknown): string {
  try {
    const s = JSON.stringify(val, null, 2);
    return s.length > 2200 ? `${s.slice(0, 2200)}\n...（结果较长，已截断预览）` : s;
  } catch {
    return String(val);
  }
}

onMounted(() => {
  void loadStatus();
  void loadTasks();
});
</script>

<template>
  <div style="display: flex; flex-direction: column; gap: 12px">
    <!-- Status Bar -->
    <div class="glass-panel" style="padding: 13px 16px; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px; background: rgba(236, 253, 245, 0.72)">
      <div>
        <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap">
          <strong style="font-size: 14.5px">全量空间与客群洞察工作台</strong>
          <span class="glass-tag" :class="connected ? 'green' : 'amber'">
            {{ statusLoading ? '正在探测…' : connected ? `已联通 ${toolCount} 项能力` : '离线待机' }}
          </span>
          <span v-if="focusPoi?.name" class="glass-tag blue">聚焦：{{ focusPoi.name }}</span>
        </div>
        <div class="cm-note-meta" style="margin-top: 2px">{{ statusNote || '所有基础服务与深度分析能力均已按网站场景适配，按需调用防误扣。' }}</div>
      </div>
      <span class="glass-tag blue">中心 {{ city }} ({{ locationStr }})</span>
    </div>

    <!-- Workbench Tabs -->
    <div style="display: flex; gap: 6px; flex-wrap: wrap">
      <button type="button" :class="activeBench === 'lbs' ? 'glass-btn-primary' : 'glass-btn-secondary'" style="font-size: 12px" @click="activeBench = 'lbs'">基础服务（编码/检索/路线/IP/分享图）</button>
      <button type="button" :class="activeBench === 'bigdata' ? 'glass-btn-primary' : 'glass-btn-secondary'" style="font-size: 12px" @click="activeBench = 'bigdata'">空间分析（等时圈/画像/客流/车流）</button>
      <button type="button" :class="activeBench === 'stats' ? 'glass-btn-primary' : 'glass-btn-secondary'" style="font-size: 12px" @click="activeBench = 'stats'">围栏与网格业态统计</button>
      <button type="button" :class="activeBench === 'tasks' ? 'glass-btn-primary' : 'glass-btn-secondary'" style="font-size: 12px" @click="activeBench = 'tasks'">异步任务与结果 ({{ tasks.length }})</button>
    </div>

    <div
      v-if="feedback"
      class="glass-panel"
      style="padding: 9px 14px; font-size: 12.5px"
      :style="feedbackTone === 'err' ? { background: 'rgba(255,241,242,0.88)', color: '#be123c' } : { background: 'rgba(239,246,255,0.88)', color: '#1d4ed8' }"
    >
      {{ feedback }}
    </div>

    <!-- Tab 1: Foundation LBS Interactive Tools (geo, regeocode, text_search, direction, ip_location, personal_map) -->
    <div v-if="activeBench === 'lbs'" class="glass-grid-2">
      <!-- 地理编码 -->
      <div class="glass-panel" style="padding: 14px; display: flex; flex-direction: column; gap: 8px" :style="selectedTool === 'geo' ? { outline: '2px solid rgba(37,99,235,0.45)' } : {}">
        <strong style="font-size: 13.5px">地理编码 <span class="cm-note-meta">geo · 地址 → GCJ-02 坐标</span></strong>
        <div style="display: flex; gap: 6px">
          <input v-model="geoAddress" class="glass-input" style="flex: 1" placeholder="输入完整地址，如 杭州市西湖区北山街84号" />
          <button type="button" class="glass-btn-primary" style="font-size: 12px; padding: 6px 12px" :disabled="busyAction === 'geo'" @click="runGeo">转换</button>
        </div>
        <div v-for="(g, i) in geoResults" :key="i" style="padding: 8px 10px; border-radius: 10px; background: rgba(255,255,255,0.75); font-size: 12px; display: flex; justify-content: space-between; gap: 8px; align-items: center">
          <div>
            <strong>{{ g.formattedAddress }}</strong>
            <div class="cm-note-meta">{{ g.lng.toFixed(6) }}, {{ g.lat.toFixed(6) }} · {{ g.level || g.adcode }}</div>
          </div>
          <button type="button" class="glass-pill" style="font-size: 11px" @click="emit('locateOnMap', { city, placeName: g.formattedAddress, lng: g.lng, lat: g.lat })">定位 →</button>
        </div>
      </div>

      <!-- 逆地理编码 + AOI -->
      <div class="glass-panel" style="padding: 14px; display: flex; flex-direction: column; gap: 8px" :style="selectedTool === 'regeocode' ? { outline: '2px solid rgba(37,99,235,0.45)' } : {}">
        <strong style="font-size: 13.5px">逆地理编码 & AOI <span class="cm-note-meta">regeocode · 支持批量≤10点</span></strong>
        <textarea v-model="regeoInput" rows="2" class="glass-input" style="resize: vertical; font-size: 12px" placeholder="每行一个坐标：lng,lat" />
        <button type="button" class="glass-btn-secondary" style="align-self: flex-start; font-size: 12px" :disabled="busyAction === 'regeo'" @click="runRegeo">
          {{ busyAction === 'regeo' ? '解析中…' : '解析地址与商圈 AOI' }}
        </button>
        <div v-for="(r, i) in regeoResults" :key="i" style="padding: 8px 10px; border-radius: 10px; background: rgba(255,255,255,0.75); font-size: 12px; display: flex; justify-content: space-between; gap: 8px; align-items: center">
          <div>
            <strong>{{ r.formattedAddress }}</strong>
            <div class="cm-note-meta">{{ r.district }} <span v-if="r.aoiName" class="glass-tag green" style="font-size: 10px">AOI：{{ r.aoiName }}</span></div>
          </div>
          <button v-if="r.lng && r.lat" type="button" class="glass-pill" style="font-size: 11px" @click="emit('locateOnMap', { city, placeName: r.aoiName || r.formattedAddress, lng: r.lng, lat: r.lat })">定位 →</button>
        </div>
      </div>

      <!-- 批量关键词搜索 -->
      <div class="glass-panel" style="padding: 14px; display: flex; flex-direction: column; gap: 8px" :style="selectedTool === 'text_search' ? { outline: '2px solid rgba(37,99,235,0.45)' } : {}">
        <strong style="font-size: 13.5px">关键词与批量地点搜索 <span class="cm-note-meta">text_search · 分号隔开≤10组</span></strong>
        <div style="display: flex; gap: 6px">
          <input v-model="searchInput" class="glass-input" style="flex: 1" placeholder="如：咖啡; 独立书店; 展馆" />
          <button type="button" class="glass-btn-primary" style="font-size: 12px; padding: 6px 12px" :disabled="busyAction === 'text_search'" @click="runBatchSearch">搜索</button>
        </div>
        <div v-if="searchResults.length" style="max-height: 170px; overflow: auto; display: flex; flex-direction: column; gap: 5px">
          <div v-for="(p, i) in searchResults" :key="i" style="padding: 7px 9px; border-radius: 9px; background: rgba(255,255,255,0.75); font-size: 12px; display: flex; justify-content: space-between; gap: 6px; align-items: center">
            <div style="min-width: 0">
              <strong>{{ p.name }}</strong>
              <div class="cm-note-meta" style="white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{{ p.address }}</div>
            </div>
            <div style="display: flex; gap: 4px; flex: none">
              <button type="button" class="glass-pill" style="font-size: 10.5px; padding: 2px 7px" @click="toggleMapPoi(p)">
                {{ selectedMapPois.some((x) => x.name === p.name) ? '已选' : '+路线' }}
              </button>
              <button type="button" class="glass-pill" style="font-size: 10.5px; padding: 2px 7px" @click="emit('locateOnMap', { city, placeName: p.name, lng: p.lng, lat: p.lat })">看图</button>
            </div>
          </div>
        </div>
      </div>

      <!-- 路线规划 -->
      <div class="glass-panel" style="padding: 14px; display: flex; flex-direction: column; gap: 8px" :style="selectedTool === 'direction' ? { outline: '2px solid rgba(37,99,235,0.45)' } : {}">
        <strong style="font-size: 13.5px">四模式路线规划 <span class="cm-note-meta">direction</span></strong>
        <div style="display: flex; gap: 6px; flex-wrap: wrap">
          <select v-model="dirMode" class="glass-select" style="width: 96px">
            <option value="walking">步行</option>
            <option value="bicycling">骑行</option>
            <option value="transit">公交</option>
            <option value="driving">驾车</option>
          </select>
          <input v-model="dirOrigin" class="glass-input" style="flex: 1; min-width: 110px; font-size: 11.5px" placeholder="起点 lng,lat" />
          <input v-model="dirDest" class="glass-input" style="flex: 1; min-width: 110px; font-size: 11.5px" placeholder="终点 lng,lat" />
          <button type="button" class="glass-btn-secondary" style="font-size: 12px" :disabled="busyAction === 'direction'" @click="runDirection">规划</button>
        </div>
        <div v-if="dirResult" style="padding: 8px 10px; border-radius: 10px; background: rgba(255,255,255,0.75); font-size: 12px">
          <strong>全程 {{ (dirResult.distance / 1000).toFixed(2) }} km · 约 {{ Math.max(1, Math.round(dirResult.duration / 60)) }} 分钟</strong>
          <ul v-if="dirResult.steps.length" style="margin: 5px 0 0; padding-left: 16px; color: var(--ink-secondary); line-height: 1.5">
            <li v-for="(s, i) in dirResult.steps" :key="i">{{ s }}</li>
          </ul>
        </div>
      </div>

      <!-- IP 定位 -->
      <div class="glass-panel" style="padding: 14px; display: flex; flex-direction: column; gap: 8px" :style="selectedTool === 'ip_location' ? { outline: '2px solid rgba(37,99,235,0.45)' } : {}">
        <strong style="font-size: 13.5px">IP 城市定位 <span class="cm-note-meta">ip_location</span></strong>
        <div style="display: flex; gap: 6px">
          <input v-model="ipInput" class="glass-input" style="flex: 1" placeholder="留空自动检测当前 IP，或输入公网 IPv4" />
          <button type="button" class="glass-btn-secondary" style="font-size: 12px" :disabled="busyAction === 'ip_location'" @click="runIpLocation">定位</button>
        </div>
        <div v-if="ipResult" style="padding: 8px 10px; border-radius: 10px; background: rgba(255,255,255,0.75); font-size: 12px; display: flex; justify-content: space-between; align-items: center; gap: 8px">
          <div>
            <strong v-if="ipResult.city">{{ ipResult.province }} · {{ ipResult.city }} ({{ ipResult.adcode }})</strong>
            <span v-else class="cm-note-meta">{{ ipResult.message || `IP ${ipResult.ip} 未识别到城市` }}</span>
          </div>
          <button
            v-if="SUPPORTED_CITIES.includes(ipResult.city)"
            type="button"
            class="glass-pill"
            style="font-size: 11px"
            @click="emit('cityChange', ipResult.city)"
          >
            切至{{ ipResult.city }}
          </button>
        </div>
      </div>

      <!-- 个人分享地图 + 二维码 -->
      <div class="glass-panel" style="padding: 14px; display: flex; flex-direction: column; gap: 8px" :style="selectedTool === 'personal_map' ? { outline: '2px solid rgba(37,99,235,0.45)' } : {}">
        <strong style="font-size: 13.5px">个人地图与二维码分享 <span class="cm-note-meta">personal_map · 已选 {{ selectedMapPois.length }} 点</span></strong>
        <div style="display: flex; gap: 6px">
          <input v-model="mapTitle" class="glass-input" style="flex: 1" placeholder="分享路线标题" />
          <button type="button" class="glass-btn-primary" style="font-size: 12px; padding: 6px 12px" :disabled="busyAction === 'personal_map'" @click="runPersonalMap">生成链接</button>
        </div>
        <div v-if="selectedMapPois.length" style="display: flex; gap: 4px; flex-wrap: wrap">
          <span v-for="p in selectedMapPois" :key="p.name" class="glass-tag blue" style="font-size: 10.5px; cursor: pointer" @click="toggleMapPoi(p)">{{ p.name }} ×</span>
        </div>
        <div v-if="mapShareResult" style="padding: 8px 10px; border-radius: 10px; background: rgba(236,253,245,0.8); font-size: 12px; display: flex; align-items: center; gap: 10px; flex-wrap: wrap">
          <img v-if="mapShareResult.qrUrl" :src="mapShareResult.qrUrl" alt="路线二维码" style="width: 68px; height: 68px; border-radius: 8px; border: 1px solid rgba(15,23,42,0.1)" />
          <div style="display: flex; flex-direction: column; gap: 4px">
            <a v-if="mapShareResult.url" :href="mapShareResult.url" target="_blank" rel="noopener noreferrer" style="color: #047857; font-weight: 700">打开可分享路线图 →</a>
            <span v-else class="cm-note-meta">{{ mapShareResult.raw }}</span>
          </div>
        </div>
      </div>
    </div>

    <!-- Tab 2: Async Spatial Big-Data & Crowd Profiles -->
    <div v-else-if="activeBench === 'bigdata'" class="glass-grid-2">
      <!-- 等时圈 -->
      <div class="glass-panel" style="padding: 14px; display: flex; flex-direction: column; gap: 8px" :style="selectedTool === 'isochrone' ? { outline: '2px solid rgba(37,99,235,0.45)' } : {}">
        <strong style="font-size: 13.5px">等时圈可达范围 <span class="cm-note-meta">isochrone · 6模式×1–60分钟</span></strong>
        <div style="display: flex; gap: 6px; flex-wrap: wrap; align-items: center; font-size: 12px">
          <select v-model.number="transportMode" class="glass-select" style="width: 112px">
            <option :value="2">步行导航</option>
            <option :value="3">普通自行车</option>
            <option :value="4">两轮电动车</option>
            <option :value="6">公共交通</option>
            <option :value="5">驾车距离</option>
            <option :value="1">步行距离</option>
          </select>
          <input v-model.number="travelMinutes" type="number" min="1" max="60" class="glass-input" style="width: 68px" />
          <span>分钟</span>
          <button type="button" class="glass-btn-primary" style="font-size: 12px; padding: 6px 12px" :disabled="busyAction === 'isochrone'" @click="handleIsochrone">
            生成等时圈
          </button>
        </div>
        <div class="cm-note-meta">提交后在「异步任务与结果」中刷新，完成即可一键将真实多边形绘制到漫游地图。</div>
      </div>

      <!-- 单地点客群画像 -->
      <div class="glass-panel" style="padding: 14px; display: flex; flex-direction: column; gap: 8px" :style="selectedTool === 'single_location_profile' ? { outline: '2px solid rgba(37,99,235,0.45)' } : {}">
        <strong style="font-size: 13.5px">单地点客群画像 <span class="cm-note-meta">single_location_profile</span></strong>
        <div style="display: flex; gap: 6px; flex-wrap: wrap; align-items: center; font-size: 12px">
          <select v-model="profileScope" class="glass-select" style="width: 100px">
            <option value="circle">圆形商圈</option>
            <option value="poi">指定 POI</option>
          </select>
          <input v-if="profileScope === 'poi'" v-model="profilePoiId" class="glass-input" style="flex: 1; min-width: 120px" placeholder="高德 POI ID" />
          <input v-model="startDate" class="glass-input" style="width: 94px" placeholder="yyyyMMdd" />
          <span>~</span>
          <input v-model="endDate" class="glass-input" style="width: 94px" placeholder="yyyyMMdd" />
        </div>
        <button type="button" class="glass-btn-primary" style="align-self: flex-start; font-size: 12px; padding: 6px 12px" :disabled="busyAction === 'single_profile'" @click="handleSingleProfile">
          发起单地点客群画像
        </button>
      </div>

      <!-- 驻留人数 / 客流 / 车流 / 公交圈选 -->
      <div class="glass-panel" style="padding: 14px; display: flex; flex-direction: column; gap: 8px">
        <strong style="font-size: 13.5px">驻留、客流、车流与公交圈选</strong>
        <div style="display: flex; gap: 6px; flex-wrap: wrap; font-size: 12px; align-items: center">
          <input v-model="stayPoiId" class="glass-input" style="flex: 1; min-width: 120px" placeholder="驻留分析 POI ID" />
          <label style="display: inline-flex; gap: 4px; align-items: center"><input v-model="stayHourly" type="checkbox" /> 逐小时</label>
          <button type="button" class="glass-btn-secondary" style="font-size: 12px" :disabled="busyAction === 'stay_stats'" @click="handleStayStats">驻留统计</button>
        </div>
        <div style="display: flex; gap: 6px; flex-wrap: wrap">
          <input v-model="busLineName" class="glass-input" style="width: 90px" placeholder="1路" />
          <button type="button" class="glass-btn-secondary" style="font-size: 12px" :disabled="busyAction === 'area_select'" @click="handleAreaSelect">公交缓冲圈选</button>
          <button type="button" class="glass-btn-secondary" style="font-size: 12px" :disabled="busyAction === 'grid_traffic'" @click="handleGridTraffic">网格客流常驻</button>
          <button type="button" class="glass-btn-secondary" style="font-size: 12px" :disabled="busyAction === 'road_traffic'" @click="handleRoadTraffic">道路车流统计</button>
        </div>
      </div>

      <div class="glass-panel" style="padding: 14px; display: flex; flex-direction: column; gap: 6px">
        <strong style="font-size: 13.5px">多地点高级人群分析（API 已就绪）</strong>
        <div class="cm-note-meta" style="line-height: 1.6">
          后端已同步挂载 <code>crowd_aggregate_profile</code>（1–200 点聚合画像）、<code>crowd_batch_profile</code>（5–40 范围横向对比）、<code>crowd_set_count</code>（跨店交并差去重计数），可通过开放路由或业务报表任务直接调用。
        </div>
      </div>
    </div>

    <!-- Tab 3: Sync Fence / Grid / Brand Stats -->
    <div v-else-if="activeBench === 'stats'" class="glass-panel" style="padding: 14px; display: flex; flex-direction: column; gap: 10px">
      <div style="display: flex; gap: 8px; flex-wrap: wrap; align-items: center">
        <input v-model="categoryKeyword" class="glass-input" style="width: 160px" placeholder="业态关键词，如 咖啡" />
        <select v-model.number="gridSize" class="glass-select" style="width: 110px">
          <option :value="100">100m 网格</option>
          <option :value="500">500m 网格</option>
        </select>
        <button type="button" class="glass-btn-secondary" style="font-size: 12px" :disabled="busyAction === 'poi_cat'" @click="handleCategoryStats">围栏品类统计</button>
        <button type="button" class="glass-btn-secondary" style="font-size: 12px" :disabled="busyAction === 'grid_cat'" @click="handleGridCategoryStats">网格品类热力</button>
      </div>
      <div style="display: flex; gap: 8px; flex-wrap: wrap; align-items: center">
        <input v-model="brandInput" class="glass-input" style="flex: 1; min-width: 180px" placeholder="品牌名，逗号分隔" />
        <button type="button" class="glass-btn-secondary" style="font-size: 12px" :disabled="busyAction === 'brand_search'" @click="handleBrandSearch">查品牌标准编码</button>
      </div>
      <div v-if="syncResult" style="padding: 10px; border-radius: 10px; background: rgba(248,250,252,0.9)">
        <div style="display: flex; justify-content: space-between; margin-bottom: 4px">
          <strong style="font-size: 12.5px">{{ syncResult.title }}</strong>
          <button type="button" class="glass-pill" style="font-size: 11px" @click="syncResult = null">收起</button>
        </div>
        <pre style="margin: 0; font-size: 11px; max-height: 200px; overflow: auto; white-space: pre-wrap">{{ previewJson(syncResult.payload) }}</pre>
      </div>
    </div>

    <!-- Tab 4: Persisted Async Tasks with Visual Profile Bars & Draw Isochrone -->
    <div v-else class="glass-panel" style="padding: 14px">
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px">
        <strong style="font-size: 13.5px">持久化异步任务列表（免重复扣费）</strong>
        <button type="button" class="glass-pill" style="font-size: 11px" @click="loadTasks">刷新列表</button>
      </div>
      <div v-if="!tasks.length" class="cm-note-meta">暂未发起异步大数据任务。在「空间分析」发起等时圈或客群画像后，进度与结果会自动持久化保存在这里。</div>
      <div v-else style="display: flex; flex-direction: column; gap: 8px">
        <div
          v-for="t in tasks"
          :key="t.taskId"
          style="padding: 10px 12px; border-radius: 12px; background: rgba(255,255,255,0.78); border: 1px solid rgba(148,163,184,0.22); display: flex; flex-direction: column; gap: 6px"
        >
          <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap">
            <div>
              <strong style="font-size: 12.5px">{{ t.label }}</strong>
              <span class="glass-tag" :class="t.statusCode === 2 ? 'green' : t.statusCode === 3 ? 'rose' : 'blue'" style="margin-left: 6px; font-size: 10.5px">{{ t.statusName }}</span>
            </div>
            <div style="display: flex; gap: 6px">
              <button
                v-if="t.toolName === 'isochrone' && extractGeojsonFromResult(t.result)"
                type="button"
                class="glass-btn-primary"
                style="font-size: 11px; padding: 3px 10px"
                @click="emit('drawIsochrone', { label: t.label, geojson: extractGeojsonFromResult(t.result)! })"
              >
                在地图绘制等时圈 →
              </button>
              <button type="button" class="glass-pill" style="font-size: 11px" :disabled="busyAction === `poll-${t.taskId}`" @click="handleRefreshTask(t)">
                {{ busyAction === `poll-${t.taskId}` ? '查询中…' : '刷新进度 / 取结果' }}
              </button>
            </div>
          </div>
          <div class="cm-note-meta">任务号 {{ t.taskId }} · 能力 {{ t.toolName }}</div>

          <!-- Visualized Crowd Profile Bars -->
          <div v-if="t.result && extractProfileBars(t.result).length" style="display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 8px; margin-top: 4px">
            <div v-for="grp in extractProfileBars(t.result)" :key="grp.group" style="padding: 8px 10px; border-radius: 10px; background: rgba(239,246,255,0.65)">
              <strong style="font-size: 11.5px">{{ grp.group }}</strong>
              <div v-for="bar in grp.items" :key="bar.label" style="margin-top: 4px; font-size: 11px">
                <div style="display: flex; justify-content: space-between"><span>{{ bar.label }}</span><span>{{ bar.raw }}</span></div>
                <div style="height: 6px; border-radius: 99px; background: rgba(148,163,184,0.22)">
                  <div :style="{ width: `${bar.pct}%`, height: '100%', borderRadius: '99px', background: 'linear-gradient(90deg,#2563eb,#10b981)' }" />
                </div>
              </div>
            </div>
          </div>
          <pre v-else-if="t.result" style="margin: 2px 0 0; font-size: 11px; max-height: 140px; overflow: auto; background: rgba(241,245,249,0.85); padding: 8px; border-radius: 8px; white-space: pre-wrap">{{ previewJson(t.result) }}</pre>
        </div>
      </div>
    </div>

    <!-- Searchable 2-Column Capability Directory (matching platform layout) -->
    <div class="glass-panel" style="padding: 14px; display: flex; flex-direction: column; gap: 10px">
      <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap">
        <strong style="font-size: 13.5px">全部 API 能力清单（{{ filteredTools.length }} / {{ tools.length || 24 }}）</strong>
        <input v-model="capSearch" class="glass-input" style="width: 240px; font-size: 12px" placeholder="搜索名称、工具名或说明…" />
      </div>
      <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(290px, 1fr)); gap: 8px">
        <button
          v-for="item in filteredTools"
          :key="item.name"
          type="button"
          style="text-align: left; cursor: pointer; padding: 11px 13px; border-radius: 12px; background: rgba(255,255,255,0.78); border: 1px solid rgba(148,163,184,0.22); display: flex; flex-direction: column; gap: 4px"
          @click="jumpToTool(item)"
        >
          <div style="display: flex; justify-content: space-between; align-items: center; gap: 6px; width: 100%">
            <div style="display: flex; align-items: center; gap: 6px">
              <strong style="font-size: 13px; color: var(--ink-primary)">{{ item.label }}</strong>
              <span class="cm-note-meta" style="font-size: 11px">{{ CATEGORY_LABELS[item.category] }}</span>
            </div>
            <span class="glass-tag" :class="item.billing === 'free' ? 'green' : 'amber'" style="font-size: 9.5px">
              {{ item.billing === 'free' ? '免积分' : '按需' }}
            </span>
          </div>
          <code style="font-size: 11px; background: rgba(241,245,249,0.9); color: #334155; padding: 2px 7px; border-radius: 6px; align-self: flex-start">{{ item.name }}</code>
          <div style="font-size: 11.5px; color: var(--ink-secondary); line-height: 1.45">{{ item.description }}</div>
        </button>
      </div>
    </div>
  </div>
</template>
