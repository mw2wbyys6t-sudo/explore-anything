<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import {
  v1Api,
  type ReasoningExploreResult,
  type ReasoningHistoryEntry,
  type ReasoningNode,
} from '../../api/v1';

const props = defineProps<{
  city: string;
  signedIn: boolean;
  initialQuery?: string;
}>();

const emit = defineEmits<{
  (e: 'consumeQuery'): void;
  (e: 'openOnMap', loc: { city: string; placeName?: string; lng?: number; lat?: number }): void;
  (e: 'cityChange', city: string): void;
}>();

const CITIES = ['杭州', '上海', '成都', '北京', '广州', '深圳'];

const STARTER_PROMPTS = [
  '杭州适合一人公司(OPC)切入的冷门第三空间与免费AI资源',
  '上海徐汇滨江夜间文化消费盲区与跨界活动机会',
  '成都数字游民低成本生活圈、咖啡办公与副业切入点',
  '挖掘北京小众艺术展、独立商业与我尚未涉足的新领域',
];

const queryInput = ref('');
const selectedCity = ref(props.city || '杭州');
const radius = ref(3000);
const mode = ref<'flash' | 'deep'>('flash');
const loading = ref(false);
const stageIdx = ref(0);
const errorMsg = ref('');
const statusMsg = ref('');
const activeTab = ref<'overview' | 'graph' | 'charts' | 'domains' | 'sources'>('overview');
const showRawThought = ref(false);
const selectedNodeId = ref<string | null>(null);
const showHistory = ref(false);

const brainStatus = ref<{ enabled: boolean; provider: string; model: string; deepModel: string; contextWindow: string } | null>(null);
const result = ref<ReasoningExploreResult | null>(null);
const history = ref<ReasoningHistoryEntry[]>([]);

const STAGES = [
  '高德 POI 与商圈生态聚合',
  '破界情报与未知盲区雷达扫描',
  'DeepSeek 思维链深度推理与跨界联结',
  '构建知识图谱与可视化分析面板',
];

let stageTimer: ReturnType<typeof setInterval> | undefined;
let elapsedTimer: ReturnType<typeof setInterval> | undefined;
const elapsedSec = ref(0);

function startStageProgress() {
  stageIdx.value = 0;
  elapsedSec.value = 0;
  if (stageTimer) clearInterval(stageTimer);
  if (elapsedTimer) clearInterval(elapsedTimer);
  stageTimer = setInterval(() => {
    // 前两阶段（高德数据聚合）较快，第三阶段 DeepSeek 推理占据主要时长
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

async function loadMeta() {
  brainStatus.value = await v1Api.getReasoningStatus().catch(() => null);
  if (props.signedIn) {
    const h = await v1Api.listReasoningHistory(15).catch(() => null);
    if (h) history.value = h.history;
  }
}

async function runSearch(customQuery?: string) {
  const q = (customQuery ?? queryInput.value).trim();
  if (!q) {
    errorMsg.value = '请输入你想探索的主题、问题或城市场景';
    return;
  }
  queryInput.value = q;
  errorMsg.value = '';
  statusMsg.value = '';
  loading.value = true;
  selectedNodeId.value = null;
  startStageProgress();

  try {
    const res = await v1Api.runReasoningExplore({
      query: q,
      city: selectedCity.value,
      radius: radius.value,
      mode: mode.value,
    });
    result.value = res.result;
    activeTab.value = 'overview';
    if (res.result.city && res.result.city !== selectedCity.value) {
      selectedCity.value = res.result.city;
      emit('cityChange', res.result.city);
    }
    if (props.signedIn) {
      const h = await v1Api.listReasoningHistory(15).catch(() => null);
      if (h) history.value = h.history;
    }
    statusMsg.value = res.result.brainActive
      ? `已完成 ${res.result.modelUsed} 深度推理（${(res.result.latencyMs / 1000).toFixed(1)}s）`
      : '已完成本地空间与情报融合分析';
  } catch (err) {
    errorMsg.value = err instanceof Error ? err.message : '推理引擎请求失败，请稍后重试';
  } finally {
    stopStageProgress();
    loading.value = false;
  }
}

async function openHistory(id: number) {
  loading.value = true;
  errorMsg.value = '';
  try {
    const res = await v1Api.getReasoningHistoryItem(id);
    result.value = res.result;
    queryInput.value = res.result.query;
    selectedCity.value = res.result.city;
    showHistory.value = false;
    activeTab.value = 'overview';
    selectedNodeId.value = null;
  } catch (err) {
    errorMsg.value = err instanceof Error ? err.message : '无法读取该历史记录';
  } finally {
    loading.value = false;
  }
}

async function removeHistory(id: number) {
  await v1Api.deleteReasoningHistoryItem(id).catch(() => {});
  history.value = history.value.filter((h) => h.id !== id);
}

// ================== Interactive Knowledge Graph Layout (SVG) ==================
const NODE_META: Record<ReasoningNode['type'], { label: string; fill: string; stroke: string; text: string }> = {
  query: { label: '核心提问', fill: '#2563eb', stroke: '#1d4ed8', text: '#ffffff' },
  poi: { label: '高德实景', fill: '#ecfdf5', stroke: '#059669', text: '#065f46' },
  domain: { label: '未知领域', fill: '#fdf2f8', stroke: '#db2777', text: '#9d174d' },
  intel: { label: '破界情报', fill: '#fffbeb', stroke: '#d97706', text: '#92400e' },
  insight: { label: '深度洞察', fill: '#eff6ff', stroke: '#3b82f6', text: '#1e40af' },
  action: { label: '落地行动', fill: '#f5f3ff', stroke: '#7c3aed', text: '#5b21b6' },
};

const graphLayout = computed(() => {
  const g = result.value?.knowledgeGraph;
  if (!g || !g.nodes.length) return { nodes: [], edges: [] };
  const cx = 420;
  const cy = 230;

  const queryNodes = g.nodes.filter((n) => n.type === 'query');
  const ringNodes = g.nodes.filter((n) => n.type !== 'query');

  const posMap = new Map<string, { x: number; y: number; r: number }>();
  const placedNodes: Array<ReasoningNode & { x: number; y: number; r: number }> = [];

  queryNodes.forEach((n, idx) => {
    const x = cx + (idx - (queryNodes.length - 1) / 2) * 90;
    const y = cy;
    const r = 34;
    posMap.set(n.id, { x, y, r });
    placedNodes.push({ ...n, x, y, r });
  });

  // Group ring nodes slightly by type for clean semantic clusters
  const typeOrder: ReasoningNode['type'][] = ['poi', 'domain', 'intel', 'insight', 'action'];
  const ordered = [...ringNodes].sort((a, b) => typeOrder.indexOf(a.type) - typeOrder.indexOf(b.type));

  ordered.forEach((n, idx) => {
    const angle = (idx / Math.max(1, ordered.length)) * Math.PI * 2 - Math.PI / 2;
    const isOuter = n.type === 'action' || n.type === 'intel';
    const rx = isOuter ? 305 : 215;
    const ry = isOuter ? 172 : 132;
    const x = Math.round(cx + Math.cos(angle) * rx);
    const y = Math.round(cy + Math.sin(angle) * ry);
    const r = n.type === 'insight' ? 26 : 22;
    posMap.set(n.id, { x, y, r });
    placedNodes.push({ ...n, x, y, r });
  });

  const placedEdges = g.edges
    .map((e, i) => {
      const s = posMap.get(e.source);
      const t = posMap.get(e.target);
      if (!s || !t) return null;
      return {
        key: `${e.source}-${e.target}-${i}`,
        source: e.source,
        target: e.target,
        relation: e.relation,
        x1: s.x,
        y1: s.y,
        x2: t.x,
        y2: t.y,
        mx: Math.round((s.x + t.x) / 2),
        my: Math.round((s.y + t.y) / 2),
      };
    })
    .filter((x): x is NonNullable<typeof x> => Boolean(x));

  return { nodes: placedNodes, edges: placedEdges };
});

const selectedNode = computed(() => {
  if (!selectedNodeId.value) return graphLayout.value.nodes[0] ?? null;
  return graphLayout.value.nodes.find((n) => n.id === selectedNodeId.value) ?? graphLayout.value.nodes[0] ?? null;
});

function isEdgeActive(source: string, target: string): boolean {
  if (!selectedNodeId.value) return false;
  return source === selectedNodeId.value || target === selectedNodeId.value;
}

// ================== SVG Radar Chart ==================
const radarGeometry = computed(() => {
  const items = result.value?.charts.radarDomains || [];
  if (items.length < 3) return null;
  const cx = 180;
  const cy = 155;
  const maxR = 108;
  const count = items.length;

  const pt = (idx: number, valRatio: number) => {
    const a = (idx / count) * Math.PI * 2 - Math.PI / 2;
    return { x: cx + Math.cos(a) * maxR * valRatio, y: cy + Math.sin(a) * maxR * valRatio };
  };

  const rings = [0.25, 0.5, 0.75, 1].map((ratio) =>
    items.map((_, i) => {
      const p = pt(i, ratio);
      return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
    }).join(' ')
  );

  const axes = items.map((item, i) => {
    const end = pt(i, 1);
    const lbl = pt(i, 1.24);
    const dot = pt(i, Math.min(1, Math.max(0.15, item.blindSpotScore / 100)));
    return { item, end, lbl, dot };
  });

  const polygon = axes.map((a) => `${a.dot.x.toFixed(1)},${a.dot.y.toFixed(1)}`).join(' ');
  return { cx, cy, rings, axes, polygon };
});

const ecosystemTotal = computed(() =>
  Math.max(1, (result.value?.charts.ecosystem || []).reduce((s, e) => s + e.count, 0))
);
const ecoColors = ['#2563eb', '#10b981', '#8b5cf6', '#f59e0b'];

const maxRatingCount = computed(() =>
  Math.max(1, ...(result.value?.charts.ratingBuckets || []).map((b) => b.count))
);

// ================== Export Markdown ==================
function buildMarkdown(): string {
  const r = result.value;
  if (!r) return '';
  const lines = [
    `# 灵枢 · DeepSeek AI 空间推理报告`,
    ``,
    `- 问题：${r.query}`,
    `- 城市与范围：${r.city} · 半径 ${(r.radius / 1000).toFixed(1)} km`,
    `- 推理大脑：${r.modelUsed}（耗时 ${(r.latencyMs / 1000).toFixed(1)}s，推理 Tokens: ${r.tokenUsage.reasoningTokens}）`,
    `- 天气环境：${r.sources.weather.text} ${r.sources.weather.temperature}°（${r.sources.weather.outdoorTip}）`,
    ``,
    `## 一、核心结论`,
    `**${r.headline}**`,
    ``,
    r.executiveSummary,
    ``,
    `## 二、量化指标（高德空间底座）`,
    `- 综合机会分：${r.charts.kpis.opportunityScore}/100（${r.charts.kpis.opportunityGrade}）`,
    `- 竞争饱和度：${r.charts.kpis.saturationIndex}%（同类 ${r.charts.kpis.competitorCount} 家）`,
    `- 服务品质缺口：${r.charts.kpis.qualityGapIndex}/100`,
    `- 客群活力指数：${r.charts.kpis.catchmentVitalityIndex}/100`,
    `- 建议切入价位带：${r.charts.kpis.recommendedPriceBand}`,
    ``,
    `## 三、推理链路`,
    ...r.reasoningSteps.map((s) => `${s.step}. **${s.title}**（${s.evidenceSource}）：${s.thought}`),
    ``,
    `## 四、关键洞察`,
    ...r.insights.map((ins) => `- [${ins.category} · 置信度 ${ins.confidence}%] **${ins.title}**：${ins.detail}（依据：${ins.evidence}）`),
    ``,
    `## 五、尚未涉足的新领域与信息差`,
    ...r.unexploredDomains.map((d) => `- **${d.name}**（难度：${d.difficulty}）：${d.whyNew} | 切入：${d.entryPath} | 价值：${d.valuePotential}`),
    ``,
    `## 六、个人价值行动计划`,
    ...r.actionPlan.map((a) => `${a.step}. [${a.horizon}] ${a.action} → 预期：${a.expectedOutcome}（验收：${a.metric}）`),
  ];
  return lines.join('\n');
}

async function copyReport() {
  try {
    await navigator.clipboard.writeText(buildMarkdown());
    statusMsg.value = '已复制 Markdown 推理报告';
  } catch {
    statusMsg.value = '复制失败，请使用下载 .md';
  }
}

function downloadReport() {
  if (!result.value) return;
  const blob = new Blob([buildMarkdown()], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `灵枢推理_${result.value.city}_${Date.now()}.md`;
  a.click();
  URL.revokeObjectURL(url);
  statusMsg.value = '已导出 Markdown 报告';
}

function jumpNodeToMap(node: ReasoningNode) {
  if (typeof node.lng === 'number' && typeof node.lat === 'number') {
    emit('openOnMap', {
      city: result.value?.city || selectedCity.value,
      placeName: node.label,
      lng: node.lng,
      lat: node.lat,
    });
  } else {
    emit('openOnMap', { city: result.value?.city || selectedCity.value });
  }
}

function categoryTagClass(cat: string): string {
  if (cat === '机会') return 'green';
  if (cat === '盲区') return 'pink';
  if (cat === '避坑') return 'rose';
  if (cat === '跨界') return 'purple';
  return 'blue';
}

watch(
  () => props.city,
  (c) => {
    if (c) selectedCity.value = c;
  }
);

watch(
  () => props.initialQuery,
  (q) => {
    if (q) {
      queryInput.value = q;
      emit('consumeQuery');
      void runSearch(q);
    }
  }
);

onMounted(() => {
  void loadMeta();
  if (props.initialQuery) {
    const q = props.initialQuery;
    queryInput.value = q;
    emit('consumeQuery');
    void runSearch(q);
  }
});
</script>

<template>
  <main class="glass-container" style="display: flex; flex-direction: column; gap: 18px; padding-bottom: 48px">
    <!-- Hero Search Engine Omnibox -->
    <section class="glass-panel-strong cm-reason-hero">
      <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; flex-wrap: wrap">
        <div style="display: flex; flex-direction: column; gap: 6px; max-width: 720px">
          <div style="display: flex; gap: 8px; flex-wrap: wrap; align-items: center">
            <span class="glass-tag blue" style="display: inline-flex; align-items: center; gap: 5px">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <circle cx="12" cy="12" r="4" />
                <path d="M12 2v3m0 14v3M4.93 4.93l2.12 2.12m9.9 9.9 2.12 2.12M2 12h3m14 0h3M4.93 19.07l2.12-2.12m9.9-9.9 2.12-2.12" />
              </svg>
              灵枢 · AI 推理搜索引擎
            </span>
            <span v-if="brainStatus?.enabled" class="glass-tag green">
              思考大脑：{{ brainStatus.provider }} · {{ mode === 'deep' ? brainStatus.deepModel : brainStatus.model }}（{{ brainStatus.contextWindow }}）
            </span>
            <span class="glass-tag amber">高德实时空间底座 × 破界情报融合</span>
          </div>
          <h2 style="margin: 2px 0 0; font-size: clamp(22px, 3.2vw, 30px); font-weight: 800; letter-spacing: -0.02em; color: var(--ink-primary)">
            像搜索引擎一样提问，用 AI 大脑推演未知世界
          </h2>
          <p style="margin: 0; font-size: 13.5px; color: var(--ink-secondary); line-height: 1.6">
            基于高德开放平台实时地理与商圈数据、全网破界情报与 DeepSeek 思维链，为你生成知识关联图谱、多维分析图表、未涉足的新领域与可落地行动路径。
          </p>
        </div>

        <button
          v-if="signedIn"
          type="button"
          class="glass-btn-secondary"
          style="display: inline-flex; align-items: center; gap: 6px; font-size: 12.5px"
          @click="showHistory = !showHistory"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
            <path d="M3 3v5h5" />
            <path d="M12 7v5l3 2" />
          </svg>
          历史探索 ({{ history.length }})
        </button>
      </div>

      <!-- Search Bar Form -->
      <form class="cm-reason-searchbar" @submit.prevent="runSearch()">
        <div class="cm-reason-input-wrap">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#2563eb" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="flex-shrink: 0">
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
          <input
            v-model="queryInput"
            type="text"
            class="cm-reason-input"
            placeholder="输入任何你想探索的城市领域、商业机会、跨界盲区或信息差问题…"
            :disabled="loading"
          />
        </div>

        <div class="cm-reason-controls">
          <select v-model="selectedCity" class="glass-select" style="width: 96px" aria-label="选择城市">
            <option v-for="c in CITIES" :key="c" :value="c">{{ c }}</option>
          </select>
          <select v-model.number="radius" class="glass-select" style="width: 112px" aria-label="检索半径">
            <option :value="1500">1.5 km</option>
            <option :value="3000">3 km</option>
            <option :value="5000">5 km</option>
          </select>
          <div class="cm-mode-toggle" role="group" aria-label="推理模式">
            <button
              type="button"
              :class="{ active: mode === 'flash' }"
              @click="mode = 'flash'"
            >
              极速推理
            </button>
            <button
              type="button"
              :class="{ active: mode === 'deep' }"
              @click="mode = 'deep'"
            >
              深度思辨
            </button>
          </div>
          <button
            type="submit"
            class="glass-btn-primary"
            style="padding: 10px 20px; font-weight: 700; display: inline-flex; align-items: center; gap: 6px; white-space: nowrap"
            :disabled="loading"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M5 12h14m-6-6 6 6-6 6" />
            </svg>
            {{ loading ? '正在推理…' : '开始推理' }}
          </button>
        </div>
      </form>

      <!-- Starter Prompts -->
      <div style="display: flex; gap: 8px; flex-wrap: wrap; align-items: center">
        <span style="font-size: 12px; color: var(--ink-muted); font-weight: 600">试试探索：</span>
        <button
          v-for="prompt in STARTER_PROMPTS"
          :key="prompt"
          type="button"
          class="glass-pill"
          style="font-size: 12px; text-align: left"
          :disabled="loading"
          @click="runSearch(prompt)"
        >
          {{ prompt }}
        </button>
      </div>

      <p v-if="errorMsg" style="margin: 0; font-size: 12.5px; color: #be123c; font-weight: 600">{{ errorMsg }}</p>
      <p v-else-if="statusMsg" style="margin: 0; font-size: 12px; color: #047857; font-weight: 600">{{ statusMsg }}</p>
    </section>

    <!-- Collapsible History Panel -->
    <section v-if="showHistory && signedIn" class="glass-panel" style="padding: 16px; display: flex; flex-direction: column; gap: 10px">
      <div style="display: flex; justify-content: space-between; align-items: center">
        <strong style="font-size: 14px">我的推理探索记录</strong>
        <button type="button" class="glass-btn-secondary" style="font-size: 11.5px; padding: 4px 10px" @click="showHistory = false">收起</button>
      </div>
      <div v-if="!history.length" style="font-size: 12.5px; color: var(--ink-muted)">暂无历史探索，输入问题后会自动保存在这里。</div>
      <div v-else style="display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 10px">
        <div
          v-for="h in history"
          :key="h.id"
          style="padding: 10px 12px; border-radius: 12px; background: rgba(255,255,255,0.72); border: 1px solid rgba(148,163,184,0.22); display: flex; flex-direction: column; gap: 6px"
        >
          <div style="display: flex; justify-content: space-between; gap: 8px; align-items: center">
            <span class="glass-tag blue">{{ h.city }} · {{ h.mode === 'deep' ? '深度' : '极速' }}</span>
            <button type="button" style="background: none; border: none; color: var(--ink-muted); font-size: 11px; cursor: pointer" @click="removeHistory(h.id)">删除</button>
          </div>
          <button
            type="button"
            style="background: none; border: none; padding: 0; text-align: left; font-size: 13px; font-weight: 700; color: var(--ink-primary); cursor: pointer"
            @click="openHistory(h.id)"
          >
            {{ h.headline }}
          </button>
          <div class="cm-note-meta">{{ h.query.slice(0, 38) }} · {{ h.modelUsed }}</div>
        </div>
      </div>
    </section>

    <!-- Live Multi-Stage Reasoning Progress -->
    <section v-if="loading" class="glass-panel-strong" style="padding: 28px; display: flex; flex-direction: column; gap: 16px; align-items: center; text-align: center">
      <div class="cm-brain-pulse" aria-hidden="true">
        <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#2563eb" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
          <circle cx="12" cy="12" r="9" opacity="0.35" />
          <path d="M12 3a9 9 0 0 1 9 9" />
          <circle cx="12" cy="12" r="3" fill="#2563eb" stroke="none" />
        </svg>
      </div>
      <div>
        <strong style="font-size: 16px; color: var(--ink-primary)">灵枢大脑正在多源推理中…</strong>
        <p style="margin: 4px 0 0; font-size: 12.5px; color: var(--ink-muted)">
          {{ STAGES[stageIdx] }} · 已用时 {{ elapsedSec }} 秒（{{ mode === 'deep' ? '深度思维链模式通常需要 60-150 秒' : '极速模式通常需要 20-50 秒' }}）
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

    <!-- Results Workspace -->
    <template v-else-if="result">
      <!-- Executive Answer Card -->
      <section class="glass-panel-strong" style="padding: 22px; display: flex; flex-direction: column; gap: 14px">
        <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; flex-wrap: wrap">
          <div style="flex: 1; min-width: 260px">
            <div style="display: flex; gap: 6px; flex-wrap: wrap; margin-bottom: 8px">
              <span class="glass-tag" :class="result.brainActive ? 'green' : 'amber'">
                {{ result.brainActive ? `DeepSeek · ${result.modelUsed}` : '本地空间引擎融合' }}
              </span>
              <span class="glass-tag blue">{{ result.city }} · {{ (result.radius / 1000).toFixed(1) }} km</span>
              <span class="glass-tag purple">
                {{ result.sources.weather.text }} {{ result.sources.weather.temperature }}° · {{ result.sources.weather.outdoorTip }}
              </span>
              <span class="glass-tag slate">
                耗时 {{ (result.latencyMs / 1000).toFixed(1) }}s
                <template v-if="result.tokenUsage.promptTokens + result.tokenUsage.completionTokens > 0">
                  · {{ (result.tokenUsage.promptTokens + result.tokenUsage.completionTokens).toLocaleString() }} tok
                </template>
                <template v-if="result.tokenUsage.reasoningTokens"> · 思维链 {{ result.tokenUsage.reasoningTokens.toLocaleString() }} tok</template>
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
            <button
              type="button"
              class="glass-btn-primary"
              style="font-size: 12px; padding: 6px 12px"
              @click="emit('openOnMap', { city: result.city })"
            >
              地图实景联动 →
            </button>
          </div>
        </div>

        <!-- 4 Real-Data KPIs -->
        <div class="glass-grid-4">
          <div class="glass-panel" style="padding: 13px">
            <span class="cm-note-meta">综合机会分</span>
            <strong style="display: block; font-size: 24px; color: #2563eb">{{ result.charts.kpis.opportunityScore }}</strong>
            <span class="cm-note-meta">{{ result.charts.kpis.opportunityGrade }}</span>
          </div>
          <div class="glass-panel" style="padding: 13px">
            <span class="cm-note-meta">客群活力指数</span>
            <strong style="display: block; font-size: 24px; color: #059669">{{ result.charts.kpis.catchmentVitalityIndex }}</strong>
            <span class="cm-note-meta">建议 {{ result.charts.kpis.recommendedPriceBand.split('（')[0] }}</span>
          </div>
          <div class="glass-panel" style="padding: 13px">
            <span class="cm-note-meta">竞争饱和度</span>
            <strong style="display: block; font-size: 24px; color: #d97706">{{ result.charts.kpis.saturationIndex }}%</strong>
            <span class="cm-note-meta">样本 {{ result.charts.kpis.competitorCount }} 家 · 均分 {{ result.charts.kpis.avgRating }}</span>
          </div>
          <div class="glass-panel" style="padding: 13px">
            <span class="cm-note-meta">知识关联节点</span>
            <strong style="display: block; font-size: 24px; color: #db2777">{{ result.knowledgeGraph.nodes.length }}</strong>
            <span class="cm-note-meta">{{ result.sources.pois.length }} 个POI · {{ result.sources.intel.length }} 条情报</span>
          </div>
        </div>

        <!-- Sub-Navigation Tabs -->
        <div style="display: flex; gap: 8px; flex-wrap: wrap">
          <button type="button" :class="activeTab === 'overview' ? 'glass-btn-primary' : 'glass-btn-secondary'" style="font-size: 12.5px" @click="activeTab = 'overview'">推理链路与洞察</button>
          <button type="button" :class="activeTab === 'graph' ? 'glass-btn-primary' : 'glass-btn-secondary'" style="font-size: 12.5px" @click="activeTab = 'graph'">交互知识图谱</button>
          <button type="button" :class="activeTab === 'charts' ? 'glass-btn-primary' : 'glass-btn-secondary'" style="font-size: 12.5px" @click="activeTab = 'charts'">多维可视化分析</button>
          <button type="button" :class="activeTab === 'domains' ? 'glass-btn-primary' : 'glass-btn-secondary'" style="font-size: 12.5px" @click="activeTab = 'domains'">未知领域与行动计划</button>
          <button type="button" :class="activeTab === 'sources' ? 'glass-btn-primary' : 'glass-btn-secondary'" style="font-size: 12.5px" @click="activeTab = 'sources'">证据来源 ({{ result.sources.pois.length + result.sources.intel.length }})</button>
        </div>
      </section>

      <!-- Tab 1: Overview / Reasoning Steps + Insights -->
      <section v-if="activeTab === 'overview'" style="display: flex; flex-direction: column; gap: 16px">
        <div class="glass-panel" style="padding: 18px; display: flex; flex-direction: column; gap: 12px">
          <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap">
            <strong style="font-size: 15px">思维链推理轨迹</strong>
            <button
              v-if="result.rawReasoningContent"
              type="button"
              class="glass-btn-secondary"
              style="font-size: 12px; padding: 5px 10px"
              @click="showRawThought = !showRawThought"
            >
              {{ showRawThought ? '隐藏 DeepSeek 原始思考' : '查看 DeepSeek 原始思考' }}
            </button>
          </div>

          <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 10px">
            <div
              v-for="s in result.reasoningSteps"
              :key="s.step"
              style="padding: 12px 14px; border-radius: 14px; background: rgba(255,255,255,0.72); border: 1px solid rgba(37,99,235,0.14); display: flex; flex-direction: column; gap: 6px"
            >
              <div style="display: flex; justify-content: space-between; align-items: center; gap: 6px">
                <span class="glass-tag blue">Step {{ s.step }}</span>
                <span class="cm-note-meta">{{ s.evidenceSource }}</span>
              </div>
              <strong style="font-size: 13.5px">{{ s.title }}</strong>
              <p style="margin: 0; font-size: 12.5px; color: var(--ink-secondary); line-height: 1.6">{{ s.thought }}</p>
            </div>
          </div>

          <pre v-if="showRawThought && result.rawReasoningContent" class="cm-raw-thought">{{ result.rawReasoningContent }}</pre>
        </div>

        <div class="glass-grid-2">
          <article
            v-for="ins in result.insights"
            :key="ins.title"
            class="glass-panel"
            style="padding: 16px; display: flex; flex-direction: column; gap: 8px"
          >
            <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px">
              <span class="glass-tag" :class="categoryTagClass(ins.category)">{{ ins.category }}</span>
              <span style="font-size: 11.5px; color: var(--ink-muted); font-weight: 700">置信度 {{ ins.confidence }}%</span>
            </div>
            <strong style="font-size: 14.5px; color: var(--ink-primary)">{{ ins.title }}</strong>
            <p style="margin: 0; font-size: 13px; color: var(--ink-secondary); line-height: 1.6">{{ ins.detail }}</p>
            <div style="height: 5px; border-radius: 99px; background: rgba(148,163,184,0.2)">
              <div :style="{ width: `${ins.confidence}%`, height: '100%', borderRadius: '99px', background: 'linear-gradient(90deg,#2563eb,#06b6d4)' }" />
            </div>
            <span class="cm-note-meta">依据：{{ ins.evidence }}</span>
          </article>
        </div>
      </section>

      <!-- Tab 2: Interactive Knowledge Graph -->
      <section v-else-if="activeTab === 'graph'" class="glass-panel" style="padding: 18px; display: flex; flex-direction: column; gap: 14px">
        <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px">
          <div>
            <strong style="font-size: 15px">跨界知识与高德空间关联图谱</strong>
            <span class="cm-note-meta" style="margin-left: 8px">点击任意节点查看详情、高亮关联链路或跳转地图实景</span>
          </div>
          <div style="display: flex; gap: 6px; flex-wrap: wrap">
            <span v-for="(meta, t) in NODE_META" :key="t" style="display: inline-flex; align-items: center; gap: 4px; font-size: 11.5px; color: var(--ink-secondary)">
              <i :style="{ width: '10px', height: '10px', borderRadius: '50%', background: meta.stroke, display: 'inline-block' }" />
              {{ meta.label }}
            </span>
          </div>
        </div>

        <div class="cm-graph-grid">
          <div class="cm-graph-canvas-wrap">
            <svg viewBox="0 0 840 460" style="width: 100%; height: auto; display: block">
              <defs>
                <radialGradient id="cmGraphBg" cx="50%" cy="50%" r="60%">
                  <stop offset="0%" stop-color="rgba(59,130,246,0.09)" />
                  <stop offset="100%" stop-color="rgba(255,255,255,0)" />
                </radialGradient>
              </defs>
              <rect x="0" y="0" width="840" height="460" fill="url(#cmGraphBg)" rx="16" />

              <!-- Edges -->
              <g v-for="e in graphLayout.edges" :key="e.key">
                <line
                  :x1="e.x1"
                  :y1="e.y1"
                  :x2="e.x2"
                  :y2="e.y2"
                  :stroke="isEdgeActive(e.source, e.target) ? '#2563eb' : 'rgba(100,116,139,0.28)'"
                  :stroke-width="isEdgeActive(e.source, e.target) ? 2.4 : 1.3"
                />
                <text
                  v-if="isEdgeActive(e.source, e.target)"
                  :x="e.mx"
                  :y="e.my - 4"
                  text-anchor="middle"
                  font-size="10"
                  fill="#1d4ed8"
                  font-weight="600"
                >
                  {{ e.relation }}
                </text>
              </g>

              <!-- Nodes -->
              <g
                v-for="n in graphLayout.nodes"
                :key="n.id"
                style="cursor: pointer"
                @click="selectedNodeId = n.id"
              >
                <circle
                  :cx="n.x"
                  :cy="n.y"
                  :r="selectedNodeId === n.id ? n.r + 4 : n.r"
                  :fill="NODE_META[n.type].fill"
                  :stroke="selectedNodeId === n.id ? '#0f172a' : NODE_META[n.type].stroke"
                  :stroke-width="selectedNodeId === n.id ? 2.6 : 1.8"
                />
                <text
                  v-if="n.type === 'query'"
                  :x="n.x"
                  :y="n.y + 4"
                  text-anchor="middle"
                  font-size="11"
                  font-weight="800"
                  :fill="NODE_META[n.type].text"
                >
                  核心提问
                </text>
                <g v-else>
                  <circle :cx="n.x" :cy="n.y" :r="6" :fill="NODE_META[n.type].stroke" opacity="0.88" />
                </g>
                <rect
                  :x="n.x - Math.min(110, Math.max(54, Math.min(n.label.length, 9) * 11 + 16)) / 2"
                  :y="n.type === 'query' ? n.y + n.r + 5 : n.y + n.r - 12"
                  :width="Math.min(110, Math.max(54, Math.min(n.label.length, 9) * 11 + 16))"
                  height="21"
                  rx="10"
                  :fill="selectedNodeId === n.id ? '#0f172a' : 'rgba(255,255,255,0.94)'"
                  :stroke="selectedNodeId === n.id ? '#0f172a' : NODE_META[n.type].stroke"
                  stroke-width="1.2"
                />
                <text
                  :x="n.x"
                  :y="n.type === 'query' ? n.y + n.r + 19 : n.y + n.r + 2"
                  text-anchor="middle"
                  font-size="10.2"
                  font-weight="700"
                  :fill="selectedNodeId === n.id ? '#ffffff' : '#0f172a'"
                >
                  {{ n.label.length > 9 ? n.label.slice(0, 8) + '…' : n.label }}
                </text>
              </g>
            </svg>
          </div>

          <aside v-if="selectedNode" class="glass-panel" style="padding: 16px; display: flex; flex-direction: column; gap: 10px; align-self: stretch">
            <div style="display: flex; gap: 6px; align-items: center">
              <span class="glass-tag blue">{{ NODE_META[selectedNode.type].label }}</span>
              <span class="cm-note-meta">权重 {{ selectedNode.weight }}</span>
            </div>
            <strong style="font-size: 16px; color: var(--ink-primary)">{{ selectedNode.label }}</strong>
            <p style="margin: 0; font-size: 13px; color: var(--ink-secondary); line-height: 1.65">{{ selectedNode.detail || '暂无补充描述' }}</p>

            <div style="display: flex; flex-direction: column; gap: 6px; margin-top: auto">
              <button
                v-if="typeof selectedNode.lng === 'number' && typeof selectedNode.lat === 'number'"
                type="button"
                class="glass-btn-primary"
                style="font-size: 12.5px"
                @click="jumpNodeToMap(selectedNode)"
              >
                在高德地图定位该点 →
              </button>
              <a
                v-if="selectedNode.url"
                :href="selectedNode.url"
                target="_blank"
                rel="noopener noreferrer"
                class="glass-btn-secondary"
                style="font-size: 12.5px; text-align: center; text-decoration: none"
              >
                打开外部原文链接 ↗
              </a>
              <button
                type="button"
                class="glass-btn-secondary"
                style="font-size: 12.5px"
                @click="runSearch(`${result.city} ${selectedNode.label} 深度机会与切入点`)"
              >
                以此节点继续追问推理
              </button>
            </div>
          </aside>
        </div>
      </section>

      <!-- Tab 3: Multi-Dimensional SVG Analytics Charts -->
      <section v-else-if="activeTab === 'charts'" class="glass-grid-2">
        <!-- Blind Spot Radar Chart -->
        <div class="glass-panel" style="padding: 18px; display: flex; flex-direction: column; gap: 10px">
          <strong style="font-size: 14.5px">六维领域盲区机会雷达（外圈机会越强）</strong>
          <svg v-if="radarGeometry" viewBox="0 0 360 310" style="width: 100%; max-width: 380px; margin: 0 auto; display: block">
            <polygon
              v-for="(pts, i) in radarGeometry.rings"
              :key="i"
              :points="pts"
              fill="none"
              stroke="rgba(100,116,139,0.22)"
              stroke-width="1"
            />
            <g v-for="(a, i) in radarGeometry.axes" :key="i">
              <line
                :x1="radarGeometry.cx"
                :y1="radarGeometry.cy"
                :x2="a.end.x"
                :y2="a.end.y"
                stroke="rgba(100,116,139,0.25)"
                stroke-width="1"
              />
              <text
                :x="a.lbl.x"
                :y="a.lbl.y"
                text-anchor="middle"
                font-size="10.5"
                font-weight="600"
                fill="#334155"
              >
                {{ a.item.name.split(/[与及和·/]/)[0].slice(0, 6) }} ({{ a.item.blindSpotScore }})
              </text>
            </g>
            <polygon
              :points="radarGeometry.polygon"
              fill="rgba(37,99,235,0.2)"
              stroke="#2563eb"
              stroke-width="2.2"
            />
            <circle
              v-for="(a, i) in radarGeometry.axes"
              :key="'d-' + i"
              :cx="a.dot.x"
              :cy="a.dot.y"
              r="4"
              fill="#db2777"
              stroke="#ffffff"
              stroke-width="1.5"
            />
          </svg>
        </div>

        <!-- Ecosystem Breakdown -->
        <div class="glass-panel" style="padding: 18px; display: flex; flex-direction: column; gap: 12px">
          <strong style="font-size: 14.5px">商圈空间生态配比（高德 POI 聚合）</strong>
          <div style="display: flex; height: 18px; border-radius: 99px; overflow: hidden; background: rgba(148,163,184,0.18)">
            <div
              v-for="(item, idx) in result.charts.ecosystem"
              :key="item.label"
              :style="{
                width: `${(item.count / ecosystemTotal) * 100}%`,
                background: ecoColors[idx % ecoColors.length],
              }"
              :title="`${item.label}: ${item.count}`"
            />
          </div>
          <div style="display: flex; flex-direction: column; gap: 10px">
            <div v-for="(item, idx) in result.charts.ecosystem" :key="item.label" style="display: flex; flex-direction: column; gap: 3px">
              <div style="display: flex; justify-content: space-between; font-size: 12.5px">
                <span style="display: inline-flex; align-items: center; gap: 6px; font-weight: 600">
                  <i :style="{ width: '10px', height: '10px', borderRadius: '3px', background: ecoColors[idx % ecoColors.length], display: 'inline-block' }" />
                  {{ item.label }}
                </span>
                <span class="cm-note-meta">{{ item.count }} 处（{{ Math.round((item.count / ecosystemTotal) * 100) }}%）</span>
              </div>
              <span class="cm-note-meta">{{ item.role }}</span>
            </div>
          </div>
        </div>

        <!-- Price Bands -->
        <div class="glass-panel" style="padding: 18px; display: flex; flex-direction: column; gap: 10px">
          <strong style="font-size: 14.5px">客单价带供给分布（稀缺区间代表机会）</strong>
          <div v-for="b in result.charts.priceBands" :key="b.band" style="display: flex; flex-direction: column; gap: 3px">
            <div style="display: flex; justify-content: space-between; font-size: 12.5px">
              <span>{{ b.band }}</span>
              <span class="cm-note-meta">{{ b.count }} 家（{{ b.pct }}%）</span>
            </div>
            <div style="height: 9px; border-radius: 99px; background: rgba(148,163,184,0.2)">
              <div :style="{ width: `${Math.max(b.count ? 4 : 0, b.pct)}%`, height: '100%', borderRadius: '99px', background: 'linear-gradient(90deg,#059669,#34d399)' }" />
            </div>
          </div>
        </div>

        <!-- Rating Histogram -->
        <div class="glass-panel" style="padding: 18px; display: flex; flex-direction: column; gap: 10px">
          <strong style="font-size: 14.5px">同类点位口碑层级分布</strong>
          <div v-for="r in result.charts.ratingBuckets" :key="r.bucket" style="display: flex; flex-direction: column; gap: 3px">
            <div style="display: flex; justify-content: space-between; font-size: 12.5px">
              <span>{{ r.bucket }}</span>
              <span class="cm-note-meta">{{ r.count }} 家</span>
            </div>
            <div style="height: 9px; border-radius: 99px; background: rgba(148,163,184,0.2)">
              <div :style="{ width: `${Math.round((r.count / maxRatingCount) * 100)}%`, height: '100%', borderRadius: '99px', background: 'linear-gradient(90deg,#f59e0b,#f97316)' }" />
            </div>
          </div>
        </div>
      </section>

      <!-- Tab 4: Unexplored Domains & Personal Value Action Plan -->
      <section v-else-if="activeTab === 'domains'" style="display: flex; flex-direction: column; gap: 16px">
        <div class="glass-panel" style="padding: 18px; display: flex; flex-direction: column; gap: 12px">
          <strong style="font-size: 15px">挖掘出的未知新领域与信息差</strong>
          <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 12px">
            <article
              v-for="d in result.unexploredDomains"
              :key="d.name"
              style="padding: 14px; border-radius: 14px; background: rgba(255,255,255,0.74); border: 1px solid rgba(219,39,119,0.18); display: flex; flex-direction: column; gap: 7px"
            >
              <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px">
                <strong style="font-size: 14.5px; color: #9d174d">{{ d.name }}</strong>
                <span class="glass-tag" :class="d.difficulty === '低' ? 'green' : d.difficulty === '高' ? 'rose' : 'amber'">切入难度：{{ d.difficulty }}</span>
              </div>
              <p style="margin: 0; font-size: 12.5px; color: var(--ink-secondary); line-height: 1.6"><strong>为什么存在信息差：</strong>{{ d.whyNew }}</p>
              <p style="margin: 0; font-size: 12.5px; color: var(--ink-secondary); line-height: 1.6"><strong>建议切入路径：</strong>{{ d.entryPath }}</p>
              <p style="margin: 0; font-size: 12.5px; color: #047857; line-height: 1.6"><strong>个人价值潜力：</strong>{{ d.valuePotential }}</p>
              <div v-if="d.relatedPoiNames.length" style="display: flex; gap: 5px; flex-wrap: wrap">
                <span v-for="pn in d.relatedPoiNames" :key="pn" class="glass-tag blue">{{ pn }}</span>
              </div>
            </article>
          </div>
        </div>

        <div class="glass-panel" style="padding: 18px; display: flex; flex-direction: column; gap: 12px">
          <strong style="font-size: 15px">个人价值落地行动路径</strong>
          <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(250px, 1fr)); gap: 12px">
            <div
              v-for="a in result.actionPlan"
              :key="a.step"
              style="padding: 14px; border-radius: 14px; background: rgba(255,255,255,0.74); border-left: 4px solid #2563eb; display: flex; flex-direction: column; gap: 6px"
            >
              <div style="display: flex; justify-content: space-between; align-items: center">
                <span class="glass-tag blue">{{ a.horizon }}</span>
                <span class="cm-note-meta">Step {{ a.step }}</span>
              </div>
              <strong style="font-size: 13.5px">{{ a.action }}</strong>
              <span style="font-size: 12.5px; color: var(--ink-secondary)">预期收获：{{ a.expectedOutcome }}</span>
              <span style="font-size: 12px; color: #059669; font-weight: 600">验收指标：{{ a.metric }}</span>
            </div>
          </div>
        </div>
      </section>

      <!-- Tab 5: Grounded Sources (Amap POIs + Intel + Activities) -->
      <section v-else-if="activeTab === 'sources'" class="glass-grid-2">
        <div class="glass-panel" style="padding: 16px; display: flex; flex-direction: column; gap: 10px">
          <div style="display: flex; justify-content: space-between; align-items: center">
            <strong style="font-size: 14.5px">高德真实空间点位 ({{ result.sources.pois.length }})</strong>
            <span class="glass-tag green">来源：{{ result.sources.amapSource === 'amap' ? '高德实时API' : '本地空间库' }}</span>
          </div>
          <div style="display: flex; flex-direction: column; gap: 8px; max-height: 440px; overflow-y: auto">
            <div
              v-for="p in result.sources.pois"
              :key="p.id"
              style="padding: 10px 12px; border-radius: 12px; background: rgba(255,255,255,0.72); display: flex; justify-content: space-between; gap: 10px; align-items: flex-start"
            >
              <div style="display: flex; flex-direction: column; gap: 3px">
                <strong style="font-size: 13.5px">{{ p.name }}</strong>
                <span class="cm-note-meta">{{ p.domainLabel }} · 评分 {{ p.rating }} · 人均 {{ p.cost ? `¥${p.cost}` : '未知' }}</span>
                <span class="cm-note-meta">{{ p.address }}</span>
              </div>
              <button
                type="button"
                class="glass-btn-secondary"
                style="font-size: 11.5px; padding: 5px 9px; white-space: nowrap"
                @click="emit('openOnMap', { city: result.city, placeName: p.name, lng: p.lng, lat: p.lat })"
              >
                定位
              </button>
            </div>
          </div>
        </div>

        <div class="glass-panel" style="padding: 16px; display: flex; flex-direction: column; gap: 10px">
          <strong style="font-size: 14.5px">关联破界情报与同城活动</strong>
          <div style="display: flex; flex-direction: column; gap: 8px; max-height: 440px; overflow-y: auto">
            <div
              v-for="it in result.sources.intel"
              :key="it.id"
              style="padding: 10px 12px; border-radius: 12px; background: rgba(255,255,255,0.72); display: flex; flex-direction: column; gap: 4px"
            >
              <div style="display: flex; justify-content: space-between; gap: 8px; align-items: center">
                <span class="glass-tag amber">{{ it.city }}</span>
                <a :href="it.url" target="_blank" rel="noopener noreferrer" style="font-size: 11.5px; color: #2563eb; text-decoration: none; font-weight: 600">原文 ↗</a>
              </div>
              <strong style="font-size: 13px">{{ it.title }}</strong>
              <span class="cm-note-meta">{{ it.highlight }}</span>
            </div>
            <div
              v-for="act in result.sources.activities"
              :key="'act-' + act.id"
              style="padding: 10px 12px; border-radius: 12px; background: rgba(236,253,245,0.68); display: flex; justify-content: space-between; align-items: center; gap: 8px"
            >
              <div>
                <strong style="font-size: 13px">{{ act.title }}</strong>
                <div class="cm-note-meta">{{ act.category }} · {{ act.placeName }}</div>
              </div>
              <span class="glass-tag green">{{ act.memberCount }}/{{ act.maxParticipants }}</span>
            </div>
          </div>
        </div>
      </section>

      <!-- Follow-up Exploration Loop -->
      <section class="glass-panel" style="padding: 16px; display: flex; flex-direction: column; gap: 10px">
        <strong style="font-size: 13.5px; color: var(--ink-primary)">继续顺藤摸瓜 · 推荐追问</strong>
        <div style="display: flex; gap: 8px; flex-wrap: wrap">
          <button
            v-for="fq in result.followUpQueries"
            :key="fq"
            type="button"
            class="glass-btn-secondary"
            style="font-size: 12.5px; text-align: left"
            @click="runSearch(fq)"
          >
            {{ fq }} →
          </button>
        </div>
      </section>
    </template>

    <!-- Empty Landing State -->
    <section v-else class="glass-grid-3">
      <div class="glass-panel" style="padding: 20px; display: flex; flex-direction: column; gap: 8px">
        <span class="glass-tag blue" style="align-self: flex-start">多源数据底座</span>
        <strong style="font-size: 15px">高德实时空间 × 全网破界情报</strong>
        <p style="margin: 0; font-size: 13px; color: var(--ink-secondary); line-height: 1.65">
          自动聚合真实 POI、商圈办公/住宅/轨交密度、价格带与盲区机会雷达，并联动实况天气与同城真实活动，拒绝凭空编造。
        </p>
      </div>
      <div class="glass-panel" style="padding: 20px; display: flex; flex-direction: column; gap: 8px">
        <span class="glass-tag pink" style="align-self: flex-start">深度思考大脑</span>
        <strong style="font-size: 15px">DeepSeek 思维链透明推演</strong>
        <p style="margin: 0; font-size: 13px; color: var(--ink-secondary); line-height: 1.65">
          支持极速推理与深度思辨双模式切换，完整展开结构化推理步骤与原始思考轨迹，帮你看清结论背后的逻辑链。
        </p>
      </div>
      <div class="glass-panel" style="padding: 20px; display: flex; flex-direction: column; gap: 8px">
        <span class="glass-tag green" style="align-self: flex-start">可视化与落地</span>
        <strong style="font-size: 15px">交互知识图谱 × 个人价值转化</strong>
        <p style="margin: 0; font-size: 13px; color: var(--ink-secondary); line-height: 1.65">
          点击图谱节点即可联动定位高德地图或继续追问，同时输出雷达图、分布直方图与分阶段行动清单，把信息差真正变成行动。
        </p>
      </div>
    </section>
  </main>
</template>

<style scoped>
.cm-reason-hero {
  padding: 22px;
  border-radius: 22px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.cm-reason-searchbar {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
  align-items: center;
  padding: 8px 10px;
  border-radius: 16px;
  background: rgba(255, 255, 255, 0.86);
  border: 1px solid rgba(37, 99, 235, 0.24);
  box-shadow: 0 8px 28px rgba(37, 99, 235, 0.08);
}

.cm-reason-input-wrap {
  flex: 1 1 320px;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 0 6px;
}

.cm-reason-input {
  width: 100%;
  border: none;
  background: transparent;
  outline: none;
  font-size: 14.5px;
  color: var(--ink-primary);
  padding: 8px 0;
}

.cm-reason-controls {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  align-items: center;
}

.cm-mode-toggle {
  display: inline-flex;
  padding: 3px;
  border-radius: 10px;
  background: rgba(148, 163, 184, 0.18);
  gap: 2px;
}

.cm-mode-toggle button {
  border: none;
  background: transparent;
  padding: 6px 10px;
  border-radius: 8px;
  font-size: 12px;
  font-weight: 600;
  color: var(--ink-secondary);
  cursor: pointer;
}

.cm-mode-toggle button.active {
  background: #ffffff;
  color: #1d4ed8;
  box-shadow: 0 2px 8px rgba(15, 23, 42, 0.08);
}

.cm-brain-pulse {
  width: 56px;
  height: 56px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  background: rgba(37, 99, 235, 0.12);
  animation: cm-spin 2.2s linear infinite;
}

@keyframes cm-spin {
  to {
    transform: rotate(360deg);
  }
}

.cm-stage-list {
  display: flex;
  gap: 12px;
  flex-wrap: wrap;
  justify-content: center;
}

.cm-stage-item {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: var(--ink-muted);
  padding: 6px 12px;
  border-radius: 99px;
  background: rgba(255, 255, 255, 0.65);
}

.cm-stage-item.active {
  color: #1d4ed8;
  font-weight: 700;
  background: rgba(239, 246, 255, 0.92);
}

.cm-stage-item.done {
  color: #059669;
  background: rgba(236, 253, 245, 0.85);
}

.cm-stage-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: currentColor;
}

.cm-raw-thought {
  margin: 0;
  padding: 12px 14px;
  border-radius: 12px;
  background: rgba(15, 23, 42, 0.9);
  color: #e2e8f0;
  font-size: 12px;
  line-height: 1.65;
  white-space: pre-wrap;
  max-height: 280px;
  overflow-y: auto;
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
}

.cm-graph-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.8fr) minmax(250px, 0.9fr);
  gap: 14px;
  align-items: start;
}

.cm-graph-canvas-wrap {
  border-radius: 16px;
  background: rgba(255, 255, 255, 0.72);
  border: 1px solid rgba(148, 163, 184, 0.22);
  overflow: hidden;
}

@media (max-width: 860px) {
  .cm-graph-grid {
    grid-template-columns: 1fr;
  }
}
</style>
