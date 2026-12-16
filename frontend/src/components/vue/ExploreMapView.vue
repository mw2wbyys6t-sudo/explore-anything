<script setup lang="ts">
import { onMounted, onUnmounted, ref, watch } from 'vue';
import { api } from '../../api/client';
import { v1Api } from '../../api/v1';
import type { ActivityRecord, PublicMapUser, RuntimeConfigInfo, UnifiedPoi } from '../../types';
import Avatar3D from './Avatar3D.vue';

const props = defineProps<{
  city: string;
  config: RuntimeConfigInfo | null;
}>();

const emit = defineEmits<{
  (e: 'openActivity', id: number): void;
  (e: 'openCreateActivity'): void;
}>();

const mapMode = ref<'explore' | 'social' | 'data'>('explore');
const searchQuery = ref('独立咖啡');
const pois = ref<UnifiedPoi[]>([]);
const activities = ref<ActivityRecord[]>([]);
const mapUsers = ref<PublicMapUser[]>([]);
const selectedPoi = ref<UnifiedPoi | null>(null);
const center = ref({ lng: 120.1551, lat: 30.2588 });
const mapContainerRef = ref<HTMLDivElement | null>(null);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let amapInstance: any = null;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let amapMarkers: any[] = [];

const CITY_CENTERS: Record<string, { lng: number; lat: number }> = {
  杭州: { lng: 120.1551, lat: 30.2588 },
  上海: { lng: 121.4737, lat: 31.2304 },
  成都: { lng: 104.0668, lat: 30.657 },
  北京: { lng: 116.4074, lat: 39.9042 },
};

async function loadMapData() {
  center.value = CITY_CENTERS[props.city] ?? CITY_CENTERS['杭州'];
  try {
    const [placeRes, actRes, userRes] = await Promise.all([
      v1Api.searchPlaces(searchQuery.value || '景点', props.city),
      v1Api.listActivities({ city: props.city }),
      v1Api.getMapUsers(props.city),
    ]);
    pois.value = placeRes.places;
    activities.value = actRes.activities;
    mapUsers.value = userRes.users;
    renderAmapMarkers();
  } catch {
    // ignore
  }
}

function renderAmapMarkers() {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const AMap = (window as any).AMap;
  if (!amapInstance || !AMap) return;
  amapInstance.setCenter([center.value.lng, center.value.lat]);
  if (amapMarkers.length) {
    amapInstance.remove(amapMarkers);
    amapMarkers = [];
  }
  for (const p of pois.value) {
    const marker = new AMap.Marker({
      position: [p.lng, p.lat],
      title: p.name,
    });
    marker.on('click', () => {
      selectedPoi.value = p;
    });
    amapMarkers.push(marker);
  }
  amapInstance.add(amapMarkers);
}

function initAmapIfConfigured() {
  if (!props.config?.amapJsConfigured || !props.config?.amapJsKey || !mapContainerRef.value) return;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const w = window as any;
  if (props.config.useSecurityProxy) {
    w._AMapSecurityConfig = { serviceHost: `${window.location.origin}/_AMapService` };
  }
  if (w.AMap) {
    amapInstance = new w.AMap.Map(mapContainerRef.value, {
      zoom: 13,
      center: [center.value.lng, center.value.lat],
      mapStyle: 'amap://styles/whitesmoke',
    });
    renderAmapMarkers();
    return;
  }
  const script = document.createElement('script');
  script.src = `https://webapi.amap.com/maps?v=2.0&key=${props.config.amapJsKey}`;
  script.async = true;
  script.onload = () => {
    if (!mapContainerRef.value || !w.AMap) return;
    amapInstance = new w.AMap.Map(mapContainerRef.value, {
      zoom: 13,
      center: [center.value.lng, center.value.lat],
      mapStyle: 'amap://styles/whitesmoke',
    });
    renderAmapMarkers();
  };
  document.head.appendChild(script);
}

onMounted(async () => {
  if (!props.config) {
    await api.getRuntimeConfig().catch(() => null);
  }
  await loadMapData();
  initAmapIfConfigured();
});

watch(() => props.city, () => void loadMapData());
onUnmounted(() => {
  if (amapInstance) {
    amapInstance.destroy();
    amapInstance = null;
  }
});
</script>

<template>
  <div style="position: relative; height: calc(100vh - 82px); margin: 10px 18px 0; border-radius: 24px; overflow: hidden; border: 1px solid rgba(255,255,255,0.75); box-shadow: var(--glass-shadow-lg)">
    <!-- Amap Live Canvas -->
    <div ref="mapContainerRef" style="position: absolute; inset: 0; background: #e8eef6" />

    <!-- Top Mode Switcher -->
    <div
      class="glass-panel"
      style="position: absolute; top: 14px; left: 50%; transform: translateX(-50%); z-index: 30; padding: 4px; display: flex; gap: 4px; border-radius: 999px"
    >
      <button
        type="button"
        class="glass-nav-btn"
        :class="{ active: mapMode === 'explore' }"
        @click="mapMode = 'explore'"
      >
        探索模式 (POI)
      </button>
      <button
        type="button"
        class="glass-nav-btn"
        :class="{ active: mapMode === 'social' }"
        @click="mapMode = 'social'"
      >
        社交模式 (3D 形象/活动)
      </button>
      <button
        type="button"
        class="glass-nav-btn"
        :class="{ active: mapMode === 'data' }"
        @click="mapMode = 'data'"
      >
        数据模式 (商业热度)
      </button>
    </div>

    <!-- Left Glass Search & POI Panel -->
    <aside
      class="glass-panel-strong"
      style="position: absolute; top: 14px; left: 14px; width: 340px; max-height: calc(100% - 28px); overflow-y: auto; z-index: 25; padding: 16px; display: flex; flex-direction: column; gap: 12px"
    >
      <form style="display: flex; gap: 6px" @submit.prevent="loadMapData">
        <input v-model="searchQuery" class="glass-input" placeholder="搜索咖啡、书店、景点..." />
        <button type="submit" class="glass-btn-primary">探索</button>
      </form>

      <div v-if="selectedPoi" style="padding: 12px; border-radius: 14px; background: rgba(239, 246, 255, 0.85)">
        <div style="display: flex; justify-content: space-between; align-items: center">
          <strong style="font-size: 14px">{{ selectedPoi.name }}</strong>
          <button type="button" class="glass-pill" style="padding: 2px 8px; font-size: 11px" @click="selectedPoi = null">关闭</button>
        </div>
        <div style="font-size: 12px; color: var(--ink-secondary); margin-top: 4px">{{ selectedPoi.address }}</div>
        <div style="font-size: 12px; color: var(--accent-sapphire); margin-top: 4px">
          评分 {{ selectedPoi.rating.toFixed(1) }} · {{ selectedPoi.domainLabel }}
        </div>
      </div>

      <div style="display: flex; flex-direction: column; gap: 8px">
        <div
          v-for="p in pois"
          :key="p.id"
          style="padding: 10px; border-radius: 14px; background: rgba(255,255,255,0.62); cursor: pointer"
          @click="
            selectedPoi = p;
            center = { lng: p.lng, lat: p.lat };
            amapInstance?.setCenter([p.lng, p.lat]);
          "
        >
          <div style="font-weight: 700; font-size: 13.5px">{{ p.name }}</div>
          <div style="font-size: 11.5px; color: var(--ink-muted); margin-top: 2px">
            {{ p.domainLabel }} · {{ p.adname }} · ★ {{ p.rating.toFixed(1) }}
          </div>
        </div>
      </div>
    </aside>

    <!-- Right Social Panel & 3D Avatars on Map -->
    <aside
      v-if="mapMode === 'social'"
      class="glass-panel-strong"
      style="position: absolute; top: 70px; right: 14px; width: 320px; max-height: calc(100% - 84px); overflow-y: auto; z-index: 25; padding: 16px; display: flex; flex-direction: column; gap: 12px"
    >
      <div style="display: flex; justify-content: space-between; align-items: center">
        <strong style="font-size: 14.5px">{{ city }} 实时活动与 3D 伙伴</strong>
        <button type="button" class="glass-btn-primary" style="padding: 5px 10px; font-size: 12px" @click="emit('openCreateActivity')">
          + 发起活动
        </button>
      </div>

      <div
        v-for="act in activities"
        :key="act.id"
        style="padding: 10px; border-radius: 14px; background: rgba(255,255,255,0.65); cursor: pointer"
        @click="emit('openActivity', act.id)"
      >
        <div style="display: flex; justify-content: space-between; align-items: center">
          <span class="glass-tag blue">{{ act.category }}</span>
          <span style="font-size: 11.5px; color: var(--accent-emerald); font-weight: 700">
            {{ act.memberCount }}/{{ act.capacity }}人
          </span>
        </div>
        <div style="font-weight: 700; font-size: 13px; margin-top: 4px">{{ act.title }}</div>
        <div style="font-size: 11.5px; color: var(--ink-muted)">{{ act.placeName }}</div>
      </div>
    </aside>

    <!-- 3D IP Avatar Markers Floating on Map in Social Mode -->
    <div
      v-if="mapMode === 'social'"
      style="position: absolute; inset: 0; pointer-events: none; z-index: 15"
    >
      <div
        v-for="(u, idx) in mapUsers.slice(0, 6)"
        :key="u.userId"
        :style="{
          position: 'absolute',
          left: `${Math.min(72, Math.max(32, 48 + (u.lng - center.lng) * 500 + (idx % 2 === 0 ? -5 : 5)))}%`,
          top: `${Math.min(75, Math.max(25, 48 + (center.lat - u.lat) * 500))}%`,
          transform: 'translate(-50%, -50%)',
          pointerEvents: 'auto',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: '4px',
          cursor: 'pointer',
        }"
        @click="amapInstance?.setCenter([u.lng, u.lat])"
      >
        <div style="border-radius: 16px; padding: 3px; background: rgba(255,255,255,0.88); border: 2px solid #2563eb; box-shadow: 0 8px 24px rgba(37,99,235,0.25)">
          <Avatar3D :config="u.avatarConfig" :size="56" auto-rotate :interactive="false" />
        </div>
        <span style="background: rgba(15,23,42,0.82); color: #fff; font-size: 11px; font-weight: 700; padding: 2px 8px; border-radius: 999px">
          {{ u.nickname.split('·')[0].trim() }}
        </span>
      </div>
    </div>
  </div>
</template>
