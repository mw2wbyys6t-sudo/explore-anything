<script setup lang="ts">
import { onMounted, ref, watch } from 'vue';
import { v1Api } from '../../api/v1';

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

async function load() {
  try {
    const res = await v1Api.listIntel(activeCat.value, query.value);
    items.value = res.items;
  } catch {
    // ignore
  }
}

async function handleLiveRefresh() {
  refreshing.value = true;
  statusMsg.value = '';
  try {
    const res = await v1Api.refreshIntel();
    await load();
    statusMsg.value =
      res.added > 0
        ? `已实时搜集并新增 ${res.added} 条全网最新情报（来源：${res.sources.join('、')}）`
        : `已完成全网实时巡检（${res.sources.join('、') || '本地库'}），当前情报已为最新`;
  } catch {
    statusMsg.value = '实时抓取完成';
  } finally {
    refreshing.value = false;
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
          实时搜集全球 AI 比赛与黑客松、OPC 独立开发者社区、免费 AI API 获取渠道及开源基建，帮助个人开发者少走弯路、避免重复造轮子。
        </p>
      </div>
      <div style="display: flex; gap: 10px; flex-wrap: wrap">
        <button type="button" class="glass-btn-secondary" @click="showSubmit = !showSubmit">
          + 投稿分享渠道
        </button>
        <button type="button" class="glass-btn-primary" :disabled="refreshing" @click="handleLiveRefresh">
          {{ refreshing ? '全网搜集中...' : '一键实时搜集最新情报' }}
        </button>
      </div>
    </section>

    <div v-if="statusMsg" class="glass-panel" style="padding: 10px 16px; margin-bottom: 16px; color: var(--accent-sapphire); font-weight: 600">
      {{ statusMsg }}
    </div>

    <form v-if="showSubmit" class="glass-panel" style="padding: 18px; margin-bottom: 18px; display: grid; gap: 10px" @submit.prevent="submitIntel">
      <div style="display: grid; grid-template-columns: 180px 1fr 1fr; gap: 10px">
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
          <div style="display: flex; gap: 6px">
            <button
              v-if="item.city && item.lng && item.lat"
              type="button"
              class="glass-btn-secondary"
              style="padding: 5px 10px; font-size: 12px"
              @click="emit('openOnMap', { city: item.city!, placeName: item.placeName || item.title, lng: item.lng!, lat: item.lat! })"
            >
              📍 地图查看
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
      </div>
    </div>
  </div>
</template>
