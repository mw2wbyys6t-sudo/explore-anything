<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import type { ReasoningNode } from '../../api/v1';

type Edge = { source: string; target: string; relation: string };
type LayoutMode = 'force' | 'orbit' | 'flow';

const props = defineProps<{
  nodes: ReasoningNode[];
  edges: Edge[];
  selectedNodeId: string | null;
}>();

const emit = defineEmits<{
  (e: 'select', id: string): void;
  (e: 'openMap', node: ReasoningNode): void;
  (e: 'followUp', label: string): void;
}>();

const WIDTH = 860;
const HEIGHT = 480;
const CX = WIDTH / 2;
const CY = HEIGHT / 2;

const NODE_META: Record<ReasoningNode['type'], { label: string; fill: string; stroke: string; text: string; dot: string }> = {
  query: { label: '核心提问', fill: '#2563eb', stroke: '#1d4ed8', text: '#ffffff', dot: '#2563eb' },
  poi: { label: '实景锚点', fill: '#ecfdf5', stroke: '#059669', text: '#065f46', dot: '#059669' },
  web: { label: '联网新知', fill: '#ecfeff', stroke: '#0891b2', text: '#155e75', dot: '#0891b2' },
  domain: { label: '未知领域', fill: '#fdf2f8', stroke: '#db2777', text: '#9d174d', dot: '#db2777' },
  intel: { label: '情报线索', fill: '#fffbeb', stroke: '#d97706', text: '#92400e', dot: '#d97706' },
  insight: { label: '深度洞察', fill: '#eff6ff', stroke: '#2563eb', text: '#1e40af', dot: '#3b82f6' },
  action: { label: '落地行动', fill: '#f5f3ff', stroke: '#7c3aed', text: '#5b21b6', dot: '#7c3aed' },
};

const FILTER_TYPES: Array<{ id: 'all' | ReasoningNode['type']; label: string }> = [
  { id: 'all', label: '全部脉络' },
  { id: 'poi', label: '实景锚点' },
  { id: 'web', label: '联网新知' },
  { id: 'domain', label: '未知领域' },
  { id: 'intel', label: '情报线索' },
  { id: 'insight', label: '深度洞察' },
  { id: 'action', label: '落地行动' },
];

interface SimNode extends ReasoningNode {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  targetX: number;
  targetY: number;
  phase: number;
  spawnDelay: number;
  scale: number;
}

const layoutMode = ref<LayoutMode>('force');
const activeFilter = ref<'all' | ReasoningNode['type']>('all');
const playing = ref(true);
const zoom = ref(1);
const simNodes = ref<SimNode[]>([]);
const tickTime = ref(0);
const draggingId = ref<string | null>(null);
const hoveredId = ref<string | null>(null);
const svgRef = ref<SVGSVGElement | null>(null);

let rafId = 0;
let lastFrameTs = 0;

function calcPillWidth(label: string): number {
  let widthUnits = 0;
  const shown = label.length > 11 ? label.slice(0, 10) + '…' : label;
  for (const ch of shown) {
    widthUnits += /[\u4e00-\u9fa5]/.test(ch) ? 11.2 : 6.8;
  }
  return Math.max(58, Math.min(138, Math.ceil(widthUnits + 18)));
}

function shortLabel(label: string): string {
  return label.length > 11 ? label.slice(0, 10) + '…' : label;
}

function tierForFlow(type: ReasoningNode['type']): number {
  if (type === 'query') return 0;
  if (type === 'poi' || type === 'web' || type === 'intel') return 1;
  if (type === 'domain') return 2;
  if (type === 'insight') return 3;
  return 4;
}

function assignTargets(mode: LayoutMode, list: SimNode[]) {
  const n = list.length;
  if (!n) return;
  const queryNode = list.find((x) => x.type === 'query') || list[0];
  const others = list.filter((x) => x.id !== queryNode.id);

  if (mode === 'orbit') {
    queryNode.targetX = CX;
    queryNode.targetY = CY;
    const inner = others.filter((x) => x.type === 'poi' || x.type === 'domain' || x.type === 'web');
    const outer = others.filter((x) => !inner.includes(x));
    inner.forEach((node, i) => {
      const angle = (i / Math.max(1, inner.length)) * Math.PI * 2 - Math.PI / 2;
      node.targetX = CX + Math.cos(angle) * 165;
      node.targetY = CY + Math.sin(angle) * 120;
    });
    outer.forEach((node, i) => {
      const angle = (i / Math.max(1, outer.length)) * Math.PI * 2 + Math.PI / 6;
      node.targetX = CX + Math.cos(angle) * 315;
      node.targetY = CY + Math.sin(angle) * 185;
    });
    return;
  }

  if (mode === 'flow') {
    const columns: SimNode[][] = [[], [], [], [], []];
    for (const node of list) columns[tierForFlow(node.type)].push(node);
    const activeCols = columns.filter((c) => c.length > 0);
    activeCols.forEach((col, ci) => {
      const x = activeCols.length === 1 ? CX : 95 + (ci / (activeCols.length - 1)) * (WIDTH - 190);
      col.forEach((node, ri) => {
        const y = col.length === 1 ? CY : 76 + (ri / (col.length - 1)) * (HEIGHT - 165);
        node.targetX = x;
        node.targetY = y;
      });
    });
    return;
  }

  // Force mode seeds gentle orbital starting targets
  queryNode.targetX = CX;
  queryNode.targetY = CY;
  others.forEach((node, i) => {
    const angle = (i / Math.max(1, others.length)) * Math.PI * 2 - Math.PI / 2;
    const rad = i % 2 === 0 ? 155 : 235;
    node.targetX = CX + Math.cos(angle) * (rad * 1.25);
    node.targetY = CY + Math.sin(angle) * (rad * 0.72);
  });
}

function initSimulation() {
  const incoming = props.nodes || [];
  const next: SimNode[] = incoming.map((n, idx) => {
    const isQuery = n.type === 'query';
    const angle = (idx / Math.max(1, incoming.length)) * Math.PI * 2 - Math.PI / 2;
    const startX = isQuery ? CX : CX + Math.cos(angle) * 58;
    const startY = isQuery ? CY : CY + Math.sin(angle) * 42;
    return {
      ...n,
      x: startX,
      y: startY,
      vx: 0,
      vy: 0,
      r: isQuery ? 31 : 17 + Math.round((n.weight - 50) * 0.1),
      targetX: startX,
      targetY: startY,
      phase: idx * 1.17,
      spawnDelay: isQuery ? 0 : Math.min(0.65, idx * 0.055),
      scale: isQuery ? 1 : 0.1,
    };
  });
  assignTargets(layoutMode.value, next);
  simNodes.value = next;
  tickTime.value = 0;
  playing.value = true;
}

function pulseRelayout() {
  const list = simNodes.value;
  list.forEach((n, idx) => {
    if (n.type === 'query') return;
    const a = (idx / Math.max(1, list.length)) * Math.PI * 2 + Math.random() * 0.7;
    n.vx += Math.cos(a) * 140;
    n.vy += Math.sin(a) * 95;
  });
  playing.value = true;
}

function stepPhysics(dt: number) {
  const nodes = simNodes.value;
  if (!nodes.length) return;
  tickTime.value += dt;
  const t = tickTime.value;
  const byId = new Map(nodes.map((n) => [n.id, n]));

  // Progressive emerge animation
  for (const n of nodes) {
    if (t >= n.spawnDelay && n.scale < 1) {
      n.scale = Math.min(1, n.scale + dt * 3.8);
    }
  }

  if (layoutMode.value === 'orbit') {
    const q = nodes.find((x) => x.type === 'query') || nodes[0];
    const rot = playing.value ? t * 0.08 : 0;
    const inner = nodes.filter((x) => x.id !== q.id && (x.type === 'poi' || x.type === 'domain' || x.type === 'web'));
    const outer = nodes.filter((x) => x.id !== q.id && !inner.includes(x));
    inner.forEach((node, i) => {
      const a = (i / Math.max(1, inner.length)) * Math.PI * 2 + rot;
      node.targetX = CX + Math.cos(a) * 170;
      node.targetY = CY + Math.sin(a) * 116;
    });
    outer.forEach((node, i) => {
      const a = (i / Math.max(1, outer.length)) * Math.PI * 2 - rot * 0.65;
      node.targetX = CX + Math.cos(a) * 320;
      node.targetY = CY + Math.sin(a) * 176;
    });
    for (const n of nodes) {
      if (n.id === draggingId.value) continue;
      n.x += (n.targetX - n.x) * Math.min(1, dt * 4.5);
      n.y += (n.targetY - n.y) * Math.min(1, dt * 4.5);
    }
    return;
  }

  if (layoutMode.value === 'flow') {
    for (const n of nodes) {
      if (n.id === draggingId.value) continue;
      const sway = playing.value ? Math.sin(t * 1.1 + n.phase) * 3.2 : 0;
      n.x += (n.targetX - n.x) * Math.min(1, dt * 5);
      n.y += (n.targetY + sway - n.y) * Math.min(1, dt * 5);
    }
    return;
  }

  // Force-directed physics with gentle breathing motion
  if (!playing.value) return;
  for (const n of nodes) {
    if (n.id === draggingId.value) continue;
    // Soft pull toward center / home target
    const kHome = n.type === 'query' ? 0.08 : 0.016;
    n.vx += (n.targetX - n.x) * kHome;
    n.vy += (n.targetY - n.y) * kHome;

    // Gentle organic floating drift so the star network feels alive
    if (n.type !== 'query') {
      n.vx += Math.sin(t * 0.75 + n.phase) * 0.14;
      n.vy += Math.cos(t * 0.62 + n.phase * 1.3) * 0.12;
    }
  }

  // Pairwise repulsion (avoid node & label pill overlap)
  for (let i = 0; i < nodes.length; i++) {
    for (let j = i + 1; j < nodes.length; j++) {
      const a = nodes[i];
      const b = nodes[j];
      const dx = b.x - a.x || 0.5;
      const dy = b.y - a.y || 0.5;
      const distSq = dx * dx + dy * dy;
      const minDist = 112;
      if (distSq < minDist * minDist * 3.6) {
        const dist = Math.sqrt(distSq) || 1;
        const rep = (minDist * minDist * 0.95) / Math.max(900, distSq);
        const fx = (dx / dist) * rep;
        const fy = (dy / dist) * rep * 0.85;
        if (a.id !== draggingId.value && a.type !== 'query') {
          a.vx -= fx;
          a.vy -= fy;
        }
        if (b.id !== draggingId.value && b.type !== 'query') {
          b.vx += fx;
          b.vy += fy;
        }
      }
    }
  }

  // Edge spring tension
  for (const e of props.edges) {
    const s = byId.get(e.source);
    const tg = byId.get(e.target);
    if (!s || !tg) continue;
    const dx = tg.x - s.x;
    const dy = tg.y - s.y;
    const dist = Math.sqrt(dx * dx + dy * dy) || 1;
    const rest = s.type === 'query' || tg.type === 'query' ? 148 : 132;
    const force = (dist - rest) * 0.022;
    const fx = (dx / dist) * force;
    const fy = (dy / dist) * force;
    if (s.id !== draggingId.value && s.type !== 'query') {
      s.vx += fx;
      s.vy += fy;
    }
    if (tg.id !== draggingId.value && tg.type !== 'query') {
      tg.vx -= fx;
      tg.vy -= fy;
    }
  }

  // Integrate velocity with damping & boundary clamping
  for (const n of nodes) {
    if (n.id === draggingId.value) {
      n.vx = 0;
      n.vy = 0;
      continue;
    }
    n.vx *= 0.82;
    n.vy *= 0.82;
    n.x += n.vx * Math.min(2, dt * 60) * 0.35;
    n.y += n.vy * Math.min(2, dt * 60) * 0.35;
    const padX = Math.max(72, calcPillWidth(n.label) / 2 + 12);
    n.x = Math.max(padX, Math.min(WIDTH - padX, n.x));
    n.y = Math.max(46, Math.min(HEIGHT - 54, n.y));
  }
}

function animate(ts: number) {
  if (!lastFrameTs) lastFrameTs = ts;
  const dt = Math.min(0.05, (ts - lastFrameTs) / 1000);
  lastFrameTs = ts;
  stepPhysics(dt);
  rafId = requestAnimationFrame(animate);
}

watch(
  () => [props.nodes, props.edges],
  () => initSimulation(),
  { deep: false },
);

watch(layoutMode, (nextMode) => {
  assignTargets(nextMode, simNodes.value);
});

onMounted(() => {
  initSimulation();
  rafId = requestAnimationFrame(animate);
});

onBeforeUnmount(() => {
  if (rafId) cancelAnimationFrame(rafId);
});

function toSvgCoords(evt: PointerEvent): { x: number; y: number } {
  const svg = svgRef.value;
  if (!svg) return { x: CX, y: CY };
  const rect = svg.getBoundingClientRect();
  const nx = ((evt.clientX - rect.left) / rect.width) * WIDTH;
  const ny = ((evt.clientY - rect.top) / rect.height) * HEIGHT;
  return {
    x: CX + (nx - CX) / zoom.value,
    y: CY + (ny - CY) / zoom.value,
  };
}

function onNodePointerDown(evt: PointerEvent, node: SimNode) {
  evt.stopPropagation();
  draggingId.value = node.id;
  emit('select', node.id);
  (evt.target as Element | null)?.closest('svg')?.setPointerCapture?.(evt.pointerId);
}

function onSvgPointerMove(evt: PointerEvent) {
  if (!draggingId.value) return;
  const node = simNodes.value.find((n) => n.id === draggingId.value);
  if (!node) return;
  const pos = toSvgCoords(evt);
  node.x = Math.max(58, Math.min(WIDTH - 58, pos.x));
  node.y = Math.max(42, Math.min(HEIGHT - 46, pos.y));
  node.targetX = node.x;
  node.targetY = node.y;
}

function onSvgPointerUp() {
  draggingId.value = null;
}

const focusId = computed(() => hoveredId.value || props.selectedNodeId);

const nodeMap = computed(() => new Map(simNodes.value.map((n) => [n.id, n])));

const renderedEdges = computed(() =>
  props.edges
    .map((e) => {
      const s = nodeMap.value.get(e.source);
      const t = nodeMap.value.get(e.target);
      if (!s || !t) return null;
      const dx = t.x - s.x;
      const dy = t.y - s.y;
      const len = Math.sqrt(dx * dx + dy * dy) || 1;
      const nx = -dy / len;
      const ny = dx / len;
      const curveOffset = Math.min(22, len * 0.12);
      const cx = (s.x + t.x) / 2 + nx * curveOffset;
      const cy = (s.y + t.y) / 2 + ny * curveOffset;
      const d = `M ${s.x.toFixed(1)} ${s.y.toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${t.x.toFixed(1)} ${t.y.toFixed(1)}`;
      // Quadratic bezier midpoint at t=0.5
      const mx = 0.25 * s.x + 0.5 * cx + 0.25 * t.x;
      const my = 0.25 * s.y + 0.5 * cy + 0.25 * t.y;
      const active = Boolean(focusId.value && (e.source === focusId.value || e.target === focusId.value));
      const filterVisible =
        activeFilter.value === 'all' ||
        s.type === activeFilter.value ||
        t.type === activeFilter.value;
      return {
        key: `${e.source}-${e.target}-${e.relation}`,
        d,
        mx,
        my,
        relation: e.relation,
        active,
        dim: !filterVisible || (Boolean(focusId.value) && !active),
        sx: s.x,
        sy: s.y,
        tx: t.x,
        ty: t.y,
        cx,
        cy,
        strokeColor: active ? '#2563eb' : 'rgba(100,116,139,0.28)',
      };
    })
    .filter((x): x is NonNullable<typeof x> => Boolean(x)),
);

const connectedNodeIds = computed(() => {
  const f = focusId.value;
  if (!f) return new Set<string>();
  const set = new Set<string>([f]);
  for (const e of props.edges) {
    if (e.source === f) set.add(e.target);
    if (e.target === f) set.add(e.source);
  }
  return set;
});

const selectedNode = computed(() => simNodes.value.find((n) => n.id === props.selectedNodeId) || simNodes.value[0] || null);

const viewBoxStr = computed(() => {
  const w = WIDTH / zoom.value;
  const h = HEIGHT / zoom.value;
  return `${(CX - w / 2).toFixed(1)} ${(CY - h / 2).toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)}`;
});

const typeCounts = computed(() => {
  const counts: Record<string, number> = { all: simNodes.value.length };
  for (const n of simNodes.value) counts[n.type] = (counts[n.type] || 0) + 1;
  return counts;
});
</script>

<template>
  <section class="glass-panel-strong cm-constellation-card">
    <div class="cm-constellation-head">
      <div>
        <strong style="font-size: 15.5px; color: var(--ink-primary)">探索星网 · 动态脉络</strong>
        <span class="cm-note-meta" style="margin-left: 8px">拖拽节点感受引力联动 · 点击查看实景与联网依据</span>
      </div>
      <div class="cm-constellation-controls">
        <div class="cm-mode-group">
          <button type="button" :class="{ active: layoutMode === 'force' }" @click="layoutMode = 'force'">力导星网</button>
          <button type="button" :class="{ active: layoutMode === 'orbit' }" @click="layoutMode = 'orbit'">同心星轨</button>
          <button type="button" :class="{ active: layoutMode === 'flow' }" @click="layoutMode = 'flow'">推演脉络</button>
        </div>
        <button type="button" class="cm-ctrl-btn" @click="playing = !playing">
          {{ playing ? '暂停呼吸' : '恢复动态' }}
        </button>
        <button type="button" class="cm-ctrl-btn" @click="pulseRelayout">重排引力</button>
        <div class="cm-mode-group">
          <button type="button" aria-label="缩小" @click="zoom = Math.max(0.75, +(zoom - 0.15).toFixed(2))">-</button>
          <button type="button" aria-label="重置缩放" @click="zoom = 1">{{ Math.round(zoom * 100) }}%</button>
          <button type="button" aria-label="放大" @click="zoom = Math.min(1.6, +(zoom + 0.15).toFixed(2))">+</button>
        </div>
      </div>
    </div>

    <div class="cm-filter-row">
      <button
        v-for="f in FILTER_TYPES"
        :key="f.id"
        type="button"
        class="cm-filter-pill"
        :class="{ active: activeFilter === f.id }"
        @click="activeFilter = f.id"
      >
        <span
          v-if="f.id !== 'all'"
          class="cm-filter-dot"
          :style="{ background: NODE_META[f.id].dot }"
        />
        <span>{{ f.label }}</span>
        <span class="cm-filter-cnt">{{ typeCounts[f.id] || 0 }}</span>
      </button>
    </div>

    <div class="cm-graph-grid">
      <div class="cm-graph-canvas-wrap">
        <svg
          ref="svgRef"
          :viewBox="viewBoxStr"
          class="cm-constellation-svg"
          @pointermove="onSvgPointerMove"
          @pointerup="onSvgPointerUp"
          @pointerleave="onSvgPointerUp"
        >
          <defs>
            <radialGradient id="cmStarBg" cx="50%" cy="50%" r="62%">
              <stop offset="0%" stop-color="rgba(59,130,246,0.11)" />
              <stop offset="55%" stop-color="rgba(14,165,233,0.04)" />
              <stop offset="100%" stop-color="rgba(255,255,255,0)" />
            </radialGradient>
            <filter id="cmGlow" x="-40%" y="-40%" width="180%" height="180%">
              <feGaussianBlur stdDeviation="4" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          <rect x="0" y="0" :width="WIDTH" :height="HEIGHT" fill="url(#cmStarBg)" rx="16" />

          <!-- Subtle orbital guide rings -->
          <g v-if="layoutMode === 'orbit'" opacity="0.26">
            <ellipse :cx="CX" :cy="CY" rx="170" ry="116" fill="none" stroke="#64748b" stroke-dasharray="4 6" />
            <ellipse :cx="CX" :cy="CY" rx="320" ry="176" fill="none" stroke="#64748b" stroke-dasharray="4 6" />
          </g>

          <!-- Flow column hints -->
          <g v-if="layoutMode === 'flow'" opacity="0.5">
            <text v-for="(lbl, ci) in ['核心提问', '实景/联网/情报', '未知领域', '深度洞察', '落地行动']" :key="lbl" :x="95 + (ci / 4) * (WIDTH - 190)" y="34" text-anchor="middle" font-size="11" font-weight="700" fill="#64748b">{{ lbl }}</text>
          </g>

          <!-- Curved animated edges -->
          <g v-for="e in renderedEdges" :key="e.key" :opacity="e.dim ? 0.16 : 1">
            <path
              :d="e.d"
              fill="none"
              :stroke="e.strokeColor"
              :stroke-width="e.active ? 2.5 : 1.4"
              stroke-linecap="round"
            />
            <path
              v-if="e.active && playing"
              :d="e.d"
              fill="none"
              stroke="#60a5fa"
              stroke-width="2.2"
              stroke-dasharray="5 9"
              class="cm-edge-flow"
            />
            <!-- Flowing light pulse dot along active edges -->
            <circle v-if="e.active && playing" r="3.4" fill="#2563eb" filter="url(#cmGlow)">
              <animateMotion dur="2.1s" repeatCount="indefinite" :path="e.d" />
            </circle>
          </g>

          <!-- Nodes -->
          <g
            v-for="n in simNodes"
            :key="n.id"
            class="cm-star-node"
            :opacity="
              (activeFilter !== 'all' && n.type !== activeFilter && n.type !== 'query') ||
              (focusId && !connectedNodeIds.has(n.id))
                ? 0.28
                : 1
            "
            :transform="`translate(${n.x.toFixed(1)}, ${n.y.toFixed(1)}) scale(${n.scale.toFixed(3)})`"
            @pointerdown="onNodePointerDown($event, n)"
            @pointerenter="hoveredId = n.id"
            @pointerleave="hoveredId = null"
          >
            <!-- Soft pulsing halo on query / selected node -->
            <circle
              v-if="n.type === 'query' || selectedNodeId === n.id"
              :r="n.r + 7 + (playing ? Math.sin(tickTime * 2.4 + n.phase) * 3.5 : 0)"
              fill="none"
              :stroke="NODE_META[n.type].stroke"
              stroke-width="1.5"
              opacity="0.35"
            />
            <circle
              :r="selectedNodeId === n.id ? n.r + 3 : n.r"
              :fill="NODE_META[n.type].fill"
              :stroke="selectedNodeId === n.id ? '#0f172a' : NODE_META[n.type].stroke"
              :stroke-width="selectedNodeId === n.id ? 2.5 : 1.8"
            />
            <text
              v-if="n.type === 'query'"
              y="4"
              text-anchor="middle"
              font-size="11"
              font-weight="800"
              fill="#ffffff"
            >
              核心提问
            </text>
            <circle
              v-else
              r="5.5"
              :fill="NODE_META[n.type].dot"
              opacity="0.9"
            />
            <!-- Auto-sized pill label -->
            <rect
              :x="-calcPillWidth(n.label) / 2"
              :y="n.type === 'query' ? n.r + 6 : n.r - 10"
              :width="calcPillWidth(n.label)"
              height="21"
              rx="10.5"
              :fill="selectedNodeId === n.id ? '#0f172a' : 'rgba(255,255,255,0.95)'"
              :stroke="selectedNodeId === n.id ? '#0f172a' : NODE_META[n.type].stroke"
              stroke-width="1.2"
            />
            <text
              :y="n.type === 'query' ? n.r + 20 : n.r + 4"
              text-anchor="middle"
              font-size="10.2"
              font-weight="700"
              :fill="selectedNodeId === n.id ? '#ffffff' : '#0f172a'"
            >
              {{ shortLabel(n.label) }}
            </text>
          </g>

          <!-- Edge relation badges rendered on top of edges/under nothing so they stay sharp -->
          <g v-for="e in renderedEdges" :key="'lbl-' + e.key" style="pointer-events: none">
            <template v-if="e.active && !e.dim">
              <rect
                :x="e.mx - Math.max(24, e.relation.length * 6.4 + 10)"
                :y="e.my - 9"
                :width="Math.max(48, e.relation.length * 12.8 + 20)"
                height="18"
                rx="9"
                fill="rgba(255,255,255,0.96)"
                stroke="#93c5fd"
                stroke-width="1"
              />
              <text
                :x="e.mx"
                :y="e.my + 3.5"
                text-anchor="middle"
                font-size="9.8"
                font-weight="700"
                fill="#1d4ed8"
              >
                {{ e.relation }}
              </text>
            </template>
          </g>
        </svg>
      </div>

      <aside v-if="selectedNode" class="glass-panel cm-node-inspector">
        <div style="display: flex; gap: 6px; align-items: center; flex-wrap: wrap">
          <span
            class="glass-tag"
            :style="{
              background: NODE_META[selectedNode.type].fill,
              color: selectedNode.type === 'query' ? '#fff' : NODE_META[selectedNode.type].text,
              borderColor: NODE_META[selectedNode.type].stroke,
            }"
          >
            {{ NODE_META[selectedNode.type].label }}
          </span>
          <span class="cm-note-meta">权重 {{ selectedNode.weight }}</span>
        </div>
        <strong style="font-size: 16px; color: var(--ink-primary)">{{ selectedNode.label }}</strong>
        <p style="margin: 0; font-size: 13px; color: var(--ink-secondary); line-height: 1.65">
          {{ selectedNode.detail || '点击相关节点继续沿探索脉络向外扩散。' }}
        </p>
        <div style="margin-top: auto; display: flex; flex-direction: column; gap: 8px; padding-top: 8px">
          <button
            v-if="selectedNode.lng && selectedNode.lat"
            type="button"
            class="glass-btn-primary"
            style="width: 100%; justify-content: center"
            @click="emit('openMap', selectedNode)"
          >
            在探索地图定位该点 →
          </button>
          <a
            v-if="selectedNode.url"
            :href="selectedNode.url"
            target="_blank"
            rel="noopener noreferrer"
            class="glass-btn-secondary"
            style="width: 100%; justify-content: center; text-decoration: none"
          >
            查看实时来源原文 ↗
          </a>
          <button
            type="button"
            class="glass-btn-secondary"
            style="width: 100%; justify-content: center"
            @click="emit('followUp', selectedNode.label)"
          >
            沿此节点继续深挖
          </button>
        </div>
      </aside>
    </div>
  </section>
</template>

<style scoped>
.cm-constellation-card {
  padding: 20px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.cm-constellation-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
.cm-constellation-controls {
  display: flex;
  gap: 6px;
  align-items: center;
  flex-wrap: wrap;
}
.cm-mode-group {
  display: inline-flex;
  background: rgba(241, 245, 249, 0.85);
  border-radius: 999px;
  padding: 2px;
  border: 1px solid rgba(148, 163, 184, 0.25);
}
.cm-mode-group button {
  border: none;
  background: transparent;
  padding: 4px 10px;
  border-radius: 999px;
  font-size: 11.5px;
  font-weight: 600;
  color: var(--ink-secondary);
  cursor: pointer;
}
.cm-mode-group button.active {
  background: #ffffff;
  color: #1d4ed8;
  box-shadow: 0 2px 6px rgba(15, 23, 42, 0.08);
}
.cm-ctrl-btn {
  border: 1px solid rgba(148, 163, 184, 0.35);
  background: rgba(255, 255, 255, 0.78);
  padding: 4px 10px;
  border-radius: 999px;
  font-size: 11.5px;
  font-weight: 600;
  color: var(--ink-primary);
  cursor: pointer;
}
.cm-ctrl-btn:hover {
  background: #ffffff;
}
.cm-filter-row {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}
.cm-filter-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  border: 1px solid rgba(148, 163, 184, 0.28);
  background: rgba(255, 255, 255, 0.65);
  padding: 3px 10px;
  border-radius: 999px;
  font-size: 11.5px;
  font-weight: 600;
  color: var(--ink-secondary);
  cursor: pointer;
  transition: all 0.16s ease;
}
.cm-filter-pill.active {
  background: #0f172a;
  color: #ffffff;
  border-color: #0f172a;
}
.cm-filter-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
}
.cm-filter-cnt {
  opacity: 0.7;
  font-size: 10.5px;
}
.cm-graph-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 280px;
  gap: 14px;
  align-items: stretch;
}
.cm-graph-canvas-wrap {
  border-radius: 16px;
  border: 1px solid rgba(148, 163, 184, 0.22);
  background: rgba(255, 255, 255, 0.56);
  overflow: hidden;
  touch-action: none;
}
.cm-constellation-svg {
  width: 100%;
  height: auto;
  display: block;
  user-select: none;
}
.cm-star-node {
  cursor: grab;
  transition: opacity 0.2s ease;
}
.cm-star-node:active {
  cursor: grabbing;
}
.cm-edge-flow {
  animation: cmDashFlow 1.2s linear infinite;
}
@keyframes cmDashFlow {
  from {
    stroke-dashoffset: 28;
  }
  to {
    stroke-dashoffset: 0;
  }
}
.cm-node-inspector {
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
@media (max-width: 960px) {
  .cm-graph-grid {
    grid-template-columns: 1fr;
  }
}
</style>
