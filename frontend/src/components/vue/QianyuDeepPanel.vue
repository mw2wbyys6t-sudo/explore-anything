<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { qianyuApi, type QianyuCapabilityMeta, type QianyuTaskRecord } from '../../api/v1';

const props = defineProps<{
  city: string;
  keyword: string;
  center?: { lng: number; lat: number };
  radius?: number;
}>();

const CITY_CENTERS: Record<string, { lng: number; lat: number; adcode: string; citycode: string }> = {
  杭州: { lng: 120.148732, lat: 30.259244, adcode: '330106', citycode: '0571' },
  上海: { lng: 121.4596, lat: 31.1705, adcode: '310104', citycode: '021' },
  成都: { lng: 104.0545, lat: 30.6352, adcode: '510107', citycode: '028' },
  北京: { lng: 116.4959, lat: 39.9841, adcode: '110105', citycode: '010' },
  广州: { lng: 113.2939, lat: 23.1243, adcode: '440104', citycode: '020' },
  深圳: { lng: 113.9245, lat: 22.5364, adcode: '440305', citycode: '0755' },
};

function fmtYmd(daysAgo: number): string {
  const d = new Date(Date.now() - daysAgo * 86400_000);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}${m}${day}`;
}

const statusLoading = ref(false);
const connected = ref(false);
const toolCount = ref(24);
const tools = ref<QianyuCapabilityMeta[]>([]);
const statusNote = ref('');

const tasks = ref<QianyuTaskRecord[]>([]);
const busyAction = ref('');
const feedback = ref('');
const feedbackTone = ref<'ok' | 'err'>('ok');
const syncResult = ref<{ title: string; payload: unknown } | null>(null);

// Interactive controls
const brandInput = ref('星巴克,瑞幸咖啡,Manner');
const categoryKeyword = ref(props.keyword || '咖啡');
const gridSize = ref<100 | 500>(500);
const travelMinutes = ref(15);
const transportMode = ref<1 | 2 | 3 | 4 | 5 | 6>(2);
const startDate = ref(fmtYmd(9));
const endDate = ref(fmtYmd(3));

const currentCityMeta = computed(() => {
  const preset = CITY_CENTERS[props.city] || CITY_CENTERS['杭州'];
  return {
    lng: props.center?.lng ?? preset.lng,
    lat: props.center?.lat ?? preset.lat,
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

const groupedTools = computed(() => [
  { key: 'foundation', title: '基础定位与一键唤起', items: tools.value.filter((t) => t.category === 'foundation') },
  { key: 'spatial_stats', title: '围栏与网格业态统计', items: tools.value.filter((t) => t.category === 'spatial_stats') },
  { key: 'async_bigdata', title: '时空客流 / 车流 / 客群画像', items: tools.value.filter((t) => t.category === 'async_bigdata') },
  { key: 'task_control', title: '任务进度与结果提取', items: tools.value.filter((t) => t.category === 'task_control') },
]);

function notify(msg: string, tone: 'ok' | 'err' = 'ok') {
  feedback.value = msg;
  feedbackTone.value = tone;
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

async function runSyncAction(key: string, title: string, fn: () => Promise<{ data: Record<string, unknown> }>) {
  busyAction.value = key;
  feedback.value = '';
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
  feedback.value = '';
  try {
    const res = await fn();
    tasks.value = [res.task, ...tasks.value.filter((t) => t.taskId !== res.task.taskId)];
    notify(`已提交异步任务：${res.task.label}（点击下方刷新进度）`);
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
    qianyuApi.poiCategoryStats({
      area: areaCircle.value,
      nameKeywords: categoryKeyword.value.trim() || props.keyword || '咖啡',
    })
  );
}

async function handleGridCategoryStats() {
  await runSyncAction('grid_cat', `${props.city} ${gridSize.value}m 网格品类分布`, () =>
    qianyuApi.gridPoiCategoryStats({
      area: areaCircle.value,
      nameKeywords: categoryKeyword.value.trim() || props.keyword || '咖啡',
      gridSize: gridSize.value,
    })
  );
}

async function handleIsochrone() {
  await runAsyncAction('isochrone', () =>
    qianyuApi.submitIsochrone({
      location: locationStr.value,
      travelTimeMinutes: travelMinutes.value,
      transportModeCode: transportMode.value,
      originName: `${props.city}中心商圈`,
      label: `${props.city} ${travelMinutes.value}分钟等时圈`,
    })
  );
}

async function handleSingleProfile() {
  await runAsyncAction('single_profile', () =>
    qianyuApi.submitSingleProfile({
      area: areaCircle.value,
      startTime: startDate.value,
      endTime: endDate.value,
      label: `${props.city}商圈客群画像 (${startDate.value}–${endDate.value})`,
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
    return s.length > 2600 ? `${s.slice(0, 2600)}\n...（结果较长，已截断预览）` : s;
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
    <!-- Status header -->
    <div class="glass-panel" style="padding: 14px 16px; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px; background: rgba(236, 253, 245, 0.72)">
      <div>
        <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap">
          <strong style="font-size: 14.5px">全量空间与客群洞察工作台</strong>
          <span class="glass-tag" :class="connected ? 'green' : 'amber'">
            {{ statusLoading ? '正在探测…' : connected ? `已联通 ${toolCount} 项能力` : '离线待机' }}
          </span>
        </div>
        <div class="cm-note-meta" style="margin-top: 3px">{{ statusNote || '支持实时围栏统计、网格热力、多模式等时圈、车流驻留与客群画像，均按需触发防误扣。' }}</div>
      </div>
      <div style="display: flex; gap: 6px; font-size: 12px; color: var(--ink-secondary)">
        <span class="glass-tag blue">中心 {{ city }} ({{ locationStr }})</span>
      </div>
    </div>

    <div
      v-if="feedback"
      class="glass-panel"
      style="padding: 10px 14px; font-size: 12.5px"
      :style="feedbackTone === 'err' ? { background: 'rgba(255,241,242,0.88)', color: '#be123c' } : { background: 'rgba(239,246,255,0.88)', color: '#1d4ed8' }"
    >
      {{ feedback }}
    </div>

    <!-- Sync spatial stats controls -->
    <div class="glass-grid-2">
      <div class="glass-panel" style="padding: 14px; display: flex; flex-direction: column; gap: 8px">
        <strong style="font-size: 13.5px">同步围栏与品牌统计（即时返回）</strong>
        <div style="display: flex; gap: 8px; flex-wrap: wrap; align-items: center">
          <input v-model="categoryKeyword" class="glass-input" style="flex: 1; min-width: 120px" placeholder="业态关键词，如 咖啡" />
          <select v-model.number="gridSize" class="glass-select" style="width: 110px">
            <option :value="100">100m 网格</option>
            <option :value="500">500m 网格</option>
          </select>
        </div>
        <div style="display: flex; gap: 6px; flex-wrap: wrap">
          <button type="button" class="glass-btn-secondary" style="font-size: 12px" :disabled="busyAction === 'poi_cat'" @click="handleCategoryStats">
            {{ busyAction === 'poi_cat' ? '统计中…' : '围栏品类统计' }}
          </button>
          <button type="button" class="glass-btn-secondary" style="font-size: 12px" :disabled="busyAction === 'grid_cat'" @click="handleGridCategoryStats">
            {{ busyAction === 'grid_cat' ? '统计中…' : '网格品类热力' }}
          </button>
        </div>
        <div style="display: flex; gap: 6px; flex-wrap: wrap; margin-top: 2px">
          <input v-model="brandInput" class="glass-input" style="flex: 1; min-width: 160px; font-size: 12px" placeholder="品牌名，逗号分隔" />
          <button type="button" class="glass-btn-secondary" style="font-size: 12px" :disabled="busyAction === 'brand_search'" @click="handleBrandSearch">
            查品牌编码
          </button>
        </div>
      </div>

      <!-- Async spatio-temporal & crowd analytics -->
      <div class="glass-panel" style="padding: 14px; display: flex; flex-direction: column; gap: 8px">
        <strong style="font-size: 13.5px">异步时空大数据与客群画像（持久化任务）</strong>
        <div style="display: flex; gap: 6px; flex-wrap: wrap; align-items: center; font-size: 12px">
          <select v-model.number="transportMode" class="glass-select" style="width: 110px">
            <option :value="2">步行导航</option>
            <option :value="3">普通自行车</option>
            <option :value="4">电动车</option>
            <option :value="6">公共交通</option>
            <option :value="5">驾车距离</option>
          </select>
          <input v-model.number="travelMinutes" type="number" min="1" max="60" class="glass-input" style="width: 72px" />
          <span>分钟</span>
          <input v-model="startDate" class="glass-input" style="width: 98px" placeholder="yyyyMMdd" />
          <span>~</span>
          <input v-model="endDate" class="glass-input" style="width: 98px" placeholder="yyyyMMdd" />
        </div>
        <div style="display: flex; gap: 6px; flex-wrap: wrap">
          <button type="button" class="glass-btn-primary" style="font-size: 12px; padding: 6px 12px" :disabled="busyAction === 'isochrone'" @click="handleIsochrone">
            生成真实等时圈
          </button>
          <button type="button" class="glass-btn-secondary" style="font-size: 12px" :disabled="busyAction === 'single_profile'" @click="handleSingleProfile">
            单地点客群画像
          </button>
          <button type="button" class="glass-btn-secondary" style="font-size: 12px" :disabled="busyAction === 'grid_traffic'" @click="handleGridTraffic">
            网格客流常驻
          </button>
          <button type="button" class="glass-btn-secondary" style="font-size: 12px" :disabled="busyAction === 'road_traffic'" @click="handleRoadTraffic">
            道路车流统计
          </button>
        </div>
      </div>
    </div>

    <!-- Sync preview result -->
    <div v-if="syncResult" class="glass-panel" style="padding: 14px; background: rgba(248,250,252,0.88)">
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px">
        <strong style="font-size: 13px">{{ syncResult.title }}</strong>
        <button type="button" class="glass-pill" style="font-size: 11px" @click="syncResult = null">收起</button>
      </div>
      <pre style="margin: 0; font-size: 11.5px; line-height: 1.5; max-height: 220px; overflow: auto; white-space: pre-wrap; color: #334155">{{ previewJson(syncResult.payload) }}</pre>
    </div>

    <!-- Persisted async tasks -->
    <div class="glass-panel" style="padding: 14px">
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px">
        <strong style="font-size: 13.5px">已提交的异步分析任务（免重复扣费）</strong>
        <button type="button" class="glass-pill" style="font-size: 11px" @click="loadTasks">刷新列表</button>
      </div>
      <div v-if="!tasks.length" class="cm-note-meta">暂未发起异步大数据任务。点击上方按钮提交后，进度与结果会自动持久化保存在本地数据库中。</div>
      <div v-else style="display: flex; flex-direction: column; gap: 6px">
        <div
          v-for="t in tasks"
          :key="t.taskId"
          style="padding: 9px 12px; border-radius: 10px; background: rgba(255,255,255,0.72); border: 1px solid rgba(148,163,184,0.22); display: flex; flex-direction: column; gap: 4px"
        >
          <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap">
            <div>
              <strong style="font-size: 12.5px">{{ t.label }}</strong>
              <span class="glass-tag" :class="t.statusCode === 2 ? 'green' : t.statusCode === 3 ? 'rose' : 'blue'" style="margin-left: 6px; font-size: 10.5px">
                {{ t.statusName }}
              </span>
            </div>
            <button type="button" class="glass-pill" style="font-size: 11px" :disabled="busyAction === `poll-${t.taskId}`" @click="handleRefreshTask(t)">
              {{ busyAction === `poll-${t.taskId}` ? '查询中…' : '刷新进度 / 取结果' }}
            </button>
          </div>
          <div class="cm-note-meta">任务号 {{ t.taskId }} · 能力 {{ t.toolName }}</div>
          <pre v-if="t.result" style="margin: 4px 0 0; font-size: 11px; max-height: 150px; overflow: auto; background: rgba(241,245,249,0.85); padding: 8px; border-radius: 8px; white-space: pre-wrap">{{ previewJson(t.result) }}</pre>
        </div>
      </div>
    </div>

    <!-- All 24 capabilities catalog -->
    <div class="glass-panel" style="padding: 14px; display: flex; flex-direction: column; gap: 10px">
      <strong style="font-size: 13.5px">全部 24 项空间开放能力覆盖清单</strong>
      <div v-for="grp in groupedTools" :key="grp.key" style="display: flex; flex-direction: column; gap: 6px">
        <div class="cm-note-meta" style="font-weight: 700; color: var(--ink-primary)">{{ grp.title }}</div>
        <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 6px">
          <div
            v-for="item in grp.items"
            :key="item.name"
            style="padding: 8px 10px; border-radius: 10px; background: rgba(255,255,255,0.7); border: 1px solid rgba(148,163,184,0.18); display: flex; flex-direction: column; gap: 2px"
          >
            <div style="display: flex; justify-content: space-between; align-items: center; gap: 4px">
              <strong style="font-size: 12px">{{ item.label }}</strong>
              <span class="glass-tag" :class="item.billing === 'free' ? 'green' : 'amber'" style="font-size: 9.5px">
                {{ item.billing === 'free' ? '免积分' : '按需' }}
              </span>
            </div>
            <div style="font-size: 11px; color: var(--ink-muted); line-height: 1.4">{{ item.description }}</div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
