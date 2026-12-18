<script setup lang="ts">
import { onMounted, ref, watch } from 'vue';
import { v1Api } from '../../api/v1';
import CommunityComments from './CommunityComments.vue';

const openCommentId = ref<number | null>(null);

type IntelCat =
  | 'all'
  | 'ai_contest'
  | 'opc_community'
  | 'free_api'
  | 'dev_tool'
  | 'industry_biz'
  | 'design_media'
  | 'policy_grant';

const emit = defineEmits<{
  (e: 'openOnMap', payload: { city: string; placeName: string; lng: number; lat: number }): void;
}>();

interface IntelItem {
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
}

const activeCat = ref<IntelCat>('all');
const query = ref('');
const items = ref<IntelItem[]>([]);
const refreshing = ref(false);
const statusMsg = ref('');
const showSubmit = ref(false);

const newTitle = ref('');
const newUrl = ref('');
const newCat = ref<Exclude<IntelCat, 'all'>>('free_api');
const newSummary = ref('');

const TABS: Array<{ id: IntelCat; label: string }> = [
  { id: 'all', label: '全部情报' },
  { id: 'industry_biz', label: '全行业展会与商机' },
  { id: 'design_media', label: '设计 / 文创 / 新媒体' },
  { id: 'policy_grant', label: '创业补贴与政策' },
  { id: 'ai_contest', label: 'AI 比赛与黑客松' },
  { id: 'opc_community', label: 'OPC 独立开发者社区' },
  { id: 'free_api', label: '免费 AI API 渠道' },
  { id: 'dev_tool', label: 'OPC 开源基建' },
];

const CAT_LABELS: Record<string, string> = {
  ai_contest: 'AI 赛事',
  opc_community: 'OPC 社区',
  free_api: '免费 API',
  dev_tool: '开源基建',
  industry_biz: '行业商机',
  design_media: '设计文创',
  policy_grant: '政策补贴',
};

const syncLabel = ref('每日自动抓取 · 保留近 7 天');

async function load() {
  try {
    const res = (await v1Api.listIntel(activeCat.value, query.value)) as unknown as {
      items: IntelItemRecord[];
      syncStatus?: { lastSyncAt?: string | null; retentionDays?: number };
    };
    items.value = res.items;
    if (res.syncStatus?.lastSyncAt) {
      const d = new Date(res.syncStatus.lastSyncAt);
      const hh = String(d.getHours()).padStart(2, '0');
      const mm = String(d.getMinutes()).padStart(2, '0');
      syncLabel.value = `每日自动更新 · 保留近 ${res.syncStatus.retentionDays ?? 7} 天（今日 ${hh}:${mm} 已同步）`;
    }
  } catch {
    // ignore
  }
}

async function submitIntel() {
  if (!newTitle.value.trim() || !newUrl.value.trim()) return;
  await v1Api.createIntel({
    category: newCat.value,
    title: newTitle.value.trim(),
    url: newUrl.value.trim(),
    summary: newSummary.value.trim() || '社区开发者分享的实用渠道',
  });
  newTitle.value = '';
  newUrl.value = '';
  newSummary.value = '';
  showSubmit.value = false;
  statusMsg.value = '感谢分享！已收录至破界情报库';
  await load();
}

onMounted(load);
watch([activeCat, query], load);
</script>

<template>
  <div class="glass-container">
    <section
      class="glass-panel-strong"
      style="padding: 26px; margin-bottom: 20px; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 16px"
    >
      <div style="max-width: 720px">
        <span class="glass-tag blue">打破信息差 · 助力 OPC 一人公司</span>
        <h2 style="margin: 10px 0 6px; font-size: 24px; font-weight: 800">
          破界 · AI 情报与开发者资源枢纽
        </h2>
        <p style="margin: 0; font-size: 13.5px; color: var(--ink-secondary); line-height: 1.65">
          后台每日自动巡检全网 AI 比赛、OPC 独立开发者社区、免费 API 渠道与各行业展会商机，已拉取内容自动保留 7 天并持续累积更新，无需手动刷新。
        </p>
      </div>
      <div style="display: flex; gap: 10px; flex-wrap: wrap; align-items: center">
        <span class="glass-pill" style="cursor: default; font-size: 12px; color: #047857; background: rgba(236, 253, 245, 0.85)">
          {{ syncLabel }}
        </span>
        <button type="button" class="glass-btn-secondary" @click="showSubmit = !showSubmit">
          + 投稿分享渠道
        </button>
      </div>
    </section>

    <div v-if="statusMsg" class="glass-panel" style="padding: 10px 16px; margin-bottom: 16px; color: var(--accent-sapphire); font-weight: 600">
      {{ statusMsg }}
    </div>

    <form v-if="showSubmit" class="glass-panel" style="padding: 18px; margin-bottom: 18px; display: grid; gap: 10px" @submit.prevent="submitIntel">
      <div class="cm-intel-filter-grid">
        <select v-model="newCat" class="glass-select">
          <option value="free_api">免费 AI API 渠道</option>
          <option value="ai_contest">AI 比赛与黑客松</option>
          <option value="opc_community">OPC 独立开发者社区</option>
          <option value="dev_tool">OPC 开源基建</option>
        </select>
        <input v-model="newTitle" class="glass-input" required placeholder="资源/比赛名称" />
        <input v-model="newUrl" class="glass-input" required placeholder="直达链接 https://..." />
      </div>
      <div style="display: flex; gap: 10px">
        <input v-model="newSummary" class="glass-input" placeholder="一句话介绍它的价值或免费额度..." />
        <button type="submit" class="glass-btn-primary">提交收录</button>
      </div>
    </form>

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
        placeholder="搜索比赛、免费API、社区..."
      />
    </div>

    <!-- Intel Cards -->
    <div class="glass-grid-3">
      <div
        v-for="item in items"
        :key="item.id"
        class="glass-panel"
        style="padding: 18px; display: flex; flex-direction: column; gap: 10px"
      >
        <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px">
          <span class="glass-tag blue">{{ CAT_LABELS[item.category] || item.category }}</span>
          <span v-if="item.isLive" class="glass-tag green">LIVE 实时抓取</span>
          <span v-else class="glass-tag amber">{{ item.highlight || item.sourceName }}</span>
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
              地图查看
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
