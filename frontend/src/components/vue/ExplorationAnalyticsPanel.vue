<script setup lang="ts">
import { computed, ref } from 'vue';
import type { ReasoningExploreResult } from '../../api/v1';

const props = defineProps<{
  result: ReasoningExploreResult;
}>();

const ECO_COLORS = ['#2563eb', '#059669', '#d97706', '#db2777', '#7c3aed', '#0891b2', '#64748b'];
const SOURCE_COLORS: Record<string, string> = {
  news: '#e11d48',
  video: '#fb7185',
  article: '#16a34a',
  encyclopedia: '#2563eb',
  opensource: '#0f172a',
  community: '#d97706',
  academic: '#7c3aed',
  web: '#0891b2',
  local_index: '#059669',
};

const hoveredRadarIdx = ref<number | null>(null);
const hoveredQuadLabel = ref<string | null>(null);

const radarGeometry = computed(() => {
  const items = props.result.charts.radarDomains || [];
  const n = Math.max(3, items.length);
  const cx = 170;
  const cy = 148;
  const maxR = 96;
  const rings = [0.25, 0.5, 0.75, 1].map((lv) => {
    const pts = items.map((_, i) => {
      const a = (i / n) * Math.PI * 2 - Math.PI / 2;
      return `${(cx + Math.cos(a) * maxR * lv).toFixed(1)},${(cy + Math.sin(a) * maxR * lv).toFixed(1)}`;
    });
    return pts.join(' ');
  });
  const axes = items.map((item, i) => {
    const a = (i / n) * Math.PI * 2 - Math.PI / 2;
    const endX = cx + Math.cos(a) * maxR;
    const endY = cy + Math.sin(a) * maxR;
    const lblX = cx + Math.cos(a) * (maxR + 30);
    const lblY = cy + Math.sin(a) * (maxR + 24);
    const ratio = Math.min(1, Math.max(0.12, item.blindSpotScore / 100));
    return {
      item,
      endX,
      endY,
      lblX,
      lblY,
      dotX: cx + Math.cos(a) * maxR * ratio,
      dotY: cy + Math.sin(a) * maxR * ratio,
      shortName: item.name.split(/[与及和·/]/)[0].slice(0, 6),
    };
  });
  const polygon = axes.map((x) => `${x.dotX.toFixed(1)},${x.dotY.toFixed(1)}`).join(' ');
  return { cx, cy, rings, axes, polygon };
});

const ecoTotal = computed(() =>
  Math.max(1, props.result.charts.ecosystem.reduce((s, e) => s + e.count, 0)),
);

const donutSegments = computed(() => {
  const radius = 56;
  const circ = 2 * Math.PI * radius;
  let offset = 0;
  return props.result.charts.ecosystem.map((e, i) => {
    const share = e.count / ecoTotal.value;
    const len = share * circ;
    const seg = {
      ...e,
      pct: Math.round(share * 100),
      color: ECO_COLORS[i % ECO_COLORS.length],
      dasharray: `${len.toFixed(2)} ${(circ - len).toFixed(2)}`,
      dashoffset: (-offset).toFixed(2),
    };
    offset += len;
    return seg;
  });
});

const maxPriceCount = computed(() =>
  Math.max(1, ...props.result.charts.priceBands.map((b) => b.count)),
);

const maxRatingCount = computed(() =>
  Math.max(1, ...props.result.charts.ratingBuckets.map((b) => b.count)),
);

const analytics = computed(() => props.result.charts.analytics);
const webMetrics = computed(() => analytics.value?.webMetrics);

const maxFreshCount = computed(() =>
  Math.max(1, ...(webMetrics.value?.freshnessBuckets || []).map((b) => b.count)),
);

const quadrantPositioned = computed(() => {
  const pts = analytics.value?.opportunityQuadrant || [];
  if (!pts.length) return [];
  const xs = pts.map((p) => p.saturationX);
  const ys = pts.map((p) => p.vitalityY);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const spanX = Math.max(24, maxX - minX);
  const spanY = Math.max(24, maxY - minY);
  return pts.map((pt, idx) => {
    // Blend raw score with relative spread so clustered points separate clearly across the chart
    const rx = ((pt.saturationX - minX) / spanX) * 76 + 12;
    const ry = ((pt.vitalityY - minY) / spanY) * 72 + 14;
    const bx = pt.saturationX * 0.45 + rx * 0.55;
    const by = pt.vitalityY * 0.45 + ry * 0.55;
    return {
      ...pt,
      x: 38 + (Math.min(94, Math.max(6, bx)) / 100) * 292,
      y: 246 - (Math.min(92, Math.max(8, by)) / 100) * 228,
      idx,
    };
  });
});

const activeQuadItem = computed(() => {
  const pts = analytics.value?.opportunityQuadrant || [];
  return pts.find((p) => p.label === hoveredQuadLabel.value) || null;
});
</script>

<template>
  <div class="cm-analytics-wrap">
    <!-- Top quantitative metrics strip -->
    <div v-if="analytics" class="glass-grid-4">
      <div class="glass-panel cm-stat-card">
        <span class="cm-note-meta">信息差窗口指数</span>
        <strong style="color: #db2777">{{ analytics.informationGapIndex }}</strong>
        <span class="cm-note-meta">融合盲区密度与实时新知鲜度</span>
      </div>
      <div class="glass-panel cm-stat-card">
        <span class="cm-note-meta">商圈生态多元度</span>
        <strong style="color: #2563eb">{{ analytics.diversityIndex }}</strong>
        <span class="cm-note-meta">基于 HHI 均衡度归一化测算</span>
      </div>
      <div class="glass-panel cm-stat-card">
        <span class="cm-note-meta">高口碑点位占比</span>
        <strong style="color: #059669">{{ analytics.highRatedSharePct }}%</strong>
        <span class="cm-note-meta">评分 ≥ 4.6 · 离散度 σ={{ analytics.ratingStdDev }}</span>
      </div>
      <div class="glass-panel cm-stat-card">
        <span class="cm-note-meta">信源多样性熵值</span>
        <strong style="color: #0891b2">{{ webMetrics?.diversityScore ?? '--' }}</strong>
        <span class="cm-note-meta">
          {{ webMetrics ? `近30天占比 ${webMetrics.freshRatioPct}% · 索引 ${webMetrics.indexSize} 条` : '当前为空间生态快照' }}
        </span>
      </div>
    </div>

    <div class="glass-grid-2">
      <!-- 1. Six-dimension blind spot radar -->
      <section class="glass-panel-strong cm-chart-card">
        <div class="cm-chart-head">
          <strong>六维领域盲区机会雷达</strong>
          <span class="cm-note-meta">悬浮顶点查看具体样本</span>
        </div>
        <div style="position: relative">
          <svg viewBox="0 0 340 296" style="width: 100%; max-width: 390px; display: block; margin: 0 auto">
            <polygon
              v-for="(pts, i) in radarGeometry.rings"
              :key="'ring-' + i"
              :points="pts"
              fill="none"
              stroke="rgba(100,116,139,0.22)"
              stroke-width="1"
            />
            <g v-for="(a, i) in radarGeometry.axes" :key="'ax-' + i">
              <line
                :x1="radarGeometry.cx"
                :y1="radarGeometry.cy"
                :x2="a.endX"
                :y2="a.endY"
                stroke="rgba(100,116,139,0.25)"
                stroke-width="1"
              />
              <text
                :x="a.lblX"
                :y="a.lblY"
                text-anchor="middle"
                font-size="10.8"
                font-weight="600"
                :fill="hoveredRadarIdx === i ? '#1d4ed8' : '#334155'"
              >
                {{ a.shortName }} ({{ a.item.blindSpotScore }})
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
              :key="'dot-' + i"
              :cx="a.dotX"
              :cy="a.dotY"
              :r="hoveredRadarIdx === i ? 6.5 : 4.5"
              fill="#db2777"
              stroke="#ffffff"
              stroke-width="1.6"
              style="cursor: pointer; transition: r 0.15s ease"
              @mouseenter="hoveredRadarIdx = i"
              @mouseleave="hoveredRadarIdx = null"
            />
          </svg>
          <div v-if="hoveredRadarIdx !== null && radarGeometry.axes[hoveredRadarIdx]" class="cm-inline-tip">
            <strong>{{ radarGeometry.axes[hoveredRadarIdx].item.name }}</strong>
            · 盲区机会 {{ radarGeometry.axes[hoveredRadarIdx].item.blindSpotScore }}/100
            · 现有样本 {{ radarGeometry.axes[hoveredRadarIdx].item.poiCount }} 处
            · {{ radarGeometry.axes[hoveredRadarIdx].item.opportunityTag }}
          </div>
        </div>
      </section>

      <!-- 2. Opportunity vs Saturation 2x2 Quadrant -->
      <section class="glass-panel-strong cm-chart-card">
        <div class="cm-chart-head">
          <strong>蓝海机会 × 竞争饱和度四象限</strong>
          <span class="cm-note-meta">悬浮点位查看详情</span>
        </div>
        <svg v-if="quadrantPositioned.length" viewBox="0 0 360 278" style="width: 100%; max-width: 420px; display: block; margin: 0 auto">
          <!-- Shaded quadrants -->
          <rect x="38" y="18" width="146" height="114" fill="rgba(16,185,129,0.09)" rx="6" />
          <rect x="184" y="18" width="146" height="114" fill="rgba(59,130,246,0.06)" rx="6" />
          <rect x="38" y="132" width="146" height="114" fill="rgba(148,163,184,0.06)" rx="6" />
          <rect x="184" y="132" width="146" height="114" fill="rgba(225,29,72,0.06)" rx="6" />
          <!-- Midlines -->
          <line x1="184" y1="18" x2="184" y2="246" stroke="rgba(100,116,139,0.4)" stroke-dasharray="4 4" />
          <line x1="38" y1="132" x2="330" y2="132" stroke="rgba(100,116,139,0.4)" stroke-dasharray="4 4" />
          <!-- Labels tucked neatly in outer corners -->
          <text x="45" y="32" font-size="10.2" font-weight="700" fill="#047857">蓝海优选区</text>
          <text x="323" y="32" text-anchor="end" font-size="10.2" font-weight="700" fill="#1d4ed8">热门高潜区</text>
          <text x="45" y="239" font-size="10.2" font-weight="600" fill="#64748b">小众待育区</text>
          <text x="323" y="239" text-anchor="end" font-size="10.2" font-weight="700" fill="#be123c">红海预警区</text>
          <text x="184" y="268" text-anchor="middle" font-size="10.5" fill="#475569">竞争饱和度（低 → 高）</text>
          <text x="14" y="132" text-anchor="middle" font-size="10.5" fill="#475569" transform="rotate(-90 14 132)">机会与活力（低 → 高）</text>
          <!-- Points (zero overlapping SVG text; details show cleanly in bottom bar) -->
          <g
            v-for="pt in quadrantPositioned"
            :key="'q-' + pt.idx"
            style="cursor: pointer"
            @mouseenter="hoveredQuadLabel = pt.label"
            @mouseleave="hoveredQuadLabel = null"
          >
            <circle
              v-if="pt.kind === 'domain'"
              :cx="pt.x"
              :cy="pt.y"
              :r="hoveredQuadLabel === pt.label ? pt.size * 0.72 + 4 : pt.size * 0.72"
              :fill="hoveredQuadLabel === pt.label ? '#be185d' : 'rgba(219,39,119,0.76)'"
              stroke="#ffffff"
              :stroke-width="hoveredQuadLabel === pt.label ? 2.4 : 1.6"
              style="transition: all 0.15s ease"
            />
            <rect
              v-else
              :x="pt.x - 5"
              :y="pt.y - 5"
              width="10"
              height="10"
              rx="2"
              :fill="hoveredQuadLabel === pt.label ? '#0e7490' : '#0891b2'"
              stroke="#ffffff"
              :stroke-width="hoveredQuadLabel === pt.label ? 2.2 : 1.4"
              :transform="`rotate(45 ${pt.x.toFixed(1)} ${pt.y.toFixed(1)})`"
              style="transition: all 0.15s ease"
            />
          </g>
        </svg>
        <div v-if="activeQuadItem" class="cm-inline-tip">
          <strong>{{ activeQuadItem.label }}</strong> · {{ activeQuadItem.quadrant }} · 饱和 {{ activeQuadItem.saturationX }} / 活力 {{ activeQuadItem.vitalityY }}
        </div>
        <div v-else class="cm-legend-mini">
          <span><i style="background:#db2777;border-radius:50%" />探索领域</span>
          <span><i style="background:#0891b2;transform:rotate(45deg)" />实景样本</span>
        </div>
      </section>

      <!-- 3. Ecosystem Donut Chart -->
      <section class="glass-panel-strong cm-chart-card">
        <div class="cm-chart-head">
          <strong>周边空间生态配比</strong>
          <span class="cm-note-meta">样本总计 {{ ecoTotal }} 处</span>
        </div>
        <div class="cm-donut-layout">
          <svg viewBox="0 0 150 150" style="width: 148px; height: 148px; flex-shrink: 0">
            <circle cx="75" cy="75" r="56" fill="none" stroke="rgba(226,232,240,0.65)" stroke-width="18" />
            <circle
              v-for="seg in donutSegments"
              :key="seg.label"
              cx="75"
              cy="75"
              r="56"
              fill="none"
              :stroke="seg.color"
              stroke-width="18"
              :stroke-dasharray="seg.dasharray"
              :stroke-dashoffset="seg.dashoffset"
              transform="rotate(-90 75 75)"
            />
            <text x="75" y="72" text-anchor="middle" font-size="20" font-weight="800" fill="#0f172a">{{ ecoTotal }}</text>
            <text x="75" y="88" text-anchor="middle" font-size="10.5" fill="#64748b">生态样本</text>
          </svg>
          <div style="flex: 1; display: flex; flex-direction: column; gap: 7px; min-width: 140px">
            <div v-for="seg in donutSegments" :key="'lg-' + seg.label" class="cm-donut-row">
              <span class="cm-dot-lbl">
                <i :style="{ background: seg.color }" />
                {{ seg.label }}
              </span>
              <strong>{{ seg.count }} ({{ seg.pct }}%)</strong>
            </div>
          </div>
        </div>
      </section>

      <!-- 4. Price Band with Blue-Ocean Highlight -->
      <section class="glass-panel-strong cm-chart-card">
        <div class="cm-chart-head">
          <strong>客单价带分布与空白窗口</strong>
          <span class="cm-note-meta">均价 ¥{{ result.charts.kpis.avgCost ?? '--' }}</span>
        </div>
        <div style="display: flex; flex-direction: column; gap: 10px">
          <div v-for="b in result.charts.priceBands" :key="b.band" style="display: flex; flex-direction: column; gap: 4px">
            <div style="display: flex; justify-content: space-between; font-size: 12.5px; align-items: center">
              <span style="display: inline-flex; gap: 6px; align-items: center">
                {{ b.band }}
                <span v-if="b.count === 0" class="glass-tag green" style="font-size: 10px; padding: 1px 6px">供给空白</span>
              </span>
              <strong>{{ b.count }} 家 ({{ b.pct }}%)</strong>
            </div>
            <div class="cm-bar-track">
              <div
                class="cm-bar-fill"
                :style="{
                  width: `${b.count === 0 ? 0 : Math.max(8, (b.count / maxPriceCount) * 100)}%`,
                  background: b.count === 0 ? 'transparent' : 'linear-gradient(90deg, #2563eb, #0891b2)',
                }"
              />
            </div>
          </div>
        </div>
      </section>

      <!-- 5. Rating Distribution -->
      <section class="glass-panel-strong cm-chart-card">
        <div class="cm-chart-head">
          <strong>口碑层级分布</strong>
          <span class="cm-note-meta">均分 {{ result.charts.kpis.avgRating }}</span>
        </div>
        <div class="cm-hist-row">
          <div v-for="rb in result.charts.ratingBuckets" :key="rb.bucket" class="cm-hist-col">
            <strong style="font-size: 12px; color: var(--ink-primary)">{{ rb.count }}</strong>
            <div class="cm-hist-bar-bg">
              <div
                class="cm-hist-bar"
                :style="{ height: `${Math.max(8, (rb.count / maxRatingCount) * 100)}%` }"
              />
            </div>
            <span class="cm-note-meta" style="font-size: 11px">{{ rb.bucket }}</span>
          </div>
        </div>
      </section>

      <!-- 6. Live Web Source Mix & Freshness -->
      <section class="glass-panel-strong cm-chart-card">
        <div class="cm-chart-head">
          <strong>实时信源构成与知识鲜度</strong>
          <span class="cm-note-meta">{{ webMetrics ? `去重 ${webMetrics.totalUnique} / 原始 ${webMetrics.totalRaw}` : '未启用联网统计' }}</span>
        </div>
        <div v-if="webMetrics" style="display: flex; flex-direction: column; gap: 12px">
          <div style="display: flex; height: 14px; border-radius: 999px; overflow: hidden; background: rgba(226,232,240,0.65)">
            <div
              v-for="s in webMetrics.sourceMix"
              :key="s.sourceId"
              :title="`${s.label} ${s.count} 条 (${s.pct}%)`"
              :style="{ width: `${Math.max(4, s.pct)}%`, background: SOURCE_COLORS[s.category] || '#2563eb' }"
            />
          </div>
          <div style="display: flex; flex-wrap: wrap; gap: 8px; font-size: 11.5px">
            <span v-for="s in webMetrics.sourceMix" :key="'sm-' + s.sourceId" class="cm-dot-lbl">
              <i :style="{ background: SOURCE_COLORS[s.category] || '#2563eb' }" />
              {{ s.label }} {{ s.count }} ({{ s.pct }}%)
            </span>
          </div>
          <div style="display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; padding-top: 6px; border-top: 1px dashed rgba(148,163,184,0.3)">
            <div v-for="fb in webMetrics.freshnessBuckets" :key="fb.bucket" style="display: flex; flex-direction: column; gap: 4px">
              <div class="cm-bar-track" style="height: 8px">
                <div
                  class="cm-bar-fill"
                  :style="{
                    width: `${fb.count ? Math.max(12, (fb.count / maxFreshCount) * 100) : 0}%`,
                    background: 'linear-gradient(90deg, #059669, #0891b2)',
                  }"
                />
              </div>
              <span class="cm-note-meta" style="font-size: 10.5px">{{ fb.bucket }} · <strong>{{ fb.count }}</strong></span>
            </div>
          </div>
        </div>
        <p v-else class="cm-note-meta" style="margin: 0">本次为历史缓存报告，重新运行探索即可加载多源实时信源统计。</p>
      </section>
    </div>
  </div>
</template>

<style scoped>
.cm-analytics-wrap {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.cm-stat-card {
  padding: 14px 16px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.cm-stat-card strong {
  font-size: 26px;
  font-weight: 800;
  line-height: 1.1;
}
.cm-chart-card {
  padding: 18px 20px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.cm-chart-head {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 8px;
}
.cm-chart-head strong {
  font-size: 14.5px;
  color: var(--ink-primary);
}
.cm-inline-tip {
  margin-top: 6px;
  padding: 6px 10px;
  border-radius: 10px;
  background: rgba(239, 246, 255, 0.9);
  border: 1px solid rgba(147, 197, 253, 0.6);
  font-size: 12px;
  color: #1e3a8a;
  text-align: center;
}
.cm-legend-mini {
  display: flex;
  justify-content: center;
  gap: 16px;
  font-size: 11.5px;
  color: var(--ink-secondary);
}
.cm-legend-mini span {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}
.cm-legend-mini i {
  display: inline-block;
  width: 9px;
  height: 9px;
}
.cm-donut-layout {
  display: flex;
  align-items: center;
  gap: 18px;
  flex-wrap: wrap;
}
.cm-donut-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 12.5px;
}
.cm-dot-lbl {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--ink-secondary);
}
.cm-dot-lbl i {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  display: inline-block;
}
.cm-bar-track {
  height: 10px;
  border-radius: 999px;
  background: rgba(226, 232, 240, 0.65);
  overflow: hidden;
}
.cm-bar-fill {
  height: 100%;
  border-radius: 999px;
  transition: width 0.5s ease;
}
.cm-hist-row {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
  align-items: end;
  height: 140px;
  padding-top: 8px;
}
.cm-hist-col {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  height: 100%;
  justify-content: flex-end;
}
.cm-hist-bar-bg {
  width: 100%;
  max-width: 44px;
  height: 92px;
  border-radius: 10px;
  background: rgba(226, 232, 240, 0.55);
  display: flex;
  align-items: flex-end;
  overflow: hidden;
}
.cm-hist-bar {
  width: 100%;
  border-radius: 10px;
  background: linear-gradient(180deg, #059669 0%, #0891b2 100%);
  transition: height 0.5s ease;
}
</style>
