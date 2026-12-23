<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import {
  v1Api,
  type MetaSearchResponse,
  type ReasoningExploreResult,
  type ReasoningHistoryEntry,
  type ReasoningNode,
  type WebSearchSourceMeta,
} from '../../api/v1';
import DynamicConstellationGraph from './DynamicConstellationGraph.vue';
import ExplorationAnalyticsPanel from './ExplorationAnalyticsPanel.vue';

const props = defineProps<{
  city: string;
  signedIn: boolean;
  initialQuery?: string;
}>();

const emit = defineEmits<{
  (e: 'openOnMap', loc: { name: string; lng: number; lat: number }): void;
  (e: 'cityChange', city: string): void;
  (e: 'consumeQuery'): void;
}>();

const CITIES = ['杭州', '上海', '成都', '北京', '广州', '深圳'];
const RADII = [
  { value: 1500, label: '1.5 km' },
  { value: 3000, label: '3 km' },
  { value: 5000, label: '5 km' },
  { value: 8000, label: '8 km' },
];

const STARTERS = [
  '杭州适合一人公司(OPC)切入的冷门第三空间与免费AI资源',
  '上海西岸有哪些我没接触过的艺术与科技跨界领域值得探索？',
  '成都玉林周边除了网红咖啡，还有哪些高潜手作或社群机会？',
  '普通工程师如何利用开源工具和城市微场景实现个人价值跃迁？',
];

const query = ref('');
const activeCity = ref(props.city || '杭州');
const radius = ref(3000);
const mode = ref<'flash' | 'deep'>('flash');
const loading = ref(false);
const webLoading = ref(false);
const stageIdx = ref(0);
const elapsedSec = ref(0);
const errorMsg = ref('');
const statusMsg = ref('');
const activeTab = ref<'overview' | 'graph' | 'charts' | 'domains' | 'sources'>('overview');
const showRawThought = ref(false);
const selectedNodeId = ref<string | null>(null);
const showHistory = ref(false);
const showEngines = ref(false);

const brainStatus = ref<{
  enabled: boolean;
  engineLabel: string;
  flashLabel: string;
  deepLabel: string;
  contextWindow: string;
  liveSearchCount: number;
  totalSearchCount: number;
} | null>(null);

const searchSources = ref<WebSearchSourceMeta[]>([]);
const enabledSourceIds = ref<string[]>([]);
const webOnlyResult = ref<MetaSearchResponse | null>(null);
const result = ref<ReasoningExploreResult | null>(null);
const history = ref<ReasoningHistoryEntry[]>([]);

const STAGES = [
  '实景空间与街区生态聚合',
  '全网多引擎实时新知检索',
  '探索引擎深度推演与脉络联结',
  '生成动态星网与多维分析面板',
];

let stageTimer: ReturnType<typeof setInterval> | undefined;
let elapsedTimer: ReturnType<typeof setInterval> | undefined;

function startStageProgress() {
  stageIdx.value = 0;
  elapsedSec.value = 0;
  stopStageProgress();
  stageTimer = setInterval(() => {
    if (stageIdx.value < 2) stageIdx.value += 1;
  }, 3000);
  elapsedTimer = setInterval(() => {
    elapsedSec.value += 1;
  }, 1000);
}

function stopStageProgress() {
  if (stageTimer) clearInterval(stageTimer);
  if (elapsedTimer) clearInterval(elapsedTimer);
  stageTimer = undefined;
  elapsedTimer = undefined;
}

onBeforeUnmount(() => stopStageProgress());

async function loadMeta() {
  try {
    const [st, src] = await Promise.all([
      v1Api.getReasoningStatus().catch(() => null),
      v1Api.listSearchSources().catch(() => null),
    ]);
    if (st) brainStatus.value = st;
    if (src?.sources) {
      searchSources.value = src.sources;
      if (!enabledSourceIds.value.length) {
        enabledSourceIds.value = src.sources.filter((s) => s.configured).map((s) => s.id);
      }
    }
  } catch {
    // non-fatal
  }
  if (props.signedIn) {
    try {
      const h = await v1Api.listReasoningHistory(20);
      history.value = h.history;
    } catch {
      // ignore
    }
  }
}

watch(
  () => props.city,
  (c) => {
    if (c) activeCity.value = c;
  },
);

watch(
  () => props.signedIn,
  (ok) => {
    if (ok) loadMeta();
  },
);

onMounted(() => {
  loadMeta();
  if (props.initialQuery?.trim()) {
    query.value = props.initialQuery.trim();
    emit('consumeQuery');
    runExplore();
  }
});

function toggleSource(id: string) {
  const src = searchSources.value.find((s) => s.id === id);
  if (!src || !src.configured) return;
  if (enabledSourceIds.value.includes(id)) {
    if (enabledSourceIds.value.length <= 1) return;
    enabledSourceIds.value = enabledSourceIds.value.filter((x) => x !== id);
  } else {
    enabledSourceIds.value = [...enabledSourceIds.value, id];
  }
}

function flashToast(msg: string) {
  statusMsg.value = msg;
  window.setTimeout(() => {
    if (statusMsg.value === msg) statusMsg.value = '';
  }, 2600);
}

async function runLiveMetaSearch(custom?: string) {
  const q = (custom ?? query.value).trim();
  if (!q) {
    errorMsg.value = '请先输入你想检索的关键词或问题';
    return;
  }
  if (custom) query.value = custom;
  errorMsg.value = '';
  webLoading.value = true;
  try {
    const { search } = await v1Api.runWebSearch({
      query: q,
      city: activeCity.value,
      sources: enabledSourceIds.value.length ? enabledSourceIds.value : undefined,
      limit: 18,
    });
    webOnlyResult.value = search;
    flashToast(`已联网聚合 ${search.items.length} 条去重新知（${(search.latencyMs / 1000).toFixed(1)}s）`);
  } catch (err) {
    errorMsg.value = err instanceof Error ? err.message : '联网检索暂时不可用';
  } finally {
    webLoading.value = false;
  }
}

async function runExplore(custom?: string) {
  const q = (custom ?? query.value).trim();
  if (!q) {
    errorMsg.value = '请输入你想探索的领域、机会或问题';
    return;
  }
  if (custom) query.value = custom;
  errorMsg.value = '';
  webOnlyResult.value = null;
  loading.value = true;
  showHistory.value = false;
  startStageProgress();
  try {
    const res = await v1Api.runReasoningExplore({
      query: q,
      city: activeCity.value,
      radius: radius.value,
      mode: mode.value,
      searchSources: enabledSourceIds.value.length ? enabledSourceIds.value : undefined,
    });
    result.value = res.result;
    activeTab.value = 'overview';
    selectedNodeId.value = res.result.knowledgeGraph.nodes[0]?.id ?? null;
    showRawThought.value = false;
    if (props.signedIn) {
      const h = await v1Api.listReasoningHistory(20);
      history.value = h.history;
    }
    emit('cityChange', res.result.city);
  } catch (err) {
    errorMsg.value = err instanceof Error ? err.message : '推演过程遇到异常，请稍后重试';
  } finally {
    stopStageProgress();
    loading.value = false;
  }
}

async function openHistoryEntry(entry: ReasoningHistoryEntry) {
  loading.value = true;
  errorMsg.value = '';
  try {
    const { result: saved } = await v1Api.getReasoningHistoryItem(entry.id);
    result.value = saved;
    query.value = saved.query;
    activeCity.value = saved.city;
    radius.value = saved.radius;
    selectedNodeId.value = saved.knowledgeGraph.nodes[0]?.id ?? null;
    activeTab.value = 'overview';
    showHistory.value = false;
    webOnlyResult.value = null;
  } catch (err) {
    errorMsg.value = err instanceof Error ? err.message : '无法读取该历史记录';
  } finally {
    loading.value = false;
  }
}

async function removeHistoryEntry(id: number) {
  try {
    await v1Api.deleteReasoningHistoryItem(id);
    history.value = history.value.filter((h) => h.id !== id);
  } catch {
    flashToast('删除失败，请稍后重试');
  }
}

function handleNodeMapJump(node: ReasoningNode) {
  if (node.lng && node.lat) {
    emit('openOnMap', { name: node.label, lng: node.lng, lat: node.lat });
  }
}

function handleNodeFollowUp(label: string) {
  runExplore(`围绕「${label}」进一步拆解在${activeCity.value}的机会、跨界资源与落地步骤`);
}

function buildMarkdownReport(r: ReasoningExploreResult): string {
  const lines: string[] = [
    `# 灵枢 · 探索与推演报告`,
    ``,
    `> **核心结论**：${r.headline}`,
    ``,
    `- 问题：${r.query}`,
    `- 城市与范围：${r.city} · ${(r.radius / 1000).toFixed(1)} km`,
    `- 内核状态：${r.modelUsed}（耗时 ${(r.latencyMs / 1000).toFixed(1)}s）`,
    `- 生成时间：${new Date(r.generatedAt).toLocaleString()}`,
    ``,
    `## 一、核心摘要`,
    r.executiveSummary,
    ``,
    `## 二、量化指标`,
    `- 综合机会分：${r.charts.kpis.opportunityScore}/100（${r.charts.kpis.opportunityGrade}）`,
    `- 客群活力指数：${r.charts.kpis.catchmentVitalityIndex}/100`,
    `- 竞争饱和度：${r.charts.kpis.saturationIndex}%（样本 ${r.charts.kpis.competitorCount} 家）`,
    `- 信息差窗口指数：${r.charts.analytics?.informationGapIndex ?? '--'}`,
    `- 建议切入价位：${r.charts.kpis.recommendedPriceBand}`,
    ``,
    `## 三、推演轨迹`,
    ...r.reasoningSteps.map((s) => `${s.step}. **${s.title}**（${s.evidenceSource}）：${s.thought}`),
    ``,
    `## 四、关键洞察`,
    ...r.insights.map((i) => `- [${i.category} · 置信度 ${i.confidence}%] **${i.title}**：${i.detail}（依据：${i.evidence}）`),
    ``,
    `## 五、未涉足的新领域`,
    ...r.unexploredDomains.map(
      (d) => `- **${d.name}**（难度：${d.difficulty}）\n  - 信息差：${d.whyNew}\n  - 切入路径：${d.entryPath}\n  - 价值潜力：${d.valuePotential}`,
    ),
    ``,
    `## 六、行动计划`,
    ...r.actionPlan.map((a) => `- [${a.horizon}] ${a.action} → 预期：${a.expectedOutcome}（验收：${a.metric}）`),
  ];
  if (r.sources.webResults?.length) {
    lines.push(
      ``,
      `## 七、实时联网证据`,
      ...r.sources.webResults.map((w) => `- [${w.sourceLabel}] [${w.title}](${w.url})`),
    );
  }
  return lines.join('\n');
}

async function copyReport() {
  if (!result.value) return;
  try {
    await navigator.clipboard.writeText(buildMarkdownReport(result.value));
    flashToast('已复制 Markdown 探索报告');
  } catch {
    flashToast('复制失败，请使用下载按钮');
  }
}

function downloadReport() {
  if (!result.value) return;
  const blob = new Blob([buildMarkdownReport(result.value)], { type: 'text/markdown;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `灵枢探索报告_${result.value.city}_${Date.now()}.md`;
  a.click();
  URL.revokeObjectURL(a.href);
}

const totalEvidenceCount = computed(() => {
  if (!result.value) return 0;
  return (
    result.value.sources.pois.length +
    result.value.sources.intel.length +
    (result.value.sources.webResults?.length ?? 0)
  );
});

const CATEGORY_LABEL: Record<string, string> = {
  news: '实时资讯',
  video: 'B站视频',
  article: '公众号/文章',
  encyclopedia: '百科',
  opensource: '开源项目',
  community: '极客社区',
  academic: '前沿学术',
  web: '网页',
  local_index: '自建索引',
};

const ENGINE_STATUS_LABEL: Record<string, { text: string; cls: string }> = {
  ok: { text: '实时命中', cls: 'green' },
  cached: { text: '缓存命中', cls: 'blue' },
  empty: { text: '无新增', cls: 'slate' },
  error: { text: '暂不可用', cls: 'amber' },
  skipped: { text: '未启用', cls: 'slate' },
};
</script>

<template>
  <main class="glass-container cm-reasoning-page">
    <!-- Hero / Search Bar -->
    <section class="glass-panel-strong cm-rs-hero">
      <div class="cm-rs-hero-top">
        <div>
          <div style="display: flex; gap: 6px; flex-wrap: wrap; align-items: center; margin-bottom: 8px">
            <span class="glass-tag blue">灵枢 · 全网探索引擎</span>
            <span v-if="brainStatus" class="glass-tag" :class="brainStatus.enabled ? 'green' : 'amber'">
              {{ brainStatus.engineLabel }}已就绪 · {{ brainStatus.liveSearchCount }} 路实时信源
            </span>
          </div>
          <h2 style="margin: 0; font-size: clamp(22px, 3vw, 28px); font-weight: 800; color: var(--ink-primary)">
            灵枢 · 联网探索与推理
          </h2>
          <p style="margin: 6px 0 0; font-size: 13.5px; color: var(--ink-secondary); max-width: 720px; line-height: 1.65">
            融合全网实时资讯、百科、开源与学术信源，以及城市实景生态数据，为你编织动态探索星网、量化分析蓝海象限与未涉足的新领域。
          </p>
        </div>

        <div style="display: flex; gap: 8px; flex-wrap: wrap; align-items: center">
          <button type="button" class="glass-btn-secondary" @click="showEngines = !showEngines">
            信源通道 ({{ enabledSourceIds.length }})
          </button>
          <button v-if="signedIn" type="button" class="glass-btn-secondary" @click="showHistory = !showHistory">
            历史探索 ({{ history.length }})
          </button>
        </div>
      </div>

      <!-- Search Input Form -->
      <form class="cm-rs-form" @submit.prevent="runExplore()">
        <div class="cm-rs-input-wrap">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#2563eb" stroke-width="2" stroke-linecap="round">
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
          <input
            v-model="query"
            type="text"
            class="cm-rs-input"
            placeholder="输入想探索的新领域、商业疑问或跨界方向，例如：杭州有哪些适合一人公司的冷门空间与免费开源工具？"
            maxlength="600"
          />
        </div>

        <div class="cm-rs-toolbar">
          <div style="display: flex; gap: 8px; flex-wrap: wrap; align-items: center">
            <select v-model="activeCity" class="glass-select" style="width: 96px; padding: 6px 10px" aria-label="城市">
              <option v-for="c in CITIES" :key="c" :value="c">{{ c }}</option>
            </select>
            <select v-model.number="radius" class="glass-select" style="width: 98px; padding: 6px 10px" aria-label="扫描半径">
              <option v-for="r in RADII" :key="r.value" :value="r.value">{{ r.label }}</option>
            </select>
            <div class="cm-rs-mode-toggle">
              <button type="button" :class="{ active: mode === 'flash' }" @click="mode = 'flash'">极速推演</button>
              <button type="button" :class="{ active: mode === 'deep' }" @click="mode = 'deep'">深度思辨</button>
            </div>
          </div>

          <div style="display: flex; gap: 8px; flex-wrap: wrap">
            <button
              type="button"
              class="glass-btn-secondary"
              :disabled="loading || webLoading"
              @click="runLiveMetaSearch()"
            >
              {{ webLoading ? '检索中…' : '即时联网搜索' }}
            </button>
            <button
              type="submit"
              class="glass-btn-primary"
              :disabled="loading"
            >
              {{ loading ? '推演中…' : '开始深度探索 →' }}
            </button>
          </div>
        </div>
      </form>

      <!-- Collapsible Search Source Selector -->
      <div v-if="showEngines" class="cm-engine-drawer">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; gap: 8px; flex-wrap: wrap">
          <strong style="font-size: 13px">多源联网引擎矩阵（可按需开关）</strong>
          <span class="cm-note-meta">含栖境自建倒排索引库，每次实时检索都会沉淀入库</span>
        </div>
        <div class="cm-engine-grid">
          <button
            v-for="src in searchSources"
            :key="src.id"
            type="button"
            class="cm-engine-chip"
            :class="{
              active: enabledSourceIds.includes(src.id),
              disabled: !src.configured,
            }"
            :title="src.description"
            @click="toggleSource(src.id)"
          >
            <span class="cm-engine-dot" :style="{ background: src.configured ? (enabledSourceIds.includes(src.id) ? '#059669' : '#94a3b8') : '#cbd5e1' }" />
            <span>{{ src.label }}</span>
            <span class="cm-note-meta" style="font-size: 10.5px">
              {{ !src.configured ? '待配置' : CATEGORY_LABEL[src.category] || src.category }}
            </span>
          </button>
        </div>
      </div>

      <!-- Starter Prompts -->
      <div class="cm-starter-row">
        <button
          v-for="st in STARTERS"
          :key="st"
          type="button"
          class="cm-starter-chip"
          @click="runExplore(st)"
        >
          {{ st }}
        </button>
      </div>
    </section>

    <!-- Collapsible History Drawer -->
    <section v-if="showHistory && signedIn" class="glass-panel" style="padding: 16px">
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px">
        <strong style="font-size: 14px">历史探索档案</strong>
        <button type="button" class="glass-btn-secondary" style="font-size: 11.5px; padding: 3px 10px" @click="showHistory = false">收起</button>
      </div>
      <div v-if="!history.length" class="cm-note-meta">暂无探索记录，输入任意问题开始你的第一次探索。</div>
      <div v-else class="cm-history-list">
        <div v-for="item in history" :key="item.id" class="cm-history-item" @click="openHistoryEntry(item)">
          <div style="flex: 1; min-width: 0">
            <strong style="font-size: 13px; display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">{{ item.headline }}</strong>
            <span class="cm-note-meta">{{ item.city }} · {{ item.query.slice(0, 38) }} · {{ (item.latencyMs / 1000).toFixed(1) }}s</span>
          </div>
          <button type="button" class="cm-del-btn" aria-label="删除" @click.stop="removeHistoryEntry(item.id)">删除</button>
        </div>
      </div>
    </section>

    <div v-if="errorMsg" class="glass-panel cm-error-box">{{ errorMsg }}</div>
    <div v-if="statusMsg" class="cm-toast-inline">{{ statusMsg }}</div>

    <!-- Instant Meta-Search Result Panel -->
    <section v-if="webOnlyResult && !loading" class="glass-panel-strong" style="padding: 20px; display: flex; flex-direction: column; gap: 14px">
      <div style="display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap">
        <div>
          <div style="display: flex; gap: 6px; flex-wrap: wrap; align-items: center; margin-bottom: 4px">
            <span class="glass-tag green">实时联网元搜</span>
            <span class="glass-tag blue">去重 {{ webOnlyResult.metrics.totalUnique }} / 原始 {{ webOnlyResult.metrics.totalRaw }}</span>
            <span class="glass-tag slate">耗时 {{ (webOnlyResult.latencyMs / 1000).toFixed(1) }}s {{ webOnlyResult.cacheHit ? '· 缓存加速' : '' }}</span>
            <span class="glass-tag purple">自建索引库 {{ webOnlyResult.metrics.indexSize }} 条</span>
          </div>
          <strong style="font-size: 16px">「{{ webOnlyResult.query }}」全网多源实时结果</strong>
        </div>
        <button type="button" class="glass-btn-primary" @click="runExplore(webOnlyResult.query)">
          交给灵枢深度推演与画星网 →
        </button>
      </div>

      <div class="cm-web-list">
        <a
          v-for="w in webOnlyResult.items"
          :key="w.id"
          :href="w.url"
          target="_blank"
          rel="noopener noreferrer"
          class="cm-web-card"
        >
          <div style="display: flex; justify-content: space-between; gap: 8px; align-items: center; flex-wrap: wrap">
            <div style="display: flex; gap: 5px; align-items: center; flex-wrap: wrap">
              <span class="glass-tag blue" style="font-size: 10.5px">{{ w.sourceLabel }}</span>
              <span class="cm-note-meta">{{ w.domainHost }}</span>
              <span v-if="w.metrics" class="glass-tag amber" style="font-size: 10px">{{ w.metrics }}</span>
            </div>
            <span class="glass-tag green" style="font-size: 10.5px">相关度 {{ w.relevanceScore }}</span>
          </div>
          <strong style="font-size: 14px; color: var(--ink-primary)">{{ w.title }}</strong>
          <p style="margin: 0; font-size: 12.5px; color: var(--ink-secondary); line-height: 1.55">{{ w.snippet }}</p>
        </a>
      </div>

      <div style="display: flex; gap: 6px; flex-wrap: wrap; padding-top: 8px; border-top: 1px dashed rgba(148,163,184,0.3)">
        <span
          v-for="en in webOnlyResult.engines.filter((e) => e.status !== 'skipped')"
          :key="en.sourceId"
          class="glass-tag"
          :class="ENGINE_STATUS_LABEL[en.status]?.cls || 'slate'"
          style="font-size: 10.5px"
        >
          {{ en.sourceLabel }} · {{ ENGINE_STATUS_LABEL[en.status]?.text }} ({{ en.keptCount }}/{{ en.rawCount }} · {{ en.latencyMs }}ms)
        </span>
      </div>
    </section>

    <!-- Multi-stage Live Progress -->
    <section v-if="loading" class="glass-panel-strong cm-loading-card">
      <div class="cm-pulse-ring">
        <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#2563eb" stroke-width="2">
          <circle cx="12" cy="12" r="9" opacity="0.35" />
          <path d="M12 3a9 9 0 0 1 9 9" stroke-linecap="round" />
          <circle cx="12" cy="12" r="3" fill="#2563eb" stroke="none" />
        </svg>
      </div>
      <div>
        <strong style="font-size: 16px; color: var(--ink-primary)">灵枢正在实时联网与深度推演…</strong>
        <p style="margin: 4px 0 0; font-size: 12.5px; color: var(--ink-muted)">
          {{ STAGES[stageIdx] }} · 已用时 {{ elapsedSec }} 秒（{{ mode === 'deep' ? '深度思辨模式通常需要 60-150 秒' : '极速推演模式通常需要 20-50 秒' }}）
        </p>
      </div>
      <div class="cm-stage-list">
        <div
          v-for="(s, idx) in STAGES"
          :key="s"
          class="cm-stage-item"
          :class="{ done: idx < stageIdx, active: idx === stageIdx }"
        >
          <span class="cm-stage-dot" />
          <span>{{ s }}</span>
        </div>
      </div>
    </section>

    <!-- Full Reasoning Results -->
    <template v-else-if="result">
      <section class="glass-panel-strong" style="padding: 22px; display: flex; flex-direction: column; gap: 14px">
        <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; flex-wrap: wrap">
          <div style="flex: 1; min-width: 260px">
            <div style="display: flex; gap: 6px; flex-wrap: wrap; margin-bottom: 8px">
              <span class="glass-tag" :class="result.brainActive ? 'green' : 'amber'">
                {{ result.modelUsed }}
              </span>
              <span class="glass-tag blue">{{ result.city }} · {{ (result.radius / 1000).toFixed(1) }} km</span>
              <span class="glass-tag purple">
                {{ result.sources.weather.text }} {{ result.sources.weather.temperature }}° · {{ result.sources.weather.outdoorTip }}
              </span>
              <span v-if="result.sources.webResults?.length" class="glass-tag green">
                联网新知 {{ result.sources.webResults.length }} 条
              </span>
              <span class="glass-tag slate">
                耗时 {{ (result.latencyMs / 1000).toFixed(1) }}s
                <template v-if="result.tokenUsage.promptTokens + result.tokenUsage.completionTokens > 0">
                  · {{ (result.tokenUsage.promptTokens + result.tokenUsage.completionTokens).toLocaleString() }} tok
                </template>
              </span>
            </div>
            <h3 style="margin: 0; font-size: clamp(18px, 2.4vw, 22px); font-weight: 800; color: var(--ink-primary); line-height: 1.35">
              {{ result.headline }}
            </h3>
            <p style="margin: 8px 0 0; font-size: 13.5px; color: var(--ink-secondary); line-height: 1.7">
              {{ result.executiveSummary }}
            </p>
          </div>
          <div style="display: flex; gap: 6px; flex-wrap: wrap">
            <button type="button" class="glass-btn-secondary" style="font-size: 12px; padding: 6px 12px" @click="copyReport">复制报告</button>
            <button type="button" class="glass-btn-secondary" style="font-size: 12px; padding: 6px 12px" @click="downloadReport">下载 .md</button>
          </div>
        </div>

        <div class="glass-grid-4">
          <div class="glass-panel cm-kpi-card">
            <span class="cm-note-meta">综合机会分</span>
            <strong style="color: #2563eb">{{ result.charts.kpis.opportunityScore }}</strong>
            <span class="cm-note-meta">{{ result.charts.kpis.opportunityGrade }}</span>
          </div>
          <div class="glass-panel cm-kpi-card">
            <span class="cm-note-meta">客群活力指数</span>
            <strong style="color: #059669">{{ result.charts.kpis.catchmentVitalityIndex }}</strong>
            <span class="cm-note-meta">{{ result.charts.kpis.recommendedPriceBand.split('（')[0] }}</span>
          </div>
          <div class="glass-panel cm-kpi-card">
            <span class="cm-note-meta">信息差窗口</span>
            <strong style="color: #db2777">{{ result.charts.analytics?.informationGapIndex ?? '--' }}</strong>
            <span class="cm-note-meta">饱和度 {{ result.charts.kpis.saturationIndex }}% · 样本 {{ result.charts.kpis.competitorCount }}</span>
          </div>
          <div class="glass-panel cm-kpi-card">
            <span class="cm-note-meta">探索星网节点</span>
            <strong style="color: #0891b2">{{ result.knowledgeGraph.nodes.length }}</strong>
            <span class="cm-note-meta">{{ result.sources.pois.length }} 实景 · {{ result.sources.webResults?.length ?? 0 }} 联网</span>
          </div>
        </div>

        <div class="cm-rs-tabs">
          <button type="button" :class="{ active: activeTab === 'overview' }" @click="activeTab = 'overview'">推演脉络与洞察</button>
          <button type="button" :class="{ active: activeTab === 'graph' }" @click="activeTab = 'graph'">动态探索星网</button>
          <button type="button" :class="{ active: activeTab === 'charts' }" @click="activeTab = 'charts'">多维分析洞察</button>
          <button type="button" :class="{ active: activeTab === 'domains' }" @click="activeTab = 'domains'">未知领域与行动</button>
          <button type="button" :class="{ active: activeTab === 'sources' }" @click="activeTab = 'sources'">证据来源 ({{ totalEvidenceCount }})</button>
        </div>
      </section>

      <!-- Tab 1: Reasoning Steps & Insights -->
      <section v-if="activeTab === 'overview'" class="glass-grid-2">
        <div class="glass-panel-strong" style="padding: 20px; display: flex; flex-direction: column; gap: 12px">
          <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap">
            <strong style="font-size: 15px">灵枢推演轨迹</strong>
            <button
              v-if="result.rawReasoningContent"
              type="button"
              class="glass-btn-secondary"
              style="font-size: 11.5px; padding: 4px 10px"
              @click="showRawThought = !showRawThought"
            >
              {{ showRawThought ? '收起思考笔记' : '展开原始思考' }}
            </button>
          </div>
          <pre v-if="showRawThought" class="cm-raw-thought">{{ result.rawReasoningContent }}</pre>
          <div style="display: flex; flex-direction: column; gap: 10px">
            <div v-for="s in result.reasoningSteps" :key="s.step" class="cm-step-card">
              <div style="display: flex; justify-content: space-between; gap: 8px; align-items: center">
                <strong style="font-size: 13.5px">Step {{ s.step }} · {{ s.title }}</strong>
                <span class="glass-tag slate" style="font-size: 10.5px">{{ s.evidenceSource }}</span>
              </div>
              <p style="margin: 5px 0 0; font-size: 12.8px; color: var(--ink-secondary); line-height: 1.6">{{ s.thought }}</p>
            </div>
          </div>
        </div>

        <div class="glass-panel-strong" style="padding: 20px; display: flex; flex-direction: column; gap: 12px">
          <strong style="font-size: 15px">核心洞察与置信度评估</strong>
          <div v-for="ins in result.insights" :key="ins.title" class="cm-insight-card">
            <div style="display: flex; justify-content: space-between; gap: 8px; align-items: center">
              <span class="glass-tag" :class="ins.category === '避坑' ? 'rose' : ins.category === '盲区' ? 'pink' : ins.category === '跨界' ? 'purple' : 'blue'">
                {{ ins.category }}
              </span>
              <span class="cm-note-meta">置信度 {{ ins.confidence }}%</span>
            </div>
            <strong style="font-size: 14px; color: var(--ink-primary)">{{ ins.title }}</strong>
            <div class="cm-conf-bar"><span :style="{ width: `${ins.confidence}%` }" /></div>
            <p style="margin: 0; font-size: 12.8px; color: var(--ink-secondary); line-height: 1.6">{{ ins.detail }}</p>
            <span class="cm-note-meta">依据：{{ ins.evidence }}</span>
          </div>
        </div>
      </section>

      <!-- Tab 2: Dynamic Animated Constellation Graph -->
      <DynamicConstellationGraph
        v-else-if="activeTab === 'graph'"
        :nodes="result.knowledgeGraph.nodes"
        :edges="result.knowledgeGraph.edges"
        :selected-node-id="selectedNodeId"
        @select="(id) => (selectedNodeId = id)"
        @open-map="handleNodeMapJump"
        @follow-up="handleNodeFollowUp"
      />

      <!-- Tab 3: Multi-Dimensional Analytics Dashboard -->
      <ExplorationAnalyticsPanel v-else-if="activeTab === 'charts'" :result="result" />

      <!-- Tab 4: Unexplored Domains & Action Plan -->
      <section v-else-if="activeTab === 'domains'" class="glass-grid-2">
        <div class="glass-panel-strong" style="padding: 20px; display: flex; flex-direction: column; gap: 12px">
          <strong style="font-size: 15px">尚未涉足的高潜领域</strong>
          <div v-for="d in result.unexploredDomains" :key="d.name" class="cm-domain-card">
            <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px">
              <strong style="font-size: 14.5px; color: var(--ink-primary)">{{ d.name }}</strong>
              <span class="glass-tag" :class="d.difficulty === '低' ? 'green' : d.difficulty === '中' ? 'amber' : 'rose'">
                切入难度：{{ d.difficulty }}
              </span>
            </div>
            <p style="margin: 0; font-size: 12.8px; color: var(--ink-secondary)"><strong>为何有信息差：</strong>{{ d.whyNew }}</p>
            <p style="margin: 0; font-size: 12.8px; color: var(--ink-secondary)"><strong>入门路径：</strong>{{ d.entryPath }}</p>
            <p style="margin: 0; font-size: 12.8px; color: #047857"><strong>个人价值：</strong>{{ d.valuePotential }}</p>
          </div>
        </div>

        <div class="glass-panel-strong" style="padding: 20px; display: flex; flex-direction: column; gap: 12px">
          <strong style="font-size: 15px">分阶段落地行动清单</strong>
          <div v-for="a in result.actionPlan" :key="a.step" class="cm-action-card">
            <div style="display: flex; gap: 8px; align-items: center">
              <span class="glass-tag" :class="a.horizon === '今天' ? 'blue' : a.horizon === '本周' ? 'purple' : 'amber'">{{ a.horizon }}</span>
              <strong style="font-size: 13.5px">Step {{ a.step }}</strong>
            </div>
            <p style="margin: 0; font-size: 13px; color: var(--ink-primary); line-height: 1.6">{{ a.action }}</p>
            <span class="cm-note-meta">预期收获：{{ a.expectedOutcome }}</span>
            <span class="cm-note-meta" style="color: #1d4ed8">验收指标：{{ a.metric }}</span>
          </div>
        </div>
      </section>

      <!-- Tab 5: Grounded Sources (Places + Live Web + Intel + Activities) -->
      <section v-else-if="activeTab === 'sources'" style="display: flex; flex-direction: column; gap: 16px">
        <div v-if="result.sources.webResults?.length" class="glass-panel-strong" style="padding: 20px; display: flex; flex-direction: column; gap: 12px">
          <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap">
            <strong style="font-size: 15px">全网实时检索证据 ({{ result.sources.webResults.length }})</strong>
            <span class="glass-tag green">多源聚合 · 已入自建索引</span>
          </div>
          <div class="cm-web-list">
            <a
              v-for="w in result.sources.webResults"
              :key="w.id"
              :href="w.url"
              target="_blank"
              rel="noopener noreferrer"
              class="cm-web-card"
            >
              <div style="display: flex; justify-content: space-between; gap: 8px; align-items: center; flex-wrap: wrap">
                <div style="display: flex; gap: 6px; align-items: center; flex-wrap: wrap">
                  <span class="glass-tag blue" style="font-size: 10.5px">{{ w.sourceLabel }}</span>
                  <span class="cm-note-meta">{{ w.domainHost }}</span>
                  <span v-if="w.metrics" class="glass-tag amber" style="font-size: 10px">{{ w.metrics }}</span>
                </div>
                <span class="glass-tag green" style="font-size: 10.5px">相关度 {{ w.relevanceScore }}</span>
              </div>
              <strong style="font-size: 13.5px; color: var(--ink-primary)">{{ w.title }}</strong>
              <p style="margin: 0; font-size: 12.2px; color: var(--ink-secondary); line-height: 1.5">{{ w.snippet }}</p>
            </a>
          </div>
          <div v-if="result.sources.webEngines?.length" style="display: flex; gap: 6px; flex-wrap: wrap; padding-top: 8px; border-top: 1px dashed rgba(148,163,184,0.3)">
            <span
              v-for="en in result.sources.webEngines.filter((x) => x.status !== 'skipped')"
              :key="en.sourceId"
              class="glass-tag"
              :class="ENGINE_STATUS_LABEL[en.status]?.cls || 'slate'"
              style="font-size: 10.5px"
            >
              {{ en.sourceLabel }} · {{ ENGINE_STATUS_LABEL[en.status]?.text }} ({{ en.keptCount }}/{{ en.rawCount }} · {{ en.latencyMs }}ms)
            </span>
          </div>
        </div>

        <div class="glass-grid-2">
          <div class="glass-panel-strong" style="padding: 20px; display: flex; flex-direction: column; gap: 10px">
            <div style="display: flex; justify-content: space-between; align-items: center">
              <strong style="font-size: 14.5px">实景空间锚点 ({{ result.sources.pois.length }})</strong>
              <span class="glass-tag green">{{ result.sources.amapSource === 'amap' ? '实时空间数据' : '本地空间库' }}</span>
            </div>
            <div v-for="p in result.sources.pois" :key="p.id" class="cm-source-row">
              <div style="flex: 1; min-width: 0">
                <strong style="font-size: 13.2px">{{ p.name }}</strong>
                <div class="cm-note-meta">{{ p.domainLabel }} · 评分 {{ p.rating }} · 人均 {{ p.cost ? `¥${p.cost}` : '未知' }}</div>
              </div>
              <button
                type="button"
                class="glass-btn-secondary"
                style="font-size: 11.5px; padding: 4px 10px"
                @click="emit('openOnMap', { name: p.name, lng: p.lng, lat: p.lat })"
              >
                定位
              </button>
            </div>
          </div>

          <div class="glass-panel-strong" style="padding: 20px; display: flex; flex-direction: column; gap: 10px">
            <strong style="font-size: 14.5px">破界情报与同城动态 ({{ result.sources.intel.length }})</strong>
            <div v-for="it in result.sources.intel" :key="it.id" class="cm-source-row">
              <div style="flex: 1; min-width: 0">
                <strong style="font-size: 13px">{{ it.title }}</strong>
                <div class="cm-note-meta">{{ it.city }} · {{ it.highlight }}</div>
              </div>
              <a :href="it.url" target="_blank" rel="noopener noreferrer" class="glass-btn-secondary" style="font-size: 11.5px; padding: 4px 10px; text-decoration: none">原文 ↗</a>
            </div>
            <div v-if="result.sources.activities.length" style="padding-top: 8px; border-top: 1px dashed rgba(148,163,184,0.3); display: flex; flex-direction: column; gap: 6px">
              <strong style="font-size: 13px">关联同城组局</strong>
              <div v-for="act in result.sources.activities" :key="act.id" class="cm-note-meta">
                · {{ act.title }}（{{ act.placeName }} · {{ act.memberCount }}/{{ act.maxParticipants }}）
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- Follow-up Queries -->
      <section class="glass-panel" style="padding: 16px 20px; display: flex; flex-direction: column; gap: 10px">
        <strong style="font-size: 13.5px">继续顺藤摸瓜 · 推荐追问</strong>
        <div style="display: flex; gap: 8px; flex-wrap: wrap">
          <button
            v-for="fq in result.followUpQueries"
            :key="fq"
            type="button"
            class="cm-followup-chip"
            @click="runExplore(fq)"
          >
            {{ fq }} →
          </button>
        </div>
      </section>
    </template>

    <!-- Empty Welcome Feature Cards -->
    <section v-else-if="!webOnlyResult" class="glass-grid-3">
      <div class="glass-panel cm-feature-card">
        <strong style="font-size: 15px">多引擎实时联网</strong>
        <p style="margin: 0; font-size: 13px; color: var(--ink-secondary); line-height: 1.65">
          聚合新闻资讯、权威百科、开源社区与学术预印本，并自动沉淀到栖境自建倒排索引库，持续吸收最新世界知识。
        </p>
      </div>
      <div class="glass-panel cm-feature-card">
        <strong style="font-size: 15px">动态探索星网</strong>
        <p style="margin: 0; font-size: 13px; color: var(--ink-secondary); line-height: 1.65">
          力导向物理星网支持拖拽联动、同心星轨与推演脉络三态切换，能量光束实时呈现概念、实景与新知之间的因果连接。
        </p>
      </div>
      <div class="glass-panel cm-feature-card">
        <strong style="font-size: 15px">深度量化与象限分析</strong>
        <p style="margin: 0; font-size: 13px; color: var(--ink-secondary); line-height: 1.65">
          从信息差窗口指数、HHI 生态多元度到机会×饱和度四象限散点与知识鲜度分布，把直觉判断转化为可执行决策。
        </p>
      </div>
    </section>
  </main>
</template>

<style scoped>
.cm-reasoning-page {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.cm-rs-hero {
  padding: 24px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.cm-rs-hero-top {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 12px;
  flex-wrap: wrap;
}
.cm-rs-form {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.cm-rs-input-wrap {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 11px 16px;
  border-radius: 16px;
  background: rgba(255, 255, 255, 0.85);
  border: 1px solid rgba(37, 99, 235, 0.25);
  box-shadow: 0 6px 20px rgba(37, 99, 235, 0.08);
}
.cm-rs-input {
  flex: 1;
  border: none;
  background: transparent;
  font-size: 14.5px;
  color: var(--ink-primary);
  outline: none;
  font-family: inherit;
}
.cm-rs-toolbar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
.cm-rs-mode-toggle {
  display: inline-flex;
  padding: 3px;
  border-radius: 999px;
  background: rgba(241, 245, 249, 0.88);
  border: 1px solid rgba(148, 163, 184, 0.25);
}
.cm-rs-mode-toggle button {
  border: none;
  background: transparent;
  padding: 5px 12px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 600;
  color: var(--ink-secondary);
  cursor: pointer;
}
.cm-rs-mode-toggle button.active {
  background: linear-gradient(135deg, #2563eb, #1d4ed8);
  color: #ffffff;
}
.cm-engine-drawer {
  padding: 12px 14px;
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.62);
  border: 1px solid rgba(148, 163, 184, 0.24);
}
.cm-engine-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 7px;
}
.cm-engine-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 11px;
  border-radius: 999px;
  border: 1px solid rgba(148, 163, 184, 0.3);
  background: rgba(255, 255, 255, 0.72);
  font-size: 12px;
  font-weight: 600;
  color: var(--ink-secondary);
  cursor: pointer;
}
.cm-engine-chip.active {
  border-color: rgba(5, 150, 105, 0.45);
  background: rgba(236, 253, 245, 0.9);
  color: #065f46;
}
.cm-engine-chip.disabled {
  opacity: 0.52;
  cursor: not-allowed;
}
.cm-engine-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
}
.cm-starter-row {
  display: flex;
  gap: 7px;
  flex-wrap: wrap;
}
.cm-starter-chip,
.cm-followup-chip {
  border: 1px solid rgba(148, 163, 184, 0.28);
  background: rgba(255, 255, 255, 0.68);
  padding: 6px 12px;
  border-radius: 999px;
  font-size: 12px;
  color: var(--ink-secondary);
  cursor: pointer;
  text-align: left;
  transition: all 0.16s ease;
}
.cm-starter-chip:hover,
.cm-followup-chip:hover {
  background: #ffffff;
  border-color: rgba(37, 99, 235, 0.4);
  color: #1d4ed8;
}
.cm-history-list {
  display: flex;
  flex-direction: column;
  gap: 7px;
}
.cm-history-item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 9px 12px;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.62);
  cursor: pointer;
}
.cm-history-item:hover {
  background: rgba(255, 255, 255, 0.92);
}
.cm-del-btn {
  border: 1px solid rgba(225, 29, 72, 0.25);
  background: rgba(255, 241, 242, 0.85);
  color: #be123c;
  border-radius: 8px;
  padding: 3px 9px;
  font-size: 11px;
  cursor: pointer;
}
.cm-error-box {
  padding: 12px 16px;
  color: #be123c;
  background: rgba(255, 241, 242, 0.82);
  font-size: 13px;
}
.cm-toast-inline {
  padding: 9px 14px;
  border-radius: 12px;
  background: rgba(15, 23, 42, 0.88);
  color: #ffffff;
  font-size: 12.5px;
  align-self: flex-start;
}
.cm-loading-card {
  padding: 28px;
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: 12px;
}
.cm-pulse-ring {
  width: 50px;
  height: 50px;
  border-radius: 50%;
  background: rgba(219, 234, 254, 0.72);
  display: flex;
  align-items: center;
  justify-content: center;
  animation: cmSpinSlow 1.6s linear infinite;
}
@keyframes cmSpinSlow {
  to {
    transform: rotate(360deg);
  }
}
.cm-stage-list {
  display: flex;
  gap: 14px;
  flex-wrap: wrap;
  justify-content: center;
}
.cm-stage-item {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: var(--ink-muted);
}
.cm-stage-item.active {
  color: #1d4ed8;
  font-weight: 700;
}
.cm-stage-item.done {
  color: #059669;
}
.cm-stage-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: currentColor;
}
.cm-kpi-card {
  padding: 14px 16px;
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.cm-kpi-card strong {
  font-size: 26px;
  font-weight: 800;
  line-height: 1.15;
}
.cm-rs-tabs {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}
.cm-rs-tabs button {
  border: 1px solid rgba(148, 163, 184, 0.25);
  background: rgba(255, 255, 255, 0.65);
  padding: 7px 14px;
  border-radius: 12px;
  font-size: 12.8px;
  font-weight: 700;
  color: var(--ink-secondary);
  cursor: pointer;
}
.cm-rs-tabs button.active {
  background: linear-gradient(135deg, #2563eb, #1d4ed8);
  color: #ffffff;
  border-color: transparent;
}
.cm-raw-thought {
  margin: 0;
  padding: 12px;
  border-radius: 12px;
  background: rgba(15, 23, 42, 0.05);
  font-size: 12px;
  line-height: 1.6;
  white-space: pre-wrap;
  max-height: 220px;
  overflow-y: auto;
  color: #334155;
}
.cm-step-card,
.cm-insight-card,
.cm-domain-card,
.cm-action-card {
  padding: 12px 14px;
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.66);
  border: 1px solid rgba(255, 255, 255, 0.85);
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.cm-conf-bar {
  height: 5px;
  border-radius: 999px;
  background: rgba(226, 232, 240, 0.7);
  overflow: hidden;
}
.cm-conf-bar span {
  display: block;
  height: 100%;
  border-radius: 999px;
  background: linear-gradient(90deg, #2563eb, #0891b2);
}
.cm-web-list {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}
.cm-web-card {
  padding: 12px 14px;
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.72);
  border: 1px solid rgba(148, 163, 184, 0.22);
  text-decoration: none;
  display: flex;
  flex-direction: column;
  gap: 6px;
  transition: transform 0.15s ease, border-color 0.15s ease;
}
.cm-web-card:hover {
  transform: translateY(-1px);
  border-color: rgba(37, 99, 235, 0.4);
  background: #ffffff;
}
.cm-source-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 9px 11px;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.66);
}
.cm-feature-card {
  padding: 20px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
@media (max-width: 720px) {
  .cm-web-list {
    grid-template-columns: 1fr;
  }
  .cm-rs-hero {
    padding: 16px;
  }
}
</style>
