<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { v1Api } from '../../api/v1';
import CommunityComments from './CommunityComments.vue';

const openCommentId = ref<number | null>(null);

type IntelCat =
  | 'all'
  | 'city_art'
  | 'local_food'
  | 'ai_contest'
  | 'opc_community'
  | 'free_api'
  | 'dev_tool'
  | 'industry_biz'
  | 'design_media'
  | 'policy_grant';

const props = defineProps<{
  initialViewMode?: 'radar' | 'vault';
}>();

const emit = defineEmits<{
  (e: 'openOnMap', payload: { city: string; placeName: string; lng: number; lat: number }): void;
  (e: 'consumeViewMode'): void;
}>();

interface IntelItem {
  id: number;
  category: Exclude<IntelCat, 'all'>;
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
  savedAt?: string;
}

const viewMode = ref<'radar' | 'vault'>(props.initialViewMode || 'radar');
const activeCat = ref<IntelCat>('all');
const activeCity = ref<string>('全部');
const includeOnline = ref(true);
const query = ref('');
const items = ref<IntelItem[]>([]);
const vaultItems = ref<IntelItem[]>([]);
const vaultIds = ref<Set<number>>(new Set());
const statusMsg = ref('');
const showSubmit = ref(false);

const newTitle = ref('');
const newUrl = ref('');
const newCat = ref<Exclude<IntelCat, 'all'>>('free_api');
const newSummary = ref('');

const CITIES = ['全部', '杭州', '上海', '北京', '成都', '广州', '深圳'];

const TABS: Array<{ id: IntelCat; label: string }> = [
  { id: 'all', label: '全部' },
  { id: 'city_art', label: '艺术展览' },
  { id: 'local_food', label: '好店地标' },
  { id: 'industry_biz', label: '行业商机' },
  { id: 'design_media', label: '设计文创' },
  { id: 'policy_grant', label: '补贴政策' },
  { id: 'ai_contest', label: '活动挑战' },
  { id: 'opc_community', label: '创客社区' },
  { id: 'free_api', label: '效率工具' },
  { id: 'dev_tool', label: '开源项目' },
];

const CAT_LABELS: Record<string, string> = {
  city_art: '艺术展览',
  local_food: '好店地标',
  ai_contest: '活动挑战',
  opc_community: '创客社区',
  free_api: '效率工具',
  dev_tool: '开源项目',
  industry_biz: '行业商机',
  design_media: '设计文创',
  policy_grant: '补贴政策',
};

const syncLabel = ref('每日更新');

watch(
  () => props.initialViewMode,
  (mode) => {
    if (mode) {
      viewMode.value = mode;
      emit('consumeViewMode');
    }
  },
  { immediate: true },
);

const displayedItems = computed(() => {
  const source = viewMode.value === 'vault' ? vaultItems.value : items.value;
  return source.filter((item) => {
    if (viewMode.value === 'vault' && activeCat.value !== 'all' && item.category !== activeCat.value) return false;
    if (activeCity.value !== '全部') {
      const isOnline = !item.city;
      if (item.city !== activeCity.value && !(includeOnline.value && isOnline)) return false;
    }
    if (viewMode.value === 'vault' && query.value.trim()) {
      const q = query.value.trim().toLowerCase();
      const hay = `${item.title} ${item.summary} ${item.sourceName} ${item.city || ''} ${item.tags.join(' ')}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
});

async function loadVault() {
  try {
    const res = await v1Api.listIntelVault();
    vaultItems.value = (res.items || []) as unknown as IntelItem[];
    vaultIds.value = new Set(res.ids || []);
  } catch {
    vaultItems.value = [];
    vaultIds.value = new Set();
  }
}

async function toggleVault(item: IntelItem) {
  const saved = vaultIds.value.has(item.id);
  try {
    const res = saved
      ? await v1Api.removeIntelFromVault(item.id)
      : await v1Api.saveIntelToVault(item.id);
    vaultItems.value = (res.items || []) as unknown as IntelItem[];
    vaultIds.value = new Set(res.ids || []);
    statusMsg.value = saved ? `已从收容箱移除「${item.title}」` : `已收藏至收容箱「${item.title}」`;
  } catch (err) {
    statusMsg.value = err instanceof Error && err.message ? err.message : '请先登录后收藏到收容箱';
  }
}

async function load() {
  try {
    const res = (await v1Api.listIntel(activeCat.value, query.value)) as unknown as {
      items: IntelItem[];
      syncStatus?: { lastSyncAt?: string | null; retentionDays?: number };
    };
    items.value = res.items;
    if (res.syncStatus?.lastSyncAt) {
      const d = new Date(res.syncStatus.lastSyncAt);
      const hh = String(d.getHours()).padStart(2, '0');
      const mm = String(d.getMinutes()).padStart(2, '0');
      syncLabel.value = `每日更新 · 今日 ${hh}:${mm}`;
    }
  } catch {
    // ignore
  }
}

async function submitIntel() {
  if (!newTitle.value.trim() || !newUrl.value.trim()) return;
  try {
    await v1Api.createIntel({
      category: newCat.value,
      title: newTitle.value.trim(),
      url: newUrl.value.trim(),
      summary: newSummary.value.trim() || '社区用户分享的实用渠道',
    });
    newTitle.value = '';
    newUrl.value = '';
    newSummary.value = '';
    showSubmit.value = false;
    statusMsg.value = '感谢分享！已收录到动态列表';
    await load();
  } catch (err) {
    statusMsg.value = err instanceof Error && err.message ? err.message : '请先登录并填写有效的 http(s) 链接';
  }
}

onMounted(() => {
  void load();
  void loadVault();
});
watch([activeCat, query], () => {
  if (viewMode.value === 'radar') void load();
});
</script>

<template>
  <div class="glass-container">
    <section
      class="glass-panel-strong"
      style="padding: 26px; margin-bottom: 20px; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 16px"
    >
      <div style="max-width: 720px">
        <span class="glass-tag blue">每日精选 · 新机会</span>
        <h2 style="margin: 10px 0 6px; font-size: 24px; font-weight: 800">
          新鲜动态与新机会
        </h2>
        <p style="margin: 0; font-size: 13.5px; color: var(--ink-secondary); line-height: 1.65">
          每天为你筛出值得关注的展览、好店、实用工具与行业新动向，遇到感兴趣的随时收进收藏夹。
        </p>
      </div>
      <div style="display: flex; gap: 10px; flex-wrap: wrap; align-items: center">
        <button
          type="button"
          :class="viewMode === 'radar' ? 'glass-btn-primary' : 'glass-btn-secondary'"
          @click="viewMode = 'radar'"
        >
          全部动态
        </button>
        <button
          type="button"
          :class="viewMode === 'vault' ? 'glass-btn-primary' : 'glass-btn-secondary'"
          style="display: inline-flex; align-items: center; gap: 6px"
          @click="viewMode = 'vault'"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z" />
          </svg>
          我的收容箱 ({{ vaultIds.size }})
        </button>
        <span class="glass-pill" style="cursor: default; font-size: 12px; color: #047857; background: rgba(236, 253, 245, 0.85)">
          {{ syncLabel }}
        </span>
        <button type="button" class="glass-btn-secondary" @click="showSubmit = !showSubmit">
          + 推荐好去处
        </button>
      </div>
    </section>

    <div v-if="statusMsg" class="glass-panel" style="padding: 10px 16px; margin-bottom: 16px; color: var(--accent-sapphire); font-weight: 600">
      {{ statusMsg }}
    </div>

    <form v-if="showSubmit" class="glass-panel" style="padding: 18px; margin-bottom: 18px; display: grid; gap: 10px" @submit.prevent="submitIntel">
      <div class="cm-intel-filter-grid">
        <select v-model="newCat" class="glass-select">
          <option value="city_art">艺术展览</option>
          <option value="local_food">好店地标</option>
          <option value="free_api">效率工具</option>
          <option value="ai_contest">活动挑战</option>
          <option value="opc_community">创客社区</option>
          <option value="dev_tool">开源项目</option>
        </select>
        <input v-model="newTitle" class="glass-input" required placeholder="名称" />
        <input v-model="newUrl" class="glass-input" required placeholder="直达链接 https://..." />
      </div>
      <div style="display: flex; gap: 10px">
        <input v-model="newSummary" class="glass-input" placeholder="一句话说说它为什么值得关注..." />
        <button type="submit" class="glass-btn-primary">提交收录</button>
      </div>
    </form>

    <!-- City Filter (Map-centric) -->
    <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-bottom: 12px">
      <span style="font-size: 12px; font-weight: 700; color: var(--ink-muted)">城市：</span>
      <button
        v-for="c in CITIES"
        :key="c"
        type="button"
        class="glass-pill"
        :style="activeCity === c ? { background: 'var(--accent-sapphire)', color: '#fff', borderColor: 'transparent' } : {}"
        style="padding: 4px 12px; font-size: 12px"
        @click="activeCity = c"
      >
        {{ c }}
      </button>
      <button
        v-if="activeCity !== '全部'"
        type="button"
        class="glass-pill"
        :style="includeOnline ? { background: 'rgba(16,185,129,0.14)', color: '#047857', borderColor: 'rgba(16,185,129,0.35)' } : {}"
        style="padding: 4px 12px; font-size: 12px; margin-left: 4px"
        @click="includeOnline = !includeOnline"
      >
        {{ includeOnline ? '含线上' : '仅本地' }}
      </button>
    </div>

    <!-- Category Tabs & Search -->
    <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px; margin-bottom: 18px">
      <div style="display: flex; gap: 8px; flex-wrap: wrap">
        <button
          v-for="tab in TABS"
          :key="tab.id"
          type="button"
          :class="activeCat === tab.id ? 'glass-btn-primary' : 'glass-btn-secondary'"
          style="padding: 6px 13px; font-size: 12.5px"
          @click="activeCat = tab.id"
        >
          {{ tab.label }}
        </button>
      </div>
      <input
        v-model="query"
        class="glass-input"
        style="width: 240px"
        placeholder="搜索展览、好店、沙龙或新工具..."
      />
    </div>

    <!-- Empty Vault State -->
    <div v-if="displayedItems.length === 0" class="glass-panel" style="padding: 36px 20px; text-align: center; color: var(--ink-secondary)">
      <div style="font-size: 15px; font-weight: 700; margin-bottom: 6px">
        {{ viewMode === 'vault' ? '收容箱还是空的' : '当前筛选下暂无动态' }}
      </div>
      <div style="font-size: 13px; color: var(--ink-muted)">
        {{ viewMode === 'vault' ? '点击「收藏」，就能把对你有用的地点、展览、活动和工具保存到这里。' : '试试切换其他城市或清空关键词。' }}
      </div>
    </div>

    <!-- Intel Cards -->
    <div v-else class="glass-grid-3">
      <div
        v-for="item in displayedItems"
        :key="item.id"
        class="glass-panel"
        style="padding: 18px; display: flex; flex-direction: column; gap: 10px"
      >
        <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px">
          <span class="glass-tag blue">{{ CAT_LABELS[item.category] || item.category }}</span>
          <div style="display: flex; gap: 6px; align-items: center">
            <span v-if="item.isLive" class="glass-tag green">今日更新</span>
            <span v-else class="glass-tag amber">{{ item.highlight || item.sourceName }}</span>
            <button
              type="button"
              class="glass-pill"
              :style="vaultIds.has(item.id) ? { background: 'rgba(37,99,235,0.14)', color: '#1d4ed8', borderColor: 'rgba(37,99,235,0.35)' } : {}"
              style="padding: 3px 9px; font-size: 11.5px; display: inline-flex; align-items: center; gap: 4px"
              @click="toggleVault(item)"
            >
              <svg width="12" height="12" viewBox="0 0 24 24" :fill="vaultIds.has(item.id) ? 'currentColor' : 'none'" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z" />
              </svg>
              {{ vaultIds.has(item.id) ? '已收容' : '收藏' }}
            </button>
          </div>
        </div>
        <strong style="font-size: 15px; line-height: 1.4">{{ item.title }}</strong>
        <p style="margin: 0; font-size: 13px; color: var(--ink-secondary); line-height: 1.6">
          {{ item.summary }}
        </p>
        <div style="display: flex; gap: 6px; flex-wrap: wrap">
          <span v-for="tag in item.tags" :key="tag" class="glass-tag">{{ tag }}</span>
        </div>
        <div style="display: flex; justify-content: space-between; align-items: center; margin-top: auto; padding-top: 6px; gap: 6px; flex-wrap: wrap">
          <span style="font-size: 11.5px; color: var(--ink-muted)">来源：{{ item.sourceName }}</span>
          <div style="display: flex; gap: 6px; flex-wrap: wrap">
            <button
              type="button"
              class="glass-btn-secondary"
              style="padding: 5px 10px; font-size: 12px"
              @click="openCommentId = openCommentId === item.id ? null : item.id"
            >
              {{ openCommentId === item.id ? '收起讨论' : '评论交流' }}
            </button>
            <button
              v-if="item.city && item.lng && item.lat"
              type="button"
              class="glass-btn-secondary"
              style="padding: 5px 10px; font-size: 12px"
              @click="emit('openOnMap', { city: item.city!, placeName: item.placeName || item.title, lng: item.lng!, lat: item.lat! })"
            >
              地图定位
            </button>
            <a
              :href="item.url"
              target="_blank"
              rel="noopener noreferrer"
              class="glass-btn-primary"
              style="padding: 6px 12px; font-size: 12px; text-decoration: none"
            >
              直达官网 →
            </a>
          </div>
        </div>
        <CommunityComments
          v-if="openCommentId === item.id"
          target-type="intel"
          :target-id="String(item.id)"
          title="开发者交流区"
          placeholder="分享使用体验、组队参赛或避坑提示..."
          :quick-chips="['已实测可用', '找队友组队', '额度够用', '求攻略']"
        />
      </div>
    </div>
  </div>
</template>
