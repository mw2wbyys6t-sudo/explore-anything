<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { qianyuApi, type QianyuTaskRecord } from '../../api/v1';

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

const CITY_CENTERS: Record<string, { lng: number; lat: number; adcode: string }> = {
  杭州: { lng: 120.148732, lat: 30.259244, adcode: '330106' },
  上海: { lng: 121.4596, lat: 31.1705, adcode: '310104' },
  成都: { lng: 104.0545, lat: 30.6352, adcode: '510107' },
  北京: { lng: 116.4959, lat: 39.9841, adcode: '110105' },
  广州: { lng: 113.2939, lat: 23.1243, adcode: '440104' },
  深圳: { lng: 113.9245, lat: 22.5364, adcode: '440305' },
};

const SUPPORTED_CITIES = Object.keys(CITY_CENTERS);

function fmtYmd(daysAgo: number): string {
  const d = new Date(Date.now() - daysAgo * 86400_000);
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
}

type SlimTab = 'insights' | 'search' | 'records';
const activeTab = ref<SlimTab>('insights');
const connected = ref(false);
const statusNote = ref('');
const tasks = ref<QianyuTaskRecord[]>([]);
const busyAction = ref('');
const feedback = ref('');
const feedbackTone = ref<'ok' | 'err'>('ok');

const currentCityMeta = computed(() => {
  const preset = CITY_CENTERS[props.city] || CITY_CENTERS['杭州'];
  return {
    lng: props.focusPoi?.lng ?? props.center?.lng ?? preset.lng,
    lat: props.focusPoi?.lat ?? props.center?.lat ?? preset.lat,
    adcode: preset.adcode,
  };
});
const locationStr = computed(
  () => `${currentCityMeta.value.lng.toFixed(6)},${currentCityMeta.value.lat.toFixed(6)}`
);
const areaCircle = computed(() => ({
  location: locationStr.value,
  radius: Math.min(10000, Math.max(100, props.radius || 3000)),
}));

// ---- 客群与出行圈 ----
const travelMinutes = ref(15);
const transportMode = ref<1 | 2 | 3 | 4 | 5 | 6>(2);
const startDate = ref(fmtYmd(9));
const endDate = ref(fmtYmd(3));
const categoryKeyword = ref(props.keyword || '咖啡');
const brandInput = ref('星巴克,瑞幸咖啡,Manner');
const syncResult = ref<{ title: string; payload: unknown } | null>(null);

// ---- 地址与多主题搜 ----
const geoAddress = ref(props.city === '北京' ? '北京市东城区景山前街4号' : `${props.city}市西湖区北山街84号`);
const geoResults = ref<Array<{ formattedAddress: string; lng: number; lat: number; level: string }>>([]);
const searchInput = ref('咖啡; 独立书店; 展馆');
const searchResults = ref<Array<{ id: string; name: string; address: string; lng: number; lat: number }>>([]);
const selectedMapPois = ref<Array<{ id: string; name: string; lng: number; lat: number }>>([]);
const mapTitle = ref(`${props.city}探索精选路线`);
const mapShareResult = ref<{ url: string; qrUrl: string; raw: string } | null>(null);
const ipInput = ref('');
const ipResult = ref<{ province: string; city: string; message?: string } | null>(null);

watch(
  () => props.focusPoi,
  (fp) => {
    if (fp?.poiId) activeTab.value = 'insights';
  },
  { immediate: true }
);

function notify(msg: string, tone: 'ok' | 'err' = 'ok') {
  feedback.value = msg;
  feedbackTone.value = tone;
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
        const hit = extractGeojsonFromResult(JSON.parse(nested) as Record<string, unknown>);
        if (hit) return hit;
      } catch {
        // ignore
      }
    }
  }
  return null;
}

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
  try {
    const s = await qianyuApi.getStatus();
    connected.value = s.connected;
    statusNote.value = s.note;
  } catch {
    statusNote.value = '暂未同步实时状态';
  }
}

async function loadTasks() {
  try {
    const r = await qianyuApi.listTasks();
    tasks.value = r.tasks;
  } catch {
    // guest mode ignores history
  }
}

async function runAsync(key: string, fn: () => Promise<{ task: QianyuTaskRecord }>) {
  busyAction.value = key;
  try {
    const res = await fn();
    tasks.value = [res.task, ...tasks.value.filter((t) => t.taskId !== res.task.taskId)];
    activeTab.value = 'records';
    notify(`已开始分析「${res.task.label}」，稍后刷新即可查看结果`);
  } catch (err) {
    notify(err instanceof Error ? err.message : '请先登录后再发起测算', 'err');
  } finally {
    busyAction.value = '';
  }
}

async function runSync(key: string, title: string, fn: () => Promise<{ data: Record<string, unknown> }>) {
  busyAction.value = key;
  try {
    const res = await fn();
    syncResult.value = { title, payload: res.data };
    notify(`已完成：${title}`);
  } catch (err) {
    notify(err instanceof Error ? err.message : '请先登录后再查看周边分布', 'err');
  } finally {
    busyAction.value = '';
  }
}

const handleIsochrone = () =>
  runAsync('isochrone', () =>
    qianyuApi.submitIsochrone({
      location: locationStr.value,
      travelTimeMinutes: travelMinutes.value,
      transportModeCode: transportMode.value,
      originName: props.focusPoi?.name || `${props.city}中心商圈`,
      label: `${props.focusPoi?.name || props.city} ${travelMinutes.value}分钟出行圈`,
    })
  );

const handleProfile = () =>
  runAsync('profile', () =>
    qianyuApi.submitSingleProfile({
      area: props.focusPoi?.poiId ? { poiId: props.focusPoi.poiId } : areaCircle.value,
      startTime: startDate.value,
      endTime: endDate.value,
      label: `${props.focusPoi?.name || props.city} 到店客群画像`,
    })
  );

const handleGridTraffic = () =>
  runAsync('grid_traffic', () =>
    qianyuApi.submitGridTraffic({
      area: { adcode: currentCityMeta.value.adcode },
      startTime: startDate.value,
      endTime: endDate.value,
      label: `${props.city}片区客流热度`,
    })
  );

const handleRoadTraffic = () =>
  runAsync('road_traffic', () =>
    qianyuApi.submitRoadTraffic({
      area: areaCircle.value,
      startTime: startDate.value,
      endTime: endDate.value,
      label: `${props.city}道路车流热度`,
    })
  );

const handleCategoryStats = () =>
  runSync('cat', `${props.city}「${categoryKeyword.value}」周边分布`, () =>
    qianyuApi.poiCategoryStats({ area: areaCircle.value, nameKeywords: categoryKeyword.value.trim() || '咖啡' })
  );

const handleBrandSearch = () =>
  runSync('brand', '品牌分布检索', () => qianyuApi.searchBrands(brandInput.value.trim()));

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
        return {
          formattedAddress: String(g.formattedAddress || g.formatted_address || geoAddress.value),
          lng: typeof coord.longitude === 'number' ? coord.longitude : Number(lngS),
          lat: typeof coord.latitude === 'number' ? coord.latitude : Number(latS),
          level: String(g.level || ''),
        };
      })
      .filter((x) => Number.isFinite(x.lng) && Number.isFinite(x.lat));
    notify(geoResults.value.length ? `已找到 ${geoResults.value.length} 处匹配位置` : '未找到对应位置，请补充门牌号');
  } catch (err) {
    notify(err instanceof Error ? err.message : '请先登录后再使用地址找点', 'err');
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
  busyAction.value = 'search';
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
      .slice(0, 16)
      .map((p) => {
        const coord = (p.coordinate || {}) as { longitude?: number; latitude?: number };
        const [lngS, latS] = String(p.location || '').split(',');
        return {
          id: String(p.id || p.poiId || ''),
          name: String(p.name || '未命名地点'),
          address: String(p.address || p.adname || ''),
          lng: typeof coord.longitude === 'number' ? coord.longitude : Number(lngS),
          lat: typeof coord.latitude === 'number' ? coord.latitude : Number(latS),
        };
      })
      .filter((x) => Number.isFinite(x.lng) && Number.isFinite(x.lat));
    notify(`共找到 ${searchResults.value.length} 个推荐点位`);
  } catch (err) {
    notify(err instanceof Error ? err.message : '请先登录后再进行多主题检索', 'err');
  } finally {
    busyAction.value = '';
  }
}

function toggleMapPoi(p: { id: string; name: string; lng: number; lat: number }) {
  const exists = selectedMapPois.value.find((x) => x.name === p.name);
  selectedMapPois.value = exists
    ? selectedMapPois.value.filter((x) => x.name !== p.name)
    : selectedMapPois.value.length < 16
      ? [...selectedMapPois.value, p]
      : selectedMapPois.value;
}

async function runPersonalMap() {
  if (!selectedMapPois.value.length) {
    notify('请先在上方「多主题一起找」点选地点加入路线', 'err');
    return;
  }
  busyAction.value = 'pmap';
  mapShareResult.value = null;
  try {
    const r = await qianyuApi.createPersonalMap({
      orgName: mapTitle.value.trim() || `${props.city}探索地图`,
      city: props.city,
      lineList: [
        {
          title: mapTitle.value.trim() || `${props.city}路线`,
          pointInfoList: selectedMapPois.value.map((p) => ({ name: p.name, lon: p.lng, lat: p.lat, poiId: p.id })),
        },
      ],
    });
    const d = (r.data || {}) as Record<string, unknown>;
    const url = String(d.url ?? d.shareUrl ?? d.mapUrl ?? d.h5Url ?? d.shortUrl ?? '');
    const qrUrl = String(d.qrcode ?? d.qrCodeUrl ?? d.qr_url ?? '');
    mapShareResult.value = { url, qrUrl, raw: url ? '' : JSON.stringify(d).slice(0, 200) };
    notify(url ? '分享路线图已生成' : '已返回路线图内容');
  } catch (err) {
    notify(err instanceof Error ? err.message : '请先登录后再生成分享路线图', 'err');
  } finally {
    busyAction.value = '';
  }
}

async function runIpLocation() {
  busyAction.value = 'ip';
  ipResult.value = null;
  try {
    const r = await qianyuApi.ipLocation(ipInput.value.trim() || undefined);
    const d = (r.data || {}) as Record<string, unknown>;
    ipResult.value = {
      province: String(d.province || ''),
      city: String(d.city || '').replace(/市$/, ''),
      message: String(d.message || ''),
    };
    notify(r.isPrivateIp ? '当前为本地网络环境' : `已识别：${ipResult.value.province} ${ipResult.value.city}`);
  } catch (err) {
    notify(err instanceof Error ? err.message : '请先登录后再识别城市', 'err');
  } finally {
    busyAction.value = '';
  }
}

async function handleRefreshTask(task: QianyuTaskRecord) {
  busyAction.value = `poll-${task.taskId}`;
  try {
    const r = await qianyuApi.refreshTask(task.taskId, task.taskType);
    if (r.task) {
      tasks.value = tasks.value.map((t) => (t.taskId === task.taskId ? r.task! : t));
      notify(`「${task.label}」：${r.task.statusName}`);
    }
  } catch (err) {
    notify(err instanceof Error ? err.message : '暂时没拉到最新进展，请稍后再试', 'err');
  } finally {
    busyAction.value = '';
  }
}

function previewJson(val: unknown): string {
  try {
    const s = JSON.stringify(val, null, 2);
    return s.length > 2000 ? `${s.slice(0, 2000)}\n...（已精简显示）` : s;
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
    <!-- Slim Header -->
    <div class="glass-panel" style="padding: 12px 16px; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px; background: rgba(236, 253, 245, 0.72)">
      <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap">
        <strong style="font-size: 14.5px">商圈与出行研判</strong>
        <span class="glass-tag" :class="connected ? 'green' : 'amber'">{{ connected ? '数据实时在线' : '待连接' }}</span>
        <span v-if="focusPoi?.name" class="glass-tag blue">聚焦：{{ focusPoi.name }}</span>
      </div>
      <span class="cm-note-meta">{{ statusNote || `${city} · 当前中心片区` }}</span>
    </div>

    <!-- 3 Crisp Sub-Tabs -->
    <div style="display: flex; gap: 6px; flex-wrap: wrap">
      <button type="button" :class="activeTab === 'insights' ? 'glass-btn-primary' : 'glass-btn-secondary'" style="font-size: 12px" @click="activeTab = 'insights'">客群与出行圈</button>
      <button type="button" :class="activeTab === 'search' ? 'glass-btn-primary' : 'glass-btn-secondary'" style="font-size: 12px" @click="activeTab = 'search'">地址与多主题搜</button>
      <button type="button" :class="activeTab === 'records' ? 'glass-btn-primary' : 'glass-btn-secondary'" style="font-size: 12px" @click="activeTab = 'records'">分析记录 ({{ tasks.length }})</button>
    </div>

    <div
      v-if="feedback"
      class="glass-panel"
      style="padding: 8px 13px; font-size: 12.5px"
      :style="feedbackTone === 'err' ? { background: 'rgba(255,241,242,0.88)', color: '#be123c' } : { background: 'rgba(239,246,255,0.88)', color: '#1d4ed8' }"
    >
      {{ feedback }}
    </div>

    <!-- Tab 1: 客群与出行圈 (3 clean working cards) -->
    <div v-if="activeTab === 'insights'" style="display: flex; flex-direction: column; gap: 10px">
      <div class="glass-grid-2">
        <div class="glass-panel" style="padding: 14px; display: flex; flex-direction: column; gap: 8px">
          <strong style="font-size: 13.5px">真实出行圈</strong>
          <div style="display: flex; gap: 6px; flex-wrap: wrap; align-items: center; font-size: 12px">
            <select v-model.number="transportMode" class="glass-select" style="width: 98px">
              <option :value="2">步行</option>
              <option :value="3">骑行</option>
              <option :value="4">电动车</option>
              <option :value="6">公交地铁</option>
              <option :value="5">驾车</option>
            </select>
            <input v-model.number="travelMinutes" type="number" min="1" max="60" class="glass-input" style="width: 64px" />
            <span>分钟内</span>
            <button type="button" class="glass-btn-primary" style="font-size: 12px; padding: 6px 12px" :disabled="busyAction === 'isochrone'" @click="handleIsochrone">生成范围</button>
          </div>
          <div class="cm-note-meta">按实际路网测算可达范围，完成后可一键叠绘到漫游地图。</div>
        </div>

        <div class="glass-panel" style="padding: 14px; display: flex; flex-direction: column; gap: 8px">
          <strong style="font-size: 13.5px">到店客群画像 <span v-if="focusPoi?.name" class="cm-note-meta">（{{ focusPoi.name }}）</span></strong>
          <div style="display: flex; gap: 6px; flex-wrap: wrap; align-items: center; font-size: 12px">
            <input v-model="startDate" class="glass-input" style="width: 94px" placeholder="开始日期" />
            <span>~</span>
            <input v-model="endDate" class="glass-input" style="width: 94px" placeholder="结束日期" />
            <button type="button" class="glass-btn-primary" style="font-size: 12px; padding: 6px 12px" :disabled="busyAction === 'profile'" @click="handleProfile">生成画像</button>
          </div>
          <div class="cm-note-meta">查看{{ focusPoi?.name ? '当前门店' : `${city}中心商圈` }}到店客群的年龄、学历、消费力与常驻城市分布。</div>
        </div>
      </div>

      <div class="glass-panel" style="padding: 14px; display: flex; flex-direction: column; gap: 8px">
        <strong style="font-size: 13.5px">周边业态与热度</strong>
        <div style="display: flex; gap: 6px; flex-wrap: wrap; align-items: center">
          <input v-model="categoryKeyword" class="glass-input" style="width: 140px" placeholder="业态关键词" />
          <button type="button" class="glass-btn-secondary" style="font-size: 12px" :disabled="busyAction === 'cat'" @click="handleCategoryStats">查看周边分布</button>
          <input v-model="brandInput" class="glass-input" style="flex: 1; min-width: 140px" placeholder="品牌名，逗号分隔" />
          <button type="button" class="glass-btn-secondary" style="font-size: 12px" :disabled="busyAction === 'brand'" @click="handleBrandSearch">检索品牌</button>
          <button type="button" class="glass-pill" style="font-size: 11.5px" :disabled="busyAction === 'grid_traffic'" @click="handleGridTraffic">片区客流</button>
          <button type="button" class="glass-pill" style="font-size: 11.5px" :disabled="busyAction === 'road_traffic'" @click="handleRoadTraffic">道路车流</button>
        </div>
        <div v-if="syncResult" style="padding: 10px; border-radius: 10px; background: rgba(248,250,252,0.9)">
          <div style="display: flex; justify-content: space-between; margin-bottom: 4px">
            <strong style="font-size: 12.5px">{{ syncResult.title }}</strong>
            <button type="button" class="glass-pill" style="font-size: 11px" @click="syncResult = null">收起</button>
          </div>
          <pre style="margin: 0; font-size: 11px; max-height: 180px; overflow: auto; white-space: pre-wrap">{{ previewJson(syncResult.payload) }}</pre>
        </div>
      </div>
    </div>

    <!-- Tab 2: 地址与多主题搜 (3 clean working cards) -->
    <div v-else-if="activeTab === 'search'" style="display: flex; flex-direction: column; gap: 10px">
      <div class="glass-grid-2">
        <div class="glass-panel" style="padding: 14px; display: flex; flex-direction: column; gap: 8px">
          <strong style="font-size: 13.5px">地址找点</strong>
          <div style="display: flex; gap: 6px">
            <input v-model="geoAddress" class="glass-input" style="flex: 1" placeholder="输入街道或门牌地址…" />
            <button type="button" class="glass-btn-primary" style="font-size: 12px; padding: 6px 12px" :disabled="busyAction === 'geo'" @click="runGeo">定位</button>
          </div>
          <div v-for="(g, i) in geoResults" :key="i" style="padding: 8px 10px; border-radius: 10px; background: rgba(255,255,255,0.75); font-size: 12px; display: flex; justify-content: space-between; gap: 8px; align-items: center">
            <div>
              <strong>{{ g.formattedAddress }}</strong>
              <div class="cm-note-meta">{{ g.level || '精确门址' }}</div>
            </div>
            <button type="button" class="glass-pill" style="font-size: 11px" @click="emit('locateOnMap', { city, placeName: g.formattedAddress, lng: g.lng, lat: g.lat })">看地图 →</button>
          </div>
        </div>

        <div class="glass-panel" style="padding: 14px; display: flex; flex-direction: column; gap: 8px">
          <strong style="font-size: 13.5px">所在城市识别</strong>
          <div style="display: flex; gap: 6px">
            <input v-model="ipInput" class="glass-input" style="flex: 1" placeholder="留空自动识别当前城市" />
            <button type="button" class="glass-btn-secondary" style="font-size: 12px" :disabled="busyAction === 'ip'" @click="runIpLocation">识别</button>
          </div>
          <div v-if="ipResult" style="padding: 8px 10px; border-radius: 10px; background: rgba(255,255,255,0.75); font-size: 12px; display: flex; justify-content: space-between; align-items: center; gap: 8px">
            <strong v-if="ipResult.city">{{ ipResult.province }} · {{ ipResult.city }}</strong>
            <span v-else class="cm-note-meta">{{ ipResult.message || '暂未识别到对应城市' }}</span>
            <button v-if="SUPPORTED_CITIES.includes(ipResult.city)" type="button" class="glass-pill" style="font-size: 11px" @click="emit('cityChange', ipResult.city)">切至{{ ipResult.city }}</button>
          </div>
        </div>
      </div>

      <div class="glass-panel" style="padding: 14px; display: flex; flex-direction: column; gap: 8px">
        <strong style="font-size: 13.5px">多主题一起找 & 生成分享路线图</strong>
        <div style="display: flex; gap: 6px; flex-wrap: wrap">
          <input v-model="searchInput" class="glass-input" style="flex: 1; min-width: 180px" placeholder="分号隔开，如：咖啡; 独立书店; 展馆" />
          <button type="button" class="glass-btn-primary" style="font-size: 12px; padding: 6px 12px" :disabled="busyAction === 'search'" @click="runBatchSearch">搜索</button>
        </div>
        <div v-if="searchResults.length" style="max-height: 165px; overflow: auto; display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 6px">
          <div v-for="(p, i) in searchResults" :key="i" style="padding: 7px 9px; border-radius: 9px; background: rgba(255,255,255,0.75); font-size: 12px; display: flex; justify-content: space-between; gap: 6px; align-items: center">
            <div style="min-width: 0">
              <strong>{{ p.name }}</strong>
              <div class="cm-note-meta" style="white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{{ p.address }}</div>
            </div>
            <div style="display: flex; gap: 4px; flex: none">
              <button type="button" class="glass-pill" style="font-size: 10.5px; padding: 2px 7px" @click="toggleMapPoi(p)">{{ selectedMapPois.some((x) => x.name === p.name) ? '已加' : '+路线' }}</button>
              <button type="button" class="glass-pill" style="font-size: 10.5px; padding: 2px 7px" @click="emit('locateOnMap', { city, placeName: p.name, lng: p.lng, lat: p.lat })">看图</button>
            </div>
          </div>
        </div>
        <div v-if="selectedMapPois.length" style="display: flex; gap: 6px; flex-wrap: wrap; align-items: center; padding-top: 6px; border-top: 1px dashed rgba(148,163,184,0.25)">
          <input v-model="mapTitle" class="glass-input" style="flex: 1; min-width: 160px" placeholder="路线名称" />
          <span class="cm-note-meta">已选 {{ selectedMapPois.length }} 点</span>
          <button type="button" class="glass-btn-primary" style="font-size: 12px; padding: 6px 12px" :disabled="busyAction === 'pmap'" @click="runPersonalMap">生成分享图</button>
        </div>
        <div v-if="mapShareResult" style="padding: 8px 10px; border-radius: 10px; background: rgba(236,253,245,0.8); font-size: 12px; display: flex; align-items: center; gap: 10px">
          <img v-if="mapShareResult.qrUrl" :src="mapShareResult.qrUrl" alt="路线二维码" style="width: 64px; height: 64px; border-radius: 8px" />
          <a v-if="mapShareResult.url" :href="mapShareResult.url" target="_blank" rel="noopener noreferrer" style="color: #047857; font-weight: 700">打开可分享路线图 →</a>
          <span v-else class="cm-note-meta">{{ mapShareResult.raw }}</span>
        </div>
      </div>
    </div>

    <!-- Tab 3: 分析记录 -->
    <div v-else class="glass-panel" style="padding: 14px">
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px">
        <strong style="font-size: 13.5px">历史分析记录与结果</strong>
        <button type="button" class="glass-pill" style="font-size: 11px" @click="loadTasks">刷新</button>
      </div>
      <div v-if="!tasks.length" class="cm-note-meta">暂时还没有记录。在「客群与出行圈」发起测算后，进度与结果会自动保存在这里。</div>
      <div v-else style="display: flex; flex-direction: column; gap: 8px">
        <div v-for="t in tasks" :key="t.taskId" style="padding: 10px 12px; border-radius: 12px; background: rgba(255,255,255,0.78); border: 1px solid rgba(148,163,184,0.22); display: flex; flex-direction: column; gap: 6px">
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
                在地图查看范围 →
              </button>
              <button type="button" class="glass-pill" style="font-size: 11px" :disabled="busyAction === `poll-${t.taskId}`" @click="handleRefreshTask(t)">
                {{ busyAction === `poll-${t.taskId}` ? '更新中…' : '查看进展' }}
              </button>
            </div>
          </div>
          <div v-if="t.result && extractProfileBars(t.result).length" style="display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 8px">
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
  </div>
</template>
