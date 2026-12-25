<script setup lang="ts">
import { ref, watch } from 'vue';
import IntelHubView from './IntelHubView.vue';
import ReasoningEngineView from './ReasoningEngineView.vue';
import TripsAgentView from './TripsAgentView.vue';

export type HubTab = 'reasoning' | 'trips' | 'intel';

const props = defineProps<{
  city: string;
  signedIn: boolean;
  initialTab?: HubTab;
  initialIntelView?: 'radar' | 'vault';
  initialQuery?: string;
  initialPrompt?: string;
}>();

const emit = defineEmits<{
  (e: 'cityChange', city: string): void;
  (e: 'consumeQuery'): void;
  (e: 'consumePrompt'): void;
  (e: 'consumeIntelView'): void;
  (e: 'openActivity', id: number): void;
  (e: 'openOnMap', loc: { city: string; placeName?: string; lng?: number; lat?: number }): void;
  (e: 'openTripOnMap', stops: Array<{ name: string; lng: number; lat: number }>, city: string): void;
  (e: 'tabChange', tab: HubTab): void;
}>();

const activeTab = ref<HubTab>(props.initialTab || 'reasoning');

watch(
  () => props.initialTab,
  (next) => {
    if (next) activeTab.value = next;
  },
);

watch(
  () => props.initialQuery,
  (q) => {
    if (q && q.trim()) activeTab.value = 'reasoning';
  },
);

watch(
  () => props.initialPrompt,
  (p) => {
    if (p && p.trim()) activeTab.value = 'trips';
  },
);

function selectTab(tab: HubTab) {
  activeTab.value = tab;
  emit('tabChange', tab);
}
</script>

<template>
  <div class="cm-hub-shell">
    <div class="glass-container" style="padding-bottom: 0">
      <div class="glass-panel-strong cm-hub-bar">
        <div style="display: flex; flex-direction: column; gap: 2px">
          <strong style="font-size: 16px; color: var(--ink-primary)">灵枢 · 智汇</strong>
          <span class="cm-note-meta">查机会、做规划、看新鲜事，从想法到出发一次搞定</span>
        </div>

        <div class="cm-hub-tabs" role="tablist" aria-label="智汇功能切换">
          <button
            type="button"
            role="tab"
            :aria-selected="activeTab === 'reasoning'"
            :class="{ active: activeTab === 'reasoning' }"
            @click="selectTab('reasoning')"
          >
            探索
          </button>
          <button
            type="button"
            role="tab"
            :aria-selected="activeTab === 'trips'"
            :class="{ active: activeTab === 'trips' }"
            @click="selectTab('trips')"
          >
            规划
          </button>
          <button
            type="button"
            role="tab"
            :aria-selected="activeTab === 'intel'"
            :class="{ active: activeTab === 'intel' }"
            @click="selectTab('intel')"
          >
            动态
          </button>
        </div>
      </div>
    </div>

    <ReasoningEngineView
      v-show="activeTab === 'reasoning'"
      :city="city"
      :signed-in="signedIn"
      :initial-query="initialQuery"
      @consume-query="emit('consumeQuery')"
      @city-change="(c) => emit('cityChange', c)"
      @open-on-map="(loc) => emit('openOnMap', { city, placeName: loc.name, lng: loc.lng, lat: loc.lat })"
    />

    <TripsAgentView
      v-show="activeTab === 'trips'"
      :city="city"
      :signed-in="signedIn"
      :initial-prompt="initialPrompt"
      @consume-prompt="emit('consumePrompt')"
      @open-activity="(id) => emit('openActivity', id)"
      @open-trip-on-map="(stops, targetCity) => emit('openTripOnMap', stops, targetCity)"
    />

    <IntelHubView
      v-show="activeTab === 'intel'"
      :initial-view-mode="initialIntelView"
      @consume-view-mode="emit('consumeIntelView')"
      @open-on-map="(loc) => emit('openOnMap', loc)"
    />
  </div>
</template>

<style scoped>
.cm-hub-shell {
  display: flex;
  flex-direction: column;
}
.cm-hub-bar {
  padding: 12px 18px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}
.cm-hub-tabs {
  display: inline-flex;
  gap: 4px;
  padding: 4px;
  border-radius: 999px;
  background: rgba(241, 245, 249, 0.88);
  border: 1px solid rgba(148, 163, 184, 0.28);
}
.cm-hub-tabs button {
  border: none;
  background: transparent;
  padding: 7px 16px;
  border-radius: 999px;
  font-size: 13px;
  font-weight: 700;
  color: var(--ink-secondary);
  cursor: pointer;
  white-space: nowrap;
  transition: all 0.18s ease;
}
.cm-hub-tabs button.active {
  background: linear-gradient(135deg, #2563eb, #1d4ed8);
  color: #ffffff;
  box-shadow: 0 4px 12px rgba(37, 99, 235, 0.24);
}
</style>
