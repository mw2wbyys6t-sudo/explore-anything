<script setup lang="ts">
import { onMounted, ref, watch } from 'vue';
import { v1Api } from '../../api/v1';
import type { PartnerRecommendation } from '../../types';
import AnimeAvatar from './AnimeAvatar.vue';

const props = defineProps<{ city: string; signedIn: boolean }>();
const emit = defineEmits<{
  (e: 'openChat', convId?: number): void;
  (e: 'requireLogin'): void;
  (e: 'openOnMap', loc: { city: string; placeName?: string }): void;
}>();

const filterCity = ref(props.city);
const interest = ref('全部');
const items = ref<PartnerRecommendation[]>([]);
const toast = ref('');

const INTEREST_FILTERS = ['全部', '摄影', '动漫', '美食', '咖啡社交', '看展', '运动', '旅游'];

async function load() {
  try {
    const res = await v1Api.getMatchingRecommendations({
      city: filterCity.value === '全部' ? undefined : filterCity.value,
      interest: interest.value === '全部' ? undefined : interest.value,
    });
    items.value = res.recommendations;
  } catch {
    // ignore
  }
}

onMounted(load);
watch(() => props.city, (c) => { filterCity.value = c; });
watch([filterCity, interest], load);

const pendingPartner = ref<number | null>(null);

async function applyPartner(userId: number, name: string) {
  if (!props.signedIn) {
    emit('requireLogin');
    return;
  }
  if (pendingPartner.value !== null) return;
  pendingPartner.value = userId;
  try {
    const res = await v1Api.sendPartnerRequest(userId, `你好 ${name.split('·')[0].trim()}，看到我们兴趣很同频，想约一起城市探索！`);
    toast.value = `已向 ${name.split('·')[0].trim()} 发送同行申请`;
    await load();
    emit('openChat', res.conversationId);
  } catch (err) {
    toast.value = err instanceof Error ? err.message : '同行申请失败，请重试';
  } finally {
    pendingPartner.value = null;
  }
}
</script>

<template>
  <div class="glass-container">
    <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 14px; flex-wrap: wrap; gap: 10px">
      <div>
        <h2 style="margin: 0; font-size: 22px; font-weight: 800">同频 · 找搭子</h2>
        <p style="margin: 4px 0 0; font-size: 13px; color: var(--ink-muted)">
          匹配公式：0.35×兴趣 + 0.30×时间 + 0.20×目的地 + 0.15×预算
        </p>
      </div>
      <select v-model="filterCity" class="glass-select" style="width: 130px">
        <option value="全部">全部城市</option>
        <option value="杭州">杭州</option>
        <option value="上海">上海</option>
        <option value="成都">成都</option>
        <option value="北京">北京</option>
      </select>
    </div>

    <div style="display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 16px">
      <button
        v-for="tag in INTEREST_FILTERS"
        :key="tag"
        type="button"
        :class="interest === tag ? 'glass-btn-primary' : 'glass-btn-secondary'"
        style="padding: 5px 12px; font-size: 12.5px"
        @click="interest = tag"
      >
        {{ tag }}
      </button>
    </div>

    <div v-if="toast" class="glass-panel" style="padding: 10px 14px; margin-bottom: 14px; color: var(--accent-sapphire); font-weight: 600">
      {{ toast }}
    </div>

    <div class="glass-grid-3">
      <div v-for="p in items" :key="p.user.id" class="glass-panel" style="padding: 18px; display: flex; flex-direction: column; gap: 10px">
        <div style="display: flex; gap: 12px; align-items: center">
          <AnimeAvatar :config="p.user.avatarConfig" :size="54" />
          <div style="flex: 1">
            <div style="display: flex; justify-content: space-between; align-items: center">
              <strong style="font-size: 15px">{{ p.user.displayName }}</strong>
              <span class="glass-tag rose">同频 {{ p.score }}%</span>
            </div>
            <div style="font-size: 12px; color: var(--ink-muted); margin-top: 2px">
              {{ p.user.residentCity }} · {{ p.user.budgetPref }}
            </div>
          </div>
        </div>
        <p style="margin: 0; font-size: 13px; color: var(--ink-secondary)">{{ p.user.bio }}</p>
        <div style="display: flex; gap: 6px; flex-wrap: wrap">
          <span v-for="tag in p.user.interests" :key="tag" class="glass-tag blue">{{ tag }}</span>
        </div>
        <div style="display: flex; gap: 8px; margin-top: auto">
          <button type="button" class="glass-btn-primary" style="flex: 1" :disabled="pendingPartner !== null" @click="applyPartner(p.user.id, p.user.displayName)">
            {{ p.relationStatus === 'requested' ? '已申请 · 发私信' : '申请同行' }}
          </button>
          <button
            type="button"
            class="glass-btn-secondary"
            @click="emit('openOnMap', { city: p.user.residentCity || city, placeName: p.user.displayName })"
          >
            地图看附近
          </button>
        </div>
      </div>
    </div>
  </div>
</template>
