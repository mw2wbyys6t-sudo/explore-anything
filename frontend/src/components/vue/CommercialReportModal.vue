<script setup lang="ts">
import { Motion } from 'motion-v';
import { computed, ref, watch } from 'vue';
import { v1Api, type WebSearchResultItem } from '../../api/v1';
import type { CityMateRoute } from './CityMateHeader.vue';
import QianyuDeepPanel from './QianyuDeepPanel.vue';

const props = defineProps<{
  open: boolean;
  city: string;
  keyword?: string;
  initialTab?: 'spatial' | 'roi' | 'deep' | 'business';
  focusPoi?: { poiId?: string; name?: string; lng?: number; lat?: number } | null;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'navigate', r: CityMateRoute): void;
  (e: 'locateOnMap', loc: { city: string; placeName?: string; lng: number; lat: number }): void;
  (e: 'drawIsochrone', payload: { label: string; geojson: Record<string, unknown>; lng?: number; lat?: number }): void;
  (e: 'cityChange', city: string): void;
}>();

const activeTab = ref<'spatial' | 'roi' | 'deep' | 'business'>(props.initialTab || 'spatial');
const analysisCity = ref(props.city);
const analysisKeyword = ref(props.keyword || '咖啡');
const radius = ref(3000);
const loading = ref(false);
const buzzLoading = ref(false);
const statusMsg = ref('');

type CompReport = Awaited<ReturnType<typeof v1Api.comprehensiveAnalysis>>['report'] & {
  amapCapabilities?: string[];
  commercial: Awaited<ReturnType<typeof v1Api.comprehensiveAnalysis>>['report']['commercial'] & {
    opportunityGrade?: string;
    recommendedPriceBand?: string;
  };
};
type BizSnapshot = Awaited<ReturnType<typeof v1Api.getBusinessSnapshot>>;

const report = ref<CompReport | null>(null);
const biz = ref<BizSnapshot | null>(null);
const liveBuzz = ref<WebSearchResultItem[]>([]);

// Interactive Single-Store ROI Simulator
const roiInputs = ref({
  avgTicket: 42,
  dailyOrders: 85,
  grossMarginPct: 68,
  monthlyRent: 24000,
  monthlyStaff: 22000,
  setupCost: 220000,
  promoSpend: 1500,
});

const CITIES = ['杭州', '上海', '成都', '北京', '广州', '深圳'];

const ecosystemItems = computed(() => {
  if (!report.value) return [];
  const c = report.value.commercial;
  const total = Math.max(1, c.officeCount + c.residentialCount + c.transitCount + c.competitorCount);
  return [
    { label: '写字楼/办公', count: c.officeCount, pct: Math.round((c.officeCount / total) * 100), color: '#2563eb' },
    { label: '住宅社区', count: c.residentialCount, pct: Math.round((c.residentialCount / total) * 100), color: '#10b981' },
    { label: '交通枢纽', count: c.transitCount, pct: Math.round((c.transitCount / total) * 100), color: '#8b5cf6' },
    { label: '同类竞品', count: c.competitorCount, pct: Math.round((c.competitorCount / total) * 100), color: '#f59e0b' },
  ];
});

function computeScenario(orderMultiplier: number, label: string) {
  const competition = report.value?.commercial.competitionIndex ?? 52;
  const competitionFactor = Math.max(0.72, Math.min(1.18, 1.15 - competition / 220));
  const effDailyOrders = Math.round(roiInputs.value.dailyOrders * competitionFactor * orderMultiplier);
  const monthlyRevenue = effDailyOrders * roiInputs.value.avgTicket * 30;
  const grossProfit = Math.round(monthlyRevenue * (roiInputs.value.grossMarginPct / 100));
  const fixedCost = roiInputs.value.monthlyRent + roiInputs.value.monthlyStaff + roiInputs.value.promoSpend;
  const netProfit = grossProfit - fixedCost;
  const unitGross = Math.max(1, roiInputs.value.avgTicket * (roiInputs.value.grossMarginPct / 100));
  const breakEvenOrders = Math.ceil(fixedCost / 30 / unitGross);
  const paybackMonths = netProfit > 0 ? `${(roiInputs.value.setupCost / netProfit).toFixed(1)} 个月` : '暂未回本';
  const riskLevel =
    netProfit <= 0 ? '高风险' : competition > 72 ? '中高竞争' : '稳健可行';
  return { label, competition, competitionFactor: Number(competitionFactor.toFixed(2)), effDailyOrders, monthlyRevenue, grossProfit, fixedCost, netProfit, breakEvenOrders, paybackMonths, riskLevel };
}

const roiResult = computed(() => {
  const base = computeScenario(1, '基准情景');
  return {
    ...base,
    paybackMonths: base.netProfit > 0 ? (roiInputs.value.setupCost / base.netProfit).toFixed(1) : '需调整参数',
    riskLevel: base.netProfit <= 0 ? '高风险（低于盈亏线）' : base.competition > 72 ? '中高竞争（建议差异化定位）' : '稳健可行',
  };
});

const roiScenarios = computed(() => [
  computeScenario(0.75, '保守 (-25%)'),
  computeScenario(1.0, '基准情景'),
  computeScenario(1.25, '乐观 (+25%)'),
]);

async function loadAll() {
  loading.value = true;
  buzzLoading.value = true;
  statusMsg.value = '';
  try {
    const [r, b] = await Promise.all([
      v1Api.comprehensiveAnalysis({
        city: analysisCity.value,
        keyword: analysisKeyword.value,
        radius: radius.value,
      }),
      v1Api.getBusinessSnapshot(),
    ]);
    report.value = r.report;
    biz.value = b;
  } catch (err) {
    statusMsg.value = err instanceof Error ? err.message : '分析报告加载失败';
  } finally {
    loading.value = false;
  }
  // Load live multi-platform buzz in parallel without blocking spatial metrics
  try {
    const buzz = await v1Api.runWebSearch({
      query: `${analysisCity.value} ${analysisKeyword.value}`,
      city: analysisCity.value,
      sources: ['bilibili_video', 'wechat_articles', 'live_news'],
      limit: 6,
    });
    liveBuzz.value = buzz.search.items;
  } catch {
    liveBuzz.value = [];
  } finally {
    buzzLoading.value = false;
  }
}

function buildMarkdownReport(): string {
  const r = report.value;
  const b = biz.value;
  const roi = roiResult.value;
  const lines = [
    `# 栖境 · 商业选址与收益评估报告`,
    ``,
    `- 生成时间：${new Date().toLocaleString('zh-CN')}`,
    `- 分析范围：${analysisCity.value} · 业态「${analysisKeyword.value}」· 半径 ${(radius.value / 1000).toFixed(1)} km`,
    ``,
    `## 一、核心结论`,
    r ? r.executiveConclusion : '暂未加载空间报告',
    ``,
    `## 二、量化选址指标`,
    r
      ? [
          `- 综合选址分：${r.commercial.overallScore}/100（${(r.commercial as { opportunityGrade?: string }).opportunityGrade || '良好'}）`,
          `- 区域机会分：${r.radar.blindSpotScore}/100（首选方向：${r.radar.topOpportunityDomain}）`,
          `- 客群活力与可达：${r.commercial.transitScore}/100（含公交地铁点 ${r.commercial.transitCount} 处）`,
          `- 竞争饱和度：${r.commercial.competitionIndex}%（同类竞品 ${r.commercial.competitorCount} 家）`,
          `- 商圈生态：办公 ${r.commercial.officeCount} / 住宅 ${r.commercial.residentialCount} / 交通 ${r.commercial.transitCount} / 竞品 ${r.commercial.competitorCount}`,
          `- 天气适配：${r.weather.text} ${r.weather.temperature}°（${r.weather.outdoorSuitability}）`,
        ].join('\n')
      : '- 无',
    ``,
    `## 三、不同客流下的收益测算（竞争系数 ${roi.competitionFactor}x）`,
    `| 情景 | 有效日单量 | 预估月营收 | 预估月净利润 | 预计回本 | 风险评级 |`,
    `| --- | ---: | ---: | ---: | --- | --- |`,
    ...roiScenarios.value.map(
      (s) => `| ${s.label} | ${s.effDailyOrders} 单 | ¥${s.monthlyRevenue.toLocaleString()} | ¥${s.netProfit.toLocaleString()} | ${s.paybackMonths} | ${s.riskLevel} |`,
    ),
    `- 盈亏平衡线：${roi.breakEvenOrders} 单/日 · 固定月成本：¥${roi.fixedCost.toLocaleString()}`,
    ``,
    `## 四、近期公开讨论与参考`,
    ...(liveBuzz.value.length
      ? liveBuzz.value.map((w) => `- [${w.sourceLabel}] [${w.title}](${w.url})${w.metrics ? `（${w.metrics}）` : ''}`)
      : ['- 暂无公开参考']),
    ``,
    `## 五、平台运营记录`,
    b
      ? [
          `- 实际记录：注册用户 ${b.metrics.userCount} · 活动 ${b.metrics.activityCount} · 商家 ${b.metrics.merchantCount} · 优惠券领取 ${b.metrics.couponClaimed}/${b.metrics.couponTotal}`,
          `- 动态与收录：动态 ${b.metrics.intelCount} 条 · 索引 ${b.metrics.webIndexCount ?? 0} 条 · 探索 ${b.metrics.reasoningCount ?? 0} 次`,
          `- 估算参考（非实收财务数据）：预估月曝光 ${b.metrics.estimatedExposure.toLocaleString()} 次 · 估算撬动交易额 ¥${b.metrics.estimatedGmv.toLocaleString()}`,
        ].join('\n')
      : '- 无',
  ];
  return lines.join('\n');
}

async function copyMarkdown() {
  try {
    await navigator.clipboard.writeText(buildMarkdownReport());
    statusMsg.value = '已复制 Markdown 商业分析报告到剪贴板';
  } catch {
    statusMsg.value = '复制失败，请使用下载 Markdown 按钮';
  }
}

function downloadMarkdown() {
  const blob = new Blob([buildMarkdownReport()], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `栖境_${analysisCity.value}_${analysisKeyword.value}_商业分析报告.md`;
  a.click();
  URL.revokeObjectURL(url);
  statusMsg.value = '已导出 .md 分析报告';
}

function printReport() {
  window.print();
}

watch(
  () => [props.open, props.city, props.keyword, props.initialTab] as const,
  ([isOpen, nextCity, nextKw, nextTab]) => {
    if (isOpen) {
      analysisCity.value = nextCity;
      if (nextKw) analysisKeyword.value = nextKw;
      if (nextTab) activeTab.value = nextTab;
      void loadAll();
    }
  }
);
</script>

<template>
  <div v-if="open" class="glass-modal-backdrop" style="z-index: 1150; padding: 16px" @click="emit('close')">
    <Motion
      as="section"
      :initial="{ opacity: 0, scale: 0.96, y: 12 }"
      :animate="{ opacity: 1, scale: 1, y: 0 }"
      :transition="{ type: 'spring', stiffness: 360, damping: 28 }"
      class="glass-panel-strong"
      role="dialog"
      aria-modal="true"
      aria-label="空间商业洞察与决策报告"
      style="width: min(1060px, 96vw); max-height: 92vh; overflow-y: auto; border-radius: 22px; padding: 22px; display: flex; flex-direction: column; gap: 14px"
      @click.stop
    >
      <!-- Header -->
      <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; flex-wrap: wrap">
        <div>
          <div style="display: flex; gap: 6px; flex-wrap: wrap; margin-bottom: 6px">
            <span class="glass-tag blue">城市选址评估</span>
            <span class="glass-tag green">经营分析</span>
          </div>
          <h3 style="margin: 0; font-size: 21px; font-weight: 800">
            {{ analysisCity }}「{{ analysisKeyword }}」选址与收益评估
          </h3>
          <p style="margin: 4px 0 0; font-size: 12.5px; color: var(--ink-muted)">
            结合周边业态、可达范围与收益测算，帮你做更稳妥的选址判断
          </p>
        </div>
        <div style="display: flex; gap: 6px; flex-wrap: wrap">
          <button type="button" class="glass-btn-secondary" style="font-size: 12px; padding: 6px 10px" @click="copyMarkdown">复制报告</button>
          <button type="button" class="glass-btn-secondary" style="font-size: 12px; padding: 6px 10px" @click="downloadMarkdown">下载 .md</button>
          <button type="button" class="glass-btn-secondary" style="font-size: 12px; padding: 6px 10px" @click="printReport">打印/PDF</button>
          <button type="button" class="glass-btn-primary" style="font-size: 12px; padding: 6px 12px" @click="emit('close')">关闭</button>
        </div>
      </div>

      <!-- Filter Bar -->
      <form class="glass-panel" style="padding: 10px 14px; display: flex; gap: 8px; flex-wrap: wrap; align-items: center" @submit.prevent="loadAll">
        <select v-model="analysisCity" class="glass-select" style="width: 110px">
          <option v-for="c in CITIES" :key="c" :value="c">{{ c }}</option>
        </select>
        <input v-model="analysisKeyword" class="glass-input" style="width: 160px" placeholder="业态关键词，如咖啡" />
        <select v-model.number="radius" class="glass-select" style="width: 130px">
          <option :value="1000">1 km 核心圈</option>
          <option :value="3000">3 km 商圈</option>
          <option :value="5000">5 km 辐射圈</option>
        </select>
        <button type="submit" class="glass-btn-primary" style="padding: 6px 14px; font-size: 12.5px" :disabled="loading">
          {{ loading ? '正在计算…' : '重新生成报告' }}
        </button>
        <span v-if="statusMsg" style="font-size: 12px; color: #047857; font-weight: 600">{{ statusMsg }}</span>
      </form>

      <!-- Tabs -->
      <div style="display: inline-flex; gap: 4px; padding: 4px; border-radius: 999px; background: rgba(241, 245, 249, 0.9); border: 1px solid rgba(148, 163, 184, 0.28); align-self: flex-start; flex-wrap: wrap">
        <button
          v-for="rt in ([
            { id: 'spatial', label: '空间选址与生态' },
            { id: 'roi', label: '单店 ROI 测算' },
            { id: 'deep', label: '商圈与客群' },
            { id: 'business', label: '商业闭环与方案' },
          ] as const)"
          :key="rt.id"
          type="button"
          class="cm-motion-tab-btn"
          style="padding: 6px 14px; border-radius: 999px; font-size: 12.5px; font-weight: 700"
          :style="{ color: activeTab === rt.id ? '#fff' : 'var(--ink-secondary)' }"
          @click="activeTab = rt.id"
        >
          <Motion
            v-if="activeTab === rt.id"
            as="span"
            layout-id="report-active-pill"
            class="cm-motion-tab-bg"
            :transition="{ type: 'spring', stiffness: 430, damping: 32 }"
          />
          <span style="position: relative; z-index: 1">{{ rt.label }}</span>
        </button>
      </div>

      <!-- Tab 1: Spatial Depth -->
      <template v-if="activeTab === 'spatial' && report">
        <div class="glass-grid-4">
          <div class="glass-panel" style="padding: 14px"><span class="cm-note-meta">综合选址分</span><strong style="display:block;font-size:24px;color:#2563eb">{{ report.commercial.overallScore }}</strong><span class="cm-note-meta">{{ report.commercial.summary }}</span></div>
          <div class="glass-panel" style="padding: 14px"><span class="cm-note-meta">盲区机会分</span><strong style="display:block;font-size:24px;color:#ec4899">{{ report.radar.blindSpotScore }}</strong><span class="cm-note-meta">蓝海：{{ report.radar.topOpportunityDomain }}</span></div>
          <div class="glass-panel" style="padding: 14px"><span class="cm-note-meta">客群活力与可达</span><strong style="display:block;font-size:24px;color:#059669">{{ report.commercial.transitScore }}</strong><span class="cm-note-meta">公交地铁点 {{ report.commercial.transitCount }} 处</span></div>
          <div class="glass-panel" style="padding: 14px"><span class="cm-note-meta">竞争饱和度</span><strong style="display:block;font-size:24px;color:#d97706">{{ report.commercial.competitionIndex }}%</strong><span class="cm-note-meta">同类竞品 {{ report.commercial.competitorCount }} 家</span></div>
        </div>

        <div class="glass-panel" style="padding: 14px; background: rgba(239,246,255,0.78); font-size: 13px; line-height: 1.65">
          <strong>执行摘要：</strong>{{ report.executiveConclusion }}
        </div>

        <div class="glass-grid-2">
          <div class="glass-panel" style="padding: 16px; display: flex; flex-direction: column; gap: 8px">
            <strong style="font-size: 14px">商圈生态结构配比（实时聚合）</strong>
            <div v-for="item in ecosystemItems" :key="item.label" style="display: flex; flex-direction: column; gap: 3px">
              <div style="display: flex; justify-content: space-between; font-size: 12.5px">
                <span>{{ item.label }}</span>
                <span class="cm-note-meta">{{ item.count }} 处（{{ item.pct }}%）</span>
              </div>
              <div style="height: 8px; border-radius: 99px; background: rgba(148,163,184,0.2)">
                <div :style="{ width: `${item.pct}%`, background: item.color, height: '100%', borderRadius: '99px' }" />
              </div>
            </div>
          </div>

          <div class="glass-panel" style="padding: 16px; display: flex; flex-direction: column; gap: 8px">
            <strong style="font-size: 14px">业态蓝海机会排行（越长越值得切入）</strong>
            <div v-for="dom in report.radar.domains" :key="dom.domain" style="display: flex; flex-direction: column; gap: 3px">
              <div style="display: flex; justify-content: space-between; font-size: 12.5px">
                <span>{{ dom.label }}</span>
                <span class="cm-note-meta">机会分 {{ dom.blindSpotScore }} · {{ dom.count }} 家</span>
              </div>
              <div style="height: 7px; border-radius: 99px; background: rgba(148,163,184,0.2)">
                <div :style="{ width: `${dom.blindSpotScore}%`, height: '100%', borderRadius: '99px', background: 'linear-gradient(90deg,#2563eb,#ec4899)' }" />
              </div>
            </div>
          </div>
        </div>

        <!-- Live Multi-Platform Buzz (Bilibili / WeChat / News) -->
        <div class="glass-panel" style="padding: 16px; display: flex; flex-direction: column; gap: 10px">
          <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px">
            <strong style="font-size: 14px">全网实时舆情与内容热度（B站视频 · 公众号文章 · 实时资讯）</strong>
            <span class="glass-tag" :class="buzzLoading ? 'amber' : 'green'" style="font-size: 11px">
              {{ buzzLoading ? '正在实时拉取…' : `已命中 ${liveBuzz.length} 条真实信源` }}
            </span>
          </div>
          <div v-if="buzzLoading" class="cm-note-meta">正在并发检索「{{ analysisCity }} {{ analysisKeyword }}」相关视频、深度文章与资讯…</div>
          <div v-else-if="!liveBuzz.length" class="cm-note-meta">暂未命中实时舆情条目，可尝试更换业态关键词后重新生成报告。</div>
          <div v-else style="display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 8px">
            <a
              v-for="item in liveBuzz"
              :key="item.id"
              :href="item.url"
              target="_blank"
              rel="noopener noreferrer"
              style="padding: 10px 12px; border-radius: 12px; background: rgba(255,255,255,0.75); border: 1px solid rgba(148,163,184,0.22); text-decoration: none; display: flex; flex-direction: column; gap: 4px"
            >
              <div style="display: flex; justify-content: space-between; align-items: center; gap: 6px">
                <span class="glass-tag blue" style="font-size: 10.5px">{{ item.sourceLabel }}</span>
                <span v-if="item.metrics" class="glass-tag amber" style="font-size: 10px">{{ item.metrics }}</span>
              </div>
              <strong style="font-size: 12.8px; color: var(--ink-primary); line-height: 1.4">{{ item.title }}</strong>
            </a>
          </div>
        </div>
      </template>

      <!-- Tab 2: ROI Simulator & Stress Test -->
      <template v-else-if="activeTab === 'roi'">
        <div class="glass-grid-2">
          <div class="glass-panel" style="padding: 16px; display: grid; gap: 10px">
            <strong style="font-size: 14.5px">输入单店经营假设（联动{{ analysisCity }}竞品饱和度 {{ roiResult.competition }}%）</strong>
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px; font-size: 12px">
              <label style="display:flex;flex-direction:column;gap:4px">平均客单价（元）<input v-model.number="roiInputs.avgTicket" type="number" class="glass-input" min="1" /></label>
              <label style="display:flex;flex-direction:column;gap:4px">基准日单量<input v-model.number="roiInputs.dailyOrders" type="number" class="glass-input" min="1" /></label>
              <label style="display:flex;flex-direction:column;gap:4px">毛利率（%）<input v-model.number="roiInputs.grossMarginPct" type="number" class="glass-input" min="5" max="98" /></label>
              <label style="display:flex;flex-direction:column;gap:4px">月租金（元）<input v-model.number="roiInputs.monthlyRent" type="number" class="glass-input" min="0" /></label>
              <label style="display:flex;flex-direction:column;gap:4px">月人工成本（元）<input v-model.number="roiInputs.monthlyStaff" type="number" class="glass-input" min="0" /></label>
              <label style="display:flex;flex-direction:column;gap:4px">月推广预算（元）<input v-model.number="roiInputs.promoSpend" type="number" class="glass-input" min="0" /></label>
            </div>
            <label style="display:flex;flex-direction:column;gap:4px;font-size:12px">前期装修与设备投入（元）<input v-model.number="roiInputs.setupCost" type="number" class="glass-input" min="0" /></label>
          </div>

          <div class="glass-panel" style="padding: 16px; display: flex; flex-direction: column; gap: 10px">
            <div style="display: flex; justify-content: space-between; align-items: center">
              <strong style="font-size: 14.5px">ROI 量化测算结果</strong>
              <span class="glass-tag" :class="roiResult.netProfit > 0 ? 'green' : 'rose'">{{ roiResult.riskLevel }}</span>
            </div>
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px">
              <div style="padding: 10px; border-radius: 12px; background: rgba(255,255,255,0.68)"><div class="cm-note-meta">竞争修正有效日单</div><strong style="font-size: 18px">{{ roiResult.effDailyOrders }} 单</strong></div>
              <div style="padding: 10px; border-radius: 12px; background: rgba(255,255,255,0.68)"><div class="cm-note-meta">盈亏平衡日单量</div><strong style="font-size: 18px; color: #d97706">{{ roiResult.breakEvenOrders }} 单</strong></div>
              <div style="padding: 10px; border-radius: 12px; background: rgba(255,255,255,0.68)"><div class="cm-note-meta">预估月营收</div><strong style="font-size: 18px; color: #2563eb">¥{{ roiResult.monthlyRevenue.toLocaleString() }}</strong></div>
              <div style="padding: 10px; border-radius: 12px; background: rgba(255,255,255,0.68)"><div class="cm-note-meta">预估月净利润</div><strong :style="{ color: roiResult.netProfit > 0 ? '#059669' : '#be123c' }" style="font-size: 18px">¥{{ roiResult.netProfit.toLocaleString() }}</strong></div>
            </div>
            <div style="padding: 10px 12px; border-radius: 12px; background: rgba(239,246,255,0.75); font-size: 12.5px; line-height: 1.6">
              预计回本周期：<strong>{{ roiResult.paybackMonths }}{{ roiResult.netProfit > 0 ? ' 个月' : '' }}</strong>（修正系数 {{ roiResult.competitionFactor }}×，基于周边实时竞品饱和度动态调整）。
            </div>
          </div>
        </div>

        <div class="glass-panel" style="padding: 16px; overflow-x: auto">
          <strong style="font-size: 14px; display: block; margin-bottom: 10px">不同客流下的收益测算</strong>
          <table style="width: 100%; border-collapse: collapse; font-size: 12.5px; min-width: 520px">
            <thead>
              <tr style="text-align: left; color: var(--ink-muted); border-bottom: 1px solid rgba(148,163,184,0.28)">
                <th style="padding: 7px 6px">经营情景</th>
                <th style="padding: 7px 6px">有效日单</th>
                <th style="padding: 7px 6px">预估月营收</th>
                <th style="padding: 7px 6px">预估月净利润</th>
                <th style="padding: 7px 6px">预计回本</th>
                <th style="padding: 7px 6px">风险评级</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="s in roiScenarios"
                :key="s.label"
                style="border-bottom: 1px dashed rgba(148,163,184,0.2)"
                :style="s.label === '基准情景' ? { background: 'rgba(239,246,255,0.55)', fontWeight: '700' } : {}"
              >
                <td style="padding: 8px 6px">{{ s.label }}</td>
                <td style="padding: 8px 6px">{{ s.effDailyOrders }} 单</td>
                <td style="padding: 8px 6px">¥{{ s.monthlyRevenue.toLocaleString() }}</td>
                <td style="padding: 8px 6px" :style="{ color: s.netProfit > 0 ? '#059669' : '#be123c' }">¥{{ s.netProfit.toLocaleString() }}</td>
                <td style="padding: 8px 6px">{{ s.paybackMonths }}</td>
                <td style="padding: 8px 6px">
                  <span class="glass-tag" :class="s.netProfit <= 0 ? 'rose' : s.label.includes('乐观') ? 'green' : 'blue'" style="font-size: 11px">{{ s.riskLevel }}</span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </template>

      <!-- Tab: Spatial & Crowd Intelligence Workbench -->
      <template v-else-if="activeTab === 'deep'">
        <QianyuDeepPanel
          :city="analysisCity"
          :keyword="analysisKeyword"
          :radius="radius"
          :focus-poi="focusPoi"
          @locate-on-map="(loc) => { emit('locateOnMap', loc); emit('close'); }"
          @draw-isochrone="(p) => { emit('drawIsochrone', p); emit('close'); }"
          @city-change="(c) => { analysisCity = c; emit('cityChange', c); }"
        />
      </template>

      <!-- Tab 3: Honest Metrics & Product Pricing Tiers -->
      <template v-else-if="activeTab === 'business' && biz">
        <div class="glass-panel" style="padding: 12px 14px; background: rgba(255,251,235,0.8); font-size: 12px; color: #92400e">
          数据说明：以下区分「实际记录」与「估算参考」，不把估算值视作实际营收。
        </div>

        <div class="glass-grid-4">
          <div class="glass-panel" style="padding: 14px"><span class="cm-note-meta">注册与商家</span><strong style="display:block;font-size:22px;color:#2563eb">{{ biz.metrics.userCount }} / {{ biz.metrics.merchantCount }}</strong><span class="cm-note-meta">用户 / 认证商家</span></div>
          <div class="glass-panel" style="padding: 14px"><span class="cm-note-meta">优惠券领取</span><strong style="display:block;font-size:22px;color:#059669">{{ biz.metrics.couponClaimed }} / {{ biz.metrics.couponTotal }}</strong><span class="cm-note-meta">核销码实时追踪</span></div>
          <div class="glass-panel" style="padding: 14px"><span class="cm-note-meta">收录动态</span><strong style="display:block;font-size:22px;color:#7c3aed">{{ biz.metrics.intelCount }} / {{ biz.metrics.webIndexCount ?? 0 }}</strong><span class="cm-note-meta">动态 / 索引</span></div>
          <div class="glass-panel" style="padding: 14px"><span class="cm-note-meta">估算参考（非实收）</span><strong style="display:block;font-size:20px;color:#d97706">¥{{ biz.metrics.estimatedGmv.toLocaleString() }}</strong><span class="cm-note-meta">估算交易额 · 探索 {{ biz.metrics.reasoningCount ?? 0 }} 次</span></div>
        </div>

        <div class="glass-panel" style="padding: 16px">
          <strong style="font-size: 14.5px; display: block; margin-bottom: 10px">商业化交付与定价阶梯（面向 OPC / 独立主理人 / 商家）</strong>
          <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 10px">
            <div v-for="s in biz.monetizationStreams" :key="s.name" style="padding: 12px; border-radius: 12px; background: rgba(255,255,255,0.75); display: flex; flex-direction: column; gap: 5px; border: 1px solid rgba(148,163,184,0.2)">
              <strong style="font-size: 13.5px">{{ s.name }}</strong>
              <span class="glass-tag blue" style="align-self: flex-start">{{ s.model }}</span>
              <div style="font-size: 14px; font-weight: 800; color: #059669">{{ s.unit }}</div>
              <div class="cm-note-meta">{{ s.status }}</div>
            </div>
          </div>
        </div>

        <div v-if="report?.amapCapabilities?.length" class="glass-panel" style="padding: 16px">
          <strong style="font-size: 14px; display: block; margin-bottom: 8px">高德开放平台与千舆空间能力支撑</strong>
          <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 6px">
            <div v-for="cap in report.amapCapabilities" :key="cap" style="font-size: 12.5px; padding: 6px 10px; border-radius: 8px; background: rgba(236,253,245,0.72); color: #065f46">
              {{ cap }}
            </div>
          </div>
        </div>
      </template>
    </Motion>
  </div>
</template>
