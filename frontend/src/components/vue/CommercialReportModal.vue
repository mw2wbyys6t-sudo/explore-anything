<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { v1Api } from '../../api/v1';
import type { CityMateRoute } from './CityMateHeader.vue';

const props = defineProps<{
  open: boolean;
  city: string;
  keyword?: string;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'navigate', r: CityMateRoute): void;
}>();

const activeTab = ref<'spatial' | 'roi' | 'business' | 'rubric'>('spatial');
const analysisCity = ref(props.city);
const analysisKeyword = ref(props.keyword || '咖啡');
const radius = ref(3000);
const loading = ref(false);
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

const roiResult = computed(() => {
  const competition = report.value?.commercial.competitionIndex ?? 52;
  // Adjust projected effective orders lightly by real Amap competition index
  const competitionFactor = Math.max(0.72, Math.min(1.18, 1.15 - competition / 220));
  const effDailyOrders = Math.round(roiInputs.value.dailyOrders * competitionFactor);
  const monthlyRevenue = effDailyOrders * roiInputs.value.avgTicket * 30;
  const grossProfit = Math.round(monthlyRevenue * (roiInputs.value.grossMarginPct / 100));
  const fixedCost = roiInputs.value.monthlyRent + roiInputs.value.monthlyStaff + roiInputs.value.promoSpend;
  const netProfit = grossProfit - fixedCost;
  const unitGross = Math.max(1, roiInputs.value.avgTicket * (roiInputs.value.grossMarginPct / 100));
  const breakEvenOrders = Math.ceil(fixedCost / 30 / unitGross);
  const paybackMonths = netProfit > 0 ? (roiInputs.value.setupCost / netProfit).toFixed(1) : '需优化模型';
  const riskLevel =
    netProfit <= 0 ? '高风险（低于盈亏线）' : competition > 72 ? '中高竞争（建议差异化定位）' : '稳健可行';
  return {
    competition,
    competitionFactor: Number(competitionFactor.toFixed(2)),
    effDailyOrders,
    monthlyRevenue,
    grossProfit,
    fixedCost,
    netProfit,
    breakEvenOrders,
    paybackMonths,
    riskLevel,
  };
});

async function loadAll() {
  loading.value = true;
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
}

function buildMarkdownReport(): string {
  const r = report.value;
  const b = biz.value;
  const roi = roiResult.value;
  const lines = [
    `# 栖境 · CityMate 商业与高德空间分析报告`,
    ``,
    `- 生成时间：${new Date().toLocaleString('zh-CN')}`,
    `- 分析范围：${analysisCity.value} · 业态「${analysisKeyword.value}」· 半径 ${(radius.value / 1000).toFixed(1)} km`,
    ``,
    `## 一、核心结论`,
    r ? r.executiveConclusion : '暂未加载空间报告',
    ``,
    `## 二、量化选址指标（基于高德开放平台能力）`,
    r
      ? [
          `- 综合选址分：${r.commercial.overallScore}/100（${(r.commercial as { opportunityGrade?: string }).opportunityGrade || '良好'}）`,
          `- 盲区机会分：${r.radar.blindSpotScore}/100（首选蓝海：${r.radar.topOpportunityDomain}）`,
          `- 客群活力与可达：${r.commercial.transitScore}/100（含公交地铁点 ${r.commercial.transitCount} 处）`,
          `- 竞争饱和度：${r.commercial.competitionIndex}%（同类竞品 ${r.commercial.competitorCount} 家）`,
          `- 商圈生态：办公 ${r.commercial.officeCount} / 住宅 ${r.commercial.residentialCount} / 交通 ${r.commercial.transitCount} / 竞品 ${r.commercial.competitorCount}`,
          `- 天气适配：${r.weather.text} ${r.weather.temperature}°（${r.weather.outdoorSuitability}）`,
        ].join('\n')
      : '- 无',
    ``,
    `## 三、单店 ROI 经营测算（联动高德竞争系数 ${roi.competitionFactor}x）`,
    `- 修正后日均有效单量：${roi.effDailyOrders} 单（盈亏平衡线：${roi.breakEvenOrders} 单/日）`,
    `- 预估月营收：¥${roi.monthlyRevenue.toLocaleString()}`,
    `- 预估月毛利：¥${roi.grossProfit.toLocaleString()}`,
    `- 固定月成本：¥${roi.fixedCost.toLocaleString()}`,
    `- 预估月净利润：¥${roi.netProfit.toLocaleString()}`,
    `- 预计回本周期：${roi.paybackMonths}${roi.netProfit > 0 ? ' 个月' : ''}`,
    `- 综合风险评级：${roi.riskLevel}`,
    ``,
    `## 四、平台商业化闭环快照`,
    b
      ? [
          `- 注册用户：${b.metrics.userCount} · 活跃活动：${b.metrics.activityCount} · 活动报名：${b.metrics.signupCount}`,
          `- 认证商家：${b.metrics.merchantCount} · 已领优惠券：${b.metrics.couponClaimed}/${b.metrics.couponTotal}`,
          `- 社区笔记：${b.metrics.postCount} · 保存行程：${b.metrics.tripCount} · 实时聊天消息：${b.metrics.chatCount}`,
          `- 预估月平台曝光：${b.metrics.estimatedExposure.toLocaleString()} 次 · 预估撬动 GMV：¥${b.metrics.estimatedGmv.toLocaleString()}`,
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

const RUBRIC_ROUTES: Record<string, CityMateRoute> = {
  平台熟练度: 'explore',
  分析深度: 'explore',
  场景创新: 'partners',
  业务价值: 'merchant',
  表达质量: 'discover',
};

watch(
  () => [props.open, props.city, props.keyword] as const,
  ([isOpen, nextCity, nextKw]) => {
    if (isOpen) {
      analysisCity.value = nextCity;
      if (nextKw) analysisKeyword.value = nextKw;
      void loadAll();
    }
  }
);
</script>

<template>
  <div v-if="open" class="glass-modal-backdrop" style="z-index: 1150; padding: 16px" @click="emit('close')">
    <section
      class="glass-panel-strong"
      role="dialog"
      aria-modal="true"
      aria-label="高德空间商业分析与 V2 评审报告"
      style="width: min(1060px, 96vw); max-height: 92vh; overflow-y: auto; border-radius: 22px; padding: 22px; display: flex; flex-direction: column; gap: 14px"
      @click.stop
    >
      <!-- Header -->
      <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; flex-wrap: wrap">
        <div>
          <div style="display: flex; gap: 6px; flex-wrap: wrap; margin-bottom: 6px">
            <span class="glass-tag blue">V2 图师认证评审标准</span>
            <span class="glass-tag green">高德空间商业决策工作台</span>
          </div>
          <h3 style="margin: 0; font-size: 21px; font-weight: 800">
            {{ analysisCity }}「{{ analysisKeyword }}」商业洞察与价值报告
          </h3>
          <p style="margin: 4px 0 0; font-size: 12.5px; color: var(--ink-muted)">
            打通「平台熟练度 · 分析深度 · 场景创新 · 业务价值 · 表达质量」五维量化评分与真实变现闭环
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
      <div style="display: flex; gap: 8px; flex-wrap: wrap">
        <button type="button" :class="activeTab === 'spatial' ? 'glass-btn-primary' : 'glass-btn-secondary'" style="font-size: 12.5px" @click="activeTab = 'spatial'">空间选址与生态分析</button>
        <button type="button" :class="activeTab === 'roi' ? 'glass-btn-primary' : 'glass-btn-secondary'" style="font-size: 12.5px" @click="activeTab = 'roi'">单店 ROI 测算器</button>
        <button type="button" :class="activeTab === 'business' ? 'glass-btn-primary' : 'glass-btn-secondary'" style="font-size: 12.5px" @click="activeTab = 'business'">商业闭环与平台变现</button>
        <button type="button" :class="activeTab === 'rubric' ? 'glass-btn-primary' : 'glass-btn-secondary'" style="font-size: 12.5px" @click="activeTab = 'rubric'">V2 认证五维对照</button>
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
            <strong style="font-size: 14px">商圈生态结构配比（高德 POI 聚合）</strong>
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
      </template>

      <!-- Tab 2: ROI Simulator -->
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
              预计回本周期：<strong>{{ roiResult.paybackMonths }}{{ roiResult.netProfit > 0 ? ' 个月' : '' }}</strong>（修正系数 {{ roiResult.competitionFactor }}×，基于高德实时竞品饱和度动态调整）。
            </div>
          </div>
        </div>
      </template>

      <!-- Tab 3: Business Closed-Loop & Amap Inventory -->
      <template v-else-if="activeTab === 'business' && biz">
        <div class="glass-grid-4">
          <div class="glass-panel" style="padding: 14px"><span class="cm-note-meta">预估月度曝光</span><strong style="display:block;font-size:22px;color:#2563eb">{{ biz.metrics.estimatedExposure.toLocaleString() }}</strong><span class="cm-note-meta">活动/笔记/优惠券累计</span></div>
          <div class="glass-panel" style="padding: 14px"><span class="cm-note-meta">优惠券真实领取</span><strong style="display:block;font-size:22px;color:#059669">{{ biz.metrics.couponClaimed }} / {{ biz.metrics.couponTotal }}</strong><span class="cm-note-meta">已落库核销码追踪</span></div>
          <div class="glass-panel" style="padding: 14px"><span class="cm-note-meta">撬动线下 GMV 估算</span><strong style="display:block;font-size:22px;color:#ec4899">¥{{ biz.metrics.estimatedGmv.toLocaleString() }}</strong><span class="cm-note-meta">报名 {{ biz.metrics.signupCount }} 人次</span></div>
          <div class="glass-panel" style="padding: 14px"><span class="cm-note-meta">模拟平台月服务收入</span><strong style="display:block;font-size:22px;color:#d97706">¥{{ biz.metrics.estimatedMonthlyRevenue.toLocaleString() }}</strong><span class="cm-note-meta">认证商家 {{ biz.metrics.merchantCount }} 家</span></div>
        </div>

        <div class="glass-panel" style="padding: 16px">
          <strong style="font-size: 14.5px; display: block; margin-bottom: 10px">四维商业变现矩阵（已与本站功能闭环打通）</strong>
          <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 10px">
            <div v-for="s in biz.monetizationStreams" :key="s.name" style="padding: 12px; border-radius: 12px; background: rgba(255,255,255,0.68); display: flex; flex-direction: column; gap: 4px">
              <strong style="font-size: 13.5px">{{ s.name }}</strong>
              <span class="glass-tag blue" style="align-self: flex-start">{{ s.model }}</span>
              <div style="font-size: 12.5px; font-weight: 700; color: #059669">{{ s.unit }}</div>
              <div class="cm-note-meta">{{ s.status }}</div>
            </div>
          </div>
        </div>

        <div v-if="report?.amapCapabilities?.length" class="glass-panel" style="padding: 16px">
          <strong style="font-size: 14px; display: block; margin-bottom: 8px">高德开放平台全能力调用清单（平台熟练度证明）</strong>
          <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 6px">
            <div v-for="cap in report.amapCapabilities" :key="cap" style="font-size: 12.5px; padding: 6px 10px; border-radius: 8px; background: rgba(236,253,245,0.72); color: #065f46">
              {{ cap }}
            </div>
          </div>
        </div>
      </template>

      <!-- Tab 4: V2 Rubric Mapping -->
      <template v-else-if="activeTab === 'rubric' && biz">
        <div class="glass-panel" style="padding: 16px; display: flex; flex-direction: column; gap: 10px">
          <strong style="font-size: 15px">对照 V2 图师认证评审（80分+）与首席初赛 TOP 10 评分维度</strong>
          <div v-for="item in biz.rubricHighlights" :key="item.dimension" style="padding: 12px 14px; border-radius: 12px; background: rgba(255,255,255,0.72); display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap">
            <div style="flex: 1; min-width: 240px">
              <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 3px">
                <strong style="font-size: 14px">{{ item.dimension }}</strong>
                <span class="glass-tag green">{{ item.scoreRef }}</span>
              </div>
              <div style="font-size: 12.5px; color: var(--ink-secondary); line-height: 1.55">{{ item.evidence }}</div>
            </div>
            <button
              type="button"
              class="glass-btn-secondary"
              style="font-size: 12px; padding: 5px 12px"
              @click="emit('navigate', RUBRIC_ROUTES[item.dimension] || 'explore'); emit('close')"
            >
              前往实测 →
            </button>
          </div>
        </div>
      </template>
    </section>
  </div>
</template>
