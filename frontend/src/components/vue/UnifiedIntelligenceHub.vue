<script setup lang="ts">
import { Motion } from 'motion-v';
import { ref, watch } from 'vue';
import IntelHubView from './IntelHubView.vue';
import ReasoningEngineView from './ReasoningEngineView.vue';
import TripsAgentView from './TripsAgentView.vue';

export type HubTab = 'reasoning' | 'trips' | 'intel';

const HUB_TABS: Array<{ id: HubTab; label: string }> = [
  { id: 'reasoning', label: '探索' },
  { id: 'trips', label: '规划' },
  { id: 'intel', label: '动态' },
];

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
            v-for="t in HUB_TABS"
            :key="t.id"
            type="button"
            role="tab"
            class="cm-motion-tab-btn"
            :aria-selected="activeTab === t.id"
            :class="{ active: activeTab === t.id }"
            @click="selectTab(t.id)"
          >
            <Motion
              v-if="activeTab === t.id"
              as="span"
              layout-id="hub-active-pill"
              class="cm-motion-tab-bg"
              :transition="{ type: 'spring', stiffness: 430, damping: 32 }"
            />
            <span style="position: relative; z-index: 1">{{ t.label }}</span>
          </button>
        </div>
      </div>
    </div>

    <Motion
      v-show="activeTab === 'reasoning'"
      :initial="{ opacity: 0.45, y: 8 }"
      :animate="activeTab === 'reasoning' ? { opacity: 1, y: 0 } : { opacity: 0.45, y: 8 }"
      :transition="{ duration: 0.22, ease: 'easeOut' }"
    >
      <ReasoningEngineView
        :city="city"
        :signed-in="signedIn"
        :initial-query="initialQuery"
        @consume-query="emit('consumeQuery')"
        @city-change="(c) => emit('cityChange', c)"
        @open-on-map="(loc) => emit('openOnMap', { city, placeName: loc.name, lng: loc.lng, lat: loc.lat })"
      />
    </Motion>

    <Motion
      v-show="activeTab === 'trips'"
      :initial="{ opacity: 0.45, y: 8 }"
      :animate="activeTab === 'trips' ? { opacity: 1, y: 0 } : { opacity: 0.45, y: 8 }"
      :transition="{ duration: 0.22, ease: 'easeOut' }"
    >
      <TripsAgentView
        :city="city"
        :signed-in="signedIn"
        :initial-prompt="initialPrompt"
        @consume-prompt="emit('consumePrompt')"
        @open-activity="(id) => emit('openActivity', id)"
        @open-trip-on-map="(stops, targetCity) => emit('openTripOnMap', stops, targetCity)"
      />
    </Motion>

    <Motion
      v-show="activeTab === 'intel'"
      :initial="{ opacity: 0.45, y: 8 }"
      :animate="activeTab === 'intel' ? { opacity: 1, y: 0 } : { opacity: 0.45, y: 8 }"
      :transition="{ duration: 0.22, ease: 'easeOut' }"
    >
      <IntelHubView
        :initial-view-mode="initialIntelView"
        @consume-view-mode="emit('consumeIntelView')"
        @open-on-map="(loc) => emit('openOnMap', loc)"
      />
    </Motion>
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
  background: rgba(241, 245, 249, 0.9);
  border: 1px solid rgba(148, 163, 184, 0.28);
  position: relative;
}
.cm-hub-tabs button {
  padding: 7px 18px;
  border-radius: 999px;
  font-size: 13px;
  font-weight: 700;
  color: var(--ink-secondary);
  transition: color 0.18s ease;
}
.cm-hub-tabs button:hover:not(.active) {
  color: #1d4ed8;
}
.cm-hub-tabs button.active {
  color: #ffffff;
}
</style>
