<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { v1Api } from '../../api/v1';
import type { EtaModeItem, RadarBlip, UserPresenceInfo } from '../../types';
import { shortName } from '../../utils/human';
import AnimeAvatar from './AnimeAvatar.vue';

const props = defineProps<{
  city: string;
  signedIn: boolean;
  origin?: { lng: number; lat: number } | null;
  compact?: boolean;
}>();

const emit = defineEmits<{
  (e: 'openVr', sceneId: string, title: string): void;
  (e: 'openOnMap', loc: { city: string; placeName: string; lng: number; lat: number }): void;
  (e: 'openActivity', id: number): void;
  (e: 'greetUser', blip: RadarBlip): void;
  (e: 'requireLogin'): void;
}>();

const radius = ref(6000);
const filterKind = ref<'all' | 'user' | 'activity' | 'intel'>('all');
const blips = ref<RadarBlip[]>([]);
const stats = ref({ onlineUsers: 0, openActivities: 0, geoIntel: 0, nearestMinutes: 0 });
const scanOrigin = ref<{ lng: number; lat: number }>({ lng: 120.1551, lat: 30.2588 });
const myPresence = ref<UserPresenceInfo | null>(null);
const selectedBlip = ref<RadarBlip | null>(null);
const liveEta = ref<EtaModeItem[]>([]);
const liveEtaSource = ref<'amap' | 'estimate'>('estimate');
const statusDraft = ref('在附近随便逛逛，欢迎找我喝咖啡');
const presenceVisible = ref(true);
const presenceMsg = ref('');
const scanning = ref(false);
const sseConnected = ref(false);
const lastScanTime = ref('');

let es: EventSource | null = null;
let timer: number | null = null;

const filteredBlips = computed(() =>
  blips.value.filter((b) => filterKind.value === 'all' || b.kind === filterKind.value)
);

function blipPosition(b: RadarBlip) {
  const ratio = Math.min(0.9, Math.max(0.16, b.distanceMeters / radius.value));
  const rad = ((b.bearingDeg - 90) * Math.PI) / 180;
  return {
    left: `${50 + Math.cos(rad) * ratio * 44}%`,
    top: `${50 + Math.sin(rad) * ratio * 44}%`,
  };
}

function fmtDist(m: number) {
  return m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${m} m`;
}

async function scan() {
  scanning.value = true;
  try {
    const res = await v1Api.scanRadar({
      city: props.city,
      lng: props.origin?.lng,
      lat: props.origin?.lat,
      radius: radius.value,
    });
    blips.value = res.blips;
    stats.value = res.stats;
    scanOrigin.value = res.origin;
    myPresence.value = res.myPresence;
    if (res.myPresence) {
      presenceVisible.value = res.myPresence.visible;
      statusDraft.value = res.myPresence.statusText;
    }
    const d = new Date(res.scannedAt);
    lastScanTime.value = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
    if (!selectedBlip.value && res.blips.length) {
      selectedBlip.value = res.blips[0];
    }
  } catch {
    // keep current snapshot
  } finally {
    scanning.value = false;
  }
}

async function selectBlip(b: RadarBlip) {
  selectedBlip.value = b;
  liveEta.value = [];
  try {
    const res = await v1Api.getMultiModeEta({
      origLng: scanOrigin.value.lng,
      origLat: scanOrigin.value.lat,
      destLng: b.lng,
      destLat: b.lat,
      city: b.city,
    });
    liveEta.value = res.modes;
    liveEtaSource.value = res.hasLiveAmap ? 'amap' : 'estimate';
  } catch {
    liveEta.value = [];
  }
}

async function broadcastPresence(visible = presenceVisible.value) {
  if (!props.signedIn) {
    emit('requireLogin');
    return;
  }
  presenceVisible.value = visible;
  presenceMsg.value = '';
  try {
    await v1Api.updatePresence({
      city: props.city,
      lng: props.origin?.lng ?? scanOrigin.value.lng,
      lat: props.origin?.lat ?? scanOrigin.value.lat,
      statusText: statusDraft.value,
      visible,
    });
    presenceMsg.value = visible ? '已广播你的模糊位置（保护隐私，误差 150-260m）' : '已对雷达隐藏位置';
    await scan();
  } catch (err) {
    presenceMsg.value = err instanceof Error ? err.message : '更新状态失败';
  }
}

function connectStream() {
  es?.close();
  try {
    es = new EventSource(`/api/v1/radar/stream?city=${encodeURIComponent(props.city)}`);
    es.addEventListener('connected', () => { sseConnected.value = true; });
    es.addEventListener('radar', () => { void scan(); });
    es.onerror = () => { sseConnected.value = false; };
  } catch {
    sseConnected.value = false;
  }
}

onMounted(() => {
  void scan();
  connectStream();
  timer = window.setInterval(() => {
    void scan();
  }, 15_000);
});

onUnmounted(() => {
  es?.close();
  if (timer) clearInterval(timer);
});

watch([() => props.city, radius], () => {
  void scan();
  connectStream();
});
</script>

<template>
  <div style="display: flex; flex-direction: column; gap: 14px">
    <!-- Top Stats Bar: Real Value Proposition -->
    <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px">
      <div class="glass-panel" style="padding: 12px 14px">
        <div class="cm-note-meta">附近在线同频</div>
        <div style="font-size: 20px; font-weight: 800; color: #2563eb">{{ stats.onlineUsers }} <span style="font-size: 12px; font-weight: 600">人</span></div>
      </div>
      <div class="glass-panel" style="padding: 12px 14px">
        <div class="cm-note-meta">开放中活动 / 局</div>
        <div style="font-size: 20px; font-weight: 800; color: #db2777">{{ stats.openActivities }} <span style="font-size: 12px; font-weight: 600">场</span></div>
      </div>
      <div class="glass-panel" style="padding: 12px 14px">
        <div class="cm-note-meta">已打通地理情报</div>
        <div style="font-size: 20px; font-weight: 800; color: #d97706">{{ stats.geoIntel }} <span style="font-size: 12px; font-weight: 600">处</span></div>
      </div>
      <div class="glass-panel" style="padding: 12px 14px">
        <div class="cm-note-meta">最近可达耗时</div>
        <div style="font-size: 20px; font-weight: 800; color: #059669">{{ stats.nearestMinutes || '—' }} <span style="font-size: 12px; font-weight: 600">分钟</span></div>
      </div>
    </div>

    <div :style="compact ? { display: 'flex', flexDirection: 'column', gap: '12px' } : { display: 'grid', gridTemplateColumns: 'minmax(290px, 380px) 1fr', gap: '16px', alignItems: 'start' }">
      <!-- Radar Dial -->
      <div class="glass-panel" style="padding: 16px; display: flex; flex-direction: column; align-items: center; gap: 12px">
        <div style="width: 100%; display: flex; justify-content: space-between; align-items: center; gap: 8px">
          <div style="display: flex; align-items: center; gap: 6px">
            <span :style="{ background: sseConnected ? '#10b981' : '#f59e0b' }" style="width: 8px; height: 8px; border-radius: 50%" />
            <strong style="font-size: 14px">实时探索雷达</strong>
          </div>
          <select v-model.number="radius" class="glass-select" style="width: auto; padding: 3px 8px; font-size: 11.5px">
            <option :value="3000">3 km 内</option>
            <option :value="6000">6 km 内</option>
            <option :value="12000">12 km 内</option>
            <option :value="20000">全城 20 km</option>
          </select>
        </div>

        <div class="cm-radar-dial">
          <div class="cm-radar-ring r1" />
          <div class="cm-radar-ring r2" />
          <div class="cm-radar-ring r3" />
          <div class="cm-radar-axis h" />
          <div class="cm-radar-axis v" />
          <div class="cm-radar-sweep" />
          <span class="cm-radar-dir n">北</span>
          <span class="cm-radar-dir s">南</span>
          <span class="cm-radar-dir e">东</span>
          <span class="cm-radar-dir w">西</span>
          <div class="cm-radar-center" title="我的当前位置" />

          <button
            v-for="b in filteredBlips.slice(0, 14)"
            :key="b.id"
            type="button"
            class="cm-radar-blip"
            :class="[b.kind, { active: selectedBlip?.id === b.id }]"
            :style="blipPosition(b)"
            :title="`${b.name} · ${fmtDist(b.distanceMeters)} · 约 ${b.eta.recommendedMinutes} 分钟`"
            @click="selectBlip(b)"
          >
            <span class="cm-radar-blip-dot" />
            <span v-if="!compact" class="cm-radar-blip-tag">{{ shortName(b.name).slice(0, 6) }}</span>
          </button>
        </div>

        <div style="width: 100%; display: flex; justify-content: space-between; align-items: center; font-size: 11.5px; color: var(--ink-muted)">
          <div style="display: flex; gap: 10px">
            <span style="display: inline-flex; align-items: center; gap: 4px"><i style="width: 7px; height: 7px; border-radius: 50%; background: #2563eb; display: inline-block" />同频人</span>
            <span style="display: inline-flex; align-items: center; gap: 4px"><i style="width: 7px; height: 7px; border-radius: 50%; background: #ec4899; display: inline-block" />活动局</span>
            <span style="display: inline-flex; align-items: center; gap: 4px"><i style="width: 7px; height: 7px; border-radius: 50%; background: #f59e0b; display: inline-block" />情报点</span>
          </div>
          <button type="button" class="glass-pill" style="padding: 2px 8px; font-size: 11px" :disabled="scanning" @click="scan">
            {{ scanning ? '扫描中…' : `更新 ${lastScanTime}` }}
          </button>
        </div>

        <!-- Privacy Opt-in Presence Broadcast -->
        <div style="width: 100%; display: flex; flex-direction: column; gap: 6px; padding-top: 8px; border-top: 1px solid rgba(148,163,184,0.2)">
          <input v-model="statusDraft" class="glass-input" style="font-size: 12px; padding: 6px 10px" placeholder="写一句你现在的状态，如：在断桥边喝咖啡…" />
          <div style="display: flex; gap: 6px">
            <button type="button" class="glass-btn-primary" style="flex: 1; font-size: 12px; padding: 6px 10px" @click="broadcastPresence(true)">
              授权出现在雷达上
            </button>
            <button v-if="myPresence?.visible" type="button" class="glass-btn-secondary" style="font-size: 12px; padding: 6px 10px" @click="broadcastPresence(false)">
              隐身
            </button>
          </div>
          <div v-if="presenceMsg" style="font-size: 11.5px; color: var(--accent-emerald)">{{ presenceMsg }}</div>
        </div>
      </div>

      <!-- Right: Filterable List & Live ETA Inspector -->
      <div style="display: flex; flex-direction: column; gap: 10px; min-width: 0">
        <div style="display: flex; gap: 6px; flex-wrap: wrap">
          <button type="button" class="glass-pill" :class="{ active: filterKind === 'all' }" style="font-size: 12px" @click="filterKind = 'all'">全部 ({{ blips.length }})</button>
          <button type="button" class="glass-pill" :class="{ active: filterKind === 'user' }" style="font-size: 12px" @click="filterKind = 'user'">附近的人 ({{ stats.onlineUsers }})</button>
          <button type="button" class="glass-pill" :class="{ active: filterKind === 'activity' }" style="font-size: 12px" @click="filterKind = 'activity'">开放活动 ({{ stats.openActivities }})</button>
          <button type="button" class="glass-pill" :class="{ active: filterKind === 'intel' }" style="font-size: 12px" @click="filterKind = 'intel'">破界点位 ({{ stats.geoIntel }})</button>
        </div>

        <!-- Selected Target Detail + Multi-Mode Real ETA -->
        <div v-if="selectedBlip" class="glass-panel-strong" style="padding: 14px; display: flex; flex-direction: column; gap: 8px; border-color: rgba(37,99,235,0.28)">
          <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 10px">
            <div style="display: flex; align-items: center; gap: 10px; min-width: 0">
              <AnimeAvatar v-if="selectedBlip.avatarConfig" :config="selectedBlip.avatarConfig" :size="44" />
              <div style="min-width: 0">
                <div style="display: flex; gap: 6px; align-items: center; flex-wrap: wrap">
                  <strong style="font-size: 15px">{{ selectedBlip.name }}</strong>
                  <span class="glass-tag" :class="selectedBlip.kind === 'activity' ? 'rose' : selectedBlip.kind === 'intel' ? 'amber' : 'blue'">
                    {{ selectedBlip.sourceLabel }}
                  </span>
                </div>
                <div style="font-size: 12px; color: var(--ink-muted); margin-top: 2px">
                  {{ selectedBlip.subtitle }} · 距你 {{ fmtDist(selectedBlip.distanceMeters) }}
                </div>
              </div>
            </div>
            <span class="glass-tag green" style="white-space: nowrap">约 {{ selectedBlip.eta.recommendedMinutes }} 分钟（{{ selectedBlip.eta.recommendedLabel }}）</span>
          </div>

          <!-- 4-mode ETA Breakdown -->
          <div style="display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; font-size: 11.5px">
            <div
              v-for="m in (liveEta.length ? liveEta : [
                { mode: 'walking', label: '步行', durationMinutes: selectedBlip.eta.walkingMinutes, costEstimate: 0, distanceMeters: selectedBlip.distanceMeters, source: 'estimate' },
                { mode: 'bicycling', label: '骑行', durationMinutes: selectedBlip.eta.bicyclingMinutes, costEstimate: 2, distanceMeters: selectedBlip.distanceMeters, source: 'estimate' },
                { mode: 'transit', label: '地铁公交', durationMinutes: selectedBlip.eta.transitMinutes, costEstimate: 2, distanceMeters: selectedBlip.distanceMeters, source: 'estimate' },
                { mode: 'driving', label: '驾车', durationMinutes: selectedBlip.eta.drivingMinutes, costEstimate: 15, distanceMeters: selectedBlip.distanceMeters, source: 'estimate' },
              ])"
              :key="m.mode"
              style="padding: 6px 8px; border-radius: 10px; background: rgba(255,255,255,0.68); text-align: center"
            >
              <div style="color: var(--ink-muted)">{{ m.label }}</div>
              <strong style="font-size: 13px">{{ m.durationMinutes }}′</strong>
              <div style="font-size: 10.5px; color: var(--ink-muted)">¥{{ m.costEstimate }}</div>
            </div>
          </div>

          <div style="display: flex; justify-content: space-between; align-items: center; gap: 6px; flex-wrap: wrap">
            <span style="font-size: 11px; color: var(--ink-muted)">
              {{ liveEtaSource === 'amap' ? '由高德实时路网测算抵达耗时' : '按路网系数实时估算（点击「地图定位」可查看详细路线）' }}
            </span>
            <div style="display: flex; gap: 6px; flex-wrap: wrap">
              <button type="button" class="glass-btn-secondary" style="font-size: 12px; padding: 5px 10px" @click="emit('openVr', selectedBlip.vrSceneId, selectedBlip.name)">
                VR 实景预览
              </button>
              <button type="button" class="glass-btn-secondary" style="font-size: 12px; padding: 5px 10px" @click="emit('openOnMap', { city: selectedBlip.city, placeName: selectedBlip.name, lng: selectedBlip.lng, lat: selectedBlip.lat })">
                地图定位
              </button>
              <button
                v-if="selectedBlip.kind === 'activity'"
                type="button"
                class="glass-btn-primary"
                style="font-size: 12px; padding: 5px 12px"
                @click="emit('openActivity', selectedBlip.refId)"
              >
                看详情 / 报名
              </button>
              <button
                v-else-if="selectedBlip.kind === 'user'"
                type="button"
                class="glass-btn-primary"
                style="font-size: 12px; padding: 5px 12px"
                @click="emit('greetUser', selectedBlip)"
              >
                发消息打招呼
              </button>
            </div>
          </div>
        </div>

        <!-- Scrolled List of Nearby Blips -->
        <div style="display: flex; flex-direction: column; gap: 8px; max-height: 290px; overflow-y: auto; padding-right: 2px">
          <button
            v-for="b in filteredBlips"
            :key="b.id"
            type="button"
            class="glass-panel"
            style="padding: 10px 12px; display: flex; justify-content: space-between; align-items: center; gap: 10px; text-align: left; cursor: pointer"
            :style="selectedBlip?.id === b.id ? { borderColor: '#2563eb', background: 'rgba(239,246,255,0.85)' } : {}"
            @click="selectBlip(b)"
          >
            <div style="display: flex; align-items: center; gap: 10px; min-width: 0">
              <AnimeAvatar v-if="b.avatarConfig" :config="b.avatarConfig" :size="36" />
              <div
                v-else
                :style="{ background: b.kind === 'activity' ? 'rgba(236,72,153,0.14)' : 'rgba(245,158,11,0.14)', color: b.kind === 'activity' ? '#be185d' : '#b45309' }"
                style="width: 36px; height: 36px; border-radius: 12px; display: flex; align-items: center; justify-content: center; font-weight: 800; font-size: 12px; flex-shrink: 0"
              >
                {{ b.kind === 'activity' ? '局' : '点' }}
              </div>
              <div style="min-width: 0">
                <div style="font-weight: 700; font-size: 13px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{{ b.name }}</div>
                <div style="font-size: 11.5px; color: var(--ink-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{{ b.statusText }}</div>
              </div>
            </div>
            <div style="text-align: right; flex-shrink: 0">
              <div style="font-size: 12.5px; font-weight: 700; color: #059669">{{ b.eta.recommendedLabel }} {{ b.eta.recommendedMinutes }}′</div>
              <div style="font-size: 11px; color: var(--ink-muted)">{{ fmtDist(b.distanceMeters) }}</div>
            </div>
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.cm-radar-dial {
  position: relative;
  width: 248px;
  height: 248px;
  border-radius: 50%;
  background: radial-gradient(circle at center, rgba(16, 185, 129, 0.16) 0%, rgba(37, 99, 235, 0.1) 52%, rgba(15, 23, 42, 0.08) 100%);
  border: 1.5px solid rgba(37, 99, 235, 0.28);
  overflow: hidden;
  box-shadow: inset 0 0 36px rgba(37, 99, 235, 0.12);
}
.cm-radar-ring {
  position: absolute;
  top: 50%;
  left: 50%;
  border-radius: 50%;
  border: 1px dashed rgba(37, 99, 235, 0.28);
  transform: translate(-50%, -50%);
  pointer-events: none;
}
.cm-radar-ring.r1 { width: 34%; height: 34%; }
.cm-radar-ring.r2 { width: 66%; height: 66%; }
.cm-radar-ring.r3 { width: 94%; height: 94%; }
.cm-radar-axis {
  position: absolute;
  background: rgba(37, 99, 235, 0.18);
  pointer-events: none;
}
.cm-radar-axis.h { top: 50%; left: 0; right: 0; height: 1px; }
.cm-radar-axis.v { left: 50%; top: 0; bottom: 0; width: 1px; }
.cm-radar-sweep {
  position: absolute;
  inset: -10%;
  background: conic-gradient(from 0deg, rgba(16, 185, 129, 0.32) 0deg, rgba(37, 99, 235, 0.08) 54deg, transparent 78deg);
  animation: cmRadarSpin 3.8s linear infinite;
  pointer-events: none;
}
@keyframes cmRadarSpin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}
.cm-radar-dir {
  position: absolute;
  font-size: 10px;
  font-weight: 700;
  color: rgba(15, 23, 42, 0.45);
  pointer-events: none;
}
.cm-radar-dir.n { top: 6px; left: 50%; transform: translateX(-50%); }
.cm-radar-dir.s { bottom: 6px; left: 50%; transform: translateX(-50%); }
.cm-radar-dir.e { right: 8px; top: 50%; transform: translateY(-50%); }
.cm-radar-dir.w { left: 8px; top: 50%; transform: translateY(-50%); }
.cm-radar-center {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 12px;
  height: 12px;
  border-radius: 50%;
  background: #10b981;
  border: 2.5px solid #fff;
  transform: translate(-50%, -50%);
  box-shadow: 0 0 12px rgba(16, 185, 129, 0.75);
  z-index: 3;
}
.cm-radar-blip {
  position: absolute;
  transform: translate(-50%, -50%);
  border: none;
  background: transparent;
  cursor: pointer;
  z-index: 4;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
}
.cm-radar-blip-dot {
  width: 11px;
  height: 11px;
  border-radius: 50%;
  border: 2px solid #fff;
  box-shadow: 0 2px 8px rgba(15, 23, 42, 0.3);
  transition: transform 0.16s ease;
}
.cm-radar-blip.user .cm-radar-blip-dot { background: #2563eb; }
.cm-radar-blip.activity .cm-radar-blip-dot { background: #ec4899; }
.cm-radar-blip.intel .cm-radar-blip-dot { background: #f59e0b; }
.cm-radar-blip.active .cm-radar-blip-dot {
  transform: scale(1.45);
  box-shadow: 0 0 0 4px rgba(37, 99, 235, 0.25);
}
.cm-radar-blip-tag {
  font-size: 9.5px;
  font-weight: 700;
  color: #0f172a;
  background: rgba(255, 255, 255, 0.88);
  padding: 0 4px;
  border-radius: 6px;
  white-space: nowrap;
}
</style>
