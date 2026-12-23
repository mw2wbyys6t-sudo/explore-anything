<script setup lang="ts">
import { onMounted, ref, watch } from 'vue';
import { v1Api } from '../../api/v1';
import type { PartnerRecommendation, RadarBlip } from '../../types';
import AnimeAvatar from './AnimeAvatar.vue';
import NearbyRadarPanel from './NearbyRadarPanel.vue';
import PartnerChatroom from './PartnerChatroom.vue';

const props = defineProps<{ city: string; signedIn: boolean }>();
const emit = defineEmits<{
  (e: 'openChat', convId?: number): void;
  (e: 'openActivity', id: number): void;
  (e: 'openVr', sceneId: string, title: string): void;
  (e: 'requireLogin'): void;
  (e: 'openOnMap', loc: { city: string; placeName?: string; lng?: number; lat?: number }): void;
}>();

const activeTab = ref<'match' | 'chatroom' | 'radar'>('match');
const filterCity = ref(props.city);
const interest = ref('全部');
const items = ref<PartnerRecommendation[]>([]);
const toast = ref('');

const INTEREST_FILTERS = ['全部', '摄影', '动漫', '美食', '咖啡社交', '看展', '运动', '旅游'];

const CITY_VR_MAP: Record<string, string> = {
  杭州: 'hangzhou-westlake',
  成都: 'chengdu-yulin',
  上海: 'shanghai-westbund',
  北京: 'beijing-798',
};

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
watch(() => props.city, (c) => {
  filterCity.value = c;
});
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

function handleGreetFromRadar(blip: RadarBlip) {
  void applyPartner(blip.refId, blip.name);
}
</script>

<template>
  <div class="glass-container">
    <!-- Value Proposition Header -->
    <div class="glass-panel-strong" style="padding: 20px 22px; margin-bottom: 16px; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 14px">
      <div style="max-width: 680px">
        <div style="display: flex; gap: 6px; flex-wrap: wrap; margin-bottom: 6px">
          <span class="glass-tag blue">打破活动信息封闭</span>
          <span class="glass-tag green">多方式到达耗时估算</span>
          <span class="glass-tag amber">VR 实景免跑空</span>
        </div>
        <h2 style="margin: 0; font-size: 22px; font-weight: 800">同频 · 搭子、聊天室与实时雷达</h2>
        <p style="margin: 4px 0 0; font-size: 13px; color: var(--ink-secondary); line-height: 1.6">
          一站汇总同城搭子、实时聊天室、开放活动与附近雷达——出门前先算清楚要花多久到达，还能用 VR 360° 全景提前看现场环境。
        </p>
      </div>
      <div style="display: flex; gap: 8px; flex-wrap: wrap; align-items: center">
        <button type="button" class="glass-btn-secondary" style="display: inline-flex; align-items: center; gap: 6px" @click="emit('openVr', CITY_VR_MAP[props.city] || 'hangzhou-westlake', `${props.city}实景全景`)">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" />
            <circle cx="12" cy="12" r="3" />
          </svg>
          VR 实景预览
        </button>
        <select v-model="filterCity" class="glass-select" style="width: 120px">
          <option value="全部">全部城市</option>
          <option value="杭州">杭州</option>
          <option value="上海">上海</option>
          <option value="成都">成都</option>
          <option value="北京">北京</option>
          <option value="广州">广州</option>
          <option value="深圳">深圳</option>
        </select>
      </div>
    </div>

    <!-- Main Sub-Tabs inside Partners -->
    <div style="display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 16px">
      <button
        type="button"
        :class="activeTab === 'match' ? 'glass-btn-primary' : 'glass-btn-secondary'"
        style="display: inline-flex; align-items: center; gap: 6px"
        @click="activeTab = 'match'"
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
          <circle cx="9" cy="7" r="4" />
          <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
          <path d="M16 3.13a4 4 0 0 1 0 7.75" />
        </svg>
        同频搭子
      </button>
      <button
        type="button"
        :class="activeTab === 'chatroom' ? 'glass-btn-primary' : 'glass-btn-secondary'"
        style="display: inline-flex; align-items: center; gap: 6px"
        @click="activeTab = 'chatroom'"
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
        </svg>
        实时聊天室
      </button>
      <button
        type="button"
        :class="activeTab === 'radar' ? 'glass-btn-primary' : 'glass-btn-secondary'"
        style="display: inline-flex; align-items: center; gap: 6px"
        @click="activeTab = 'radar'"
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="9" />
          <circle cx="12" cy="12" r="5" />
          <path d="M12 12l4-4" />
        </svg>
        附近实时雷达
      </button>
    </div>

    <div v-if="toast" class="glass-panel" style="padding: 10px 14px; margin-bottom: 14px; color: var(--accent-sapphire); font-weight: 600">
      {{ toast }}
    </div>

    <!-- Tab 1: Matching Partners -->
    <template v-if="activeTab === 'match'">
      <div style="display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 14px; align-items: center">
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
        <span style="margin-left: auto; font-size: 11.5px; color: var(--ink-muted)">
          匹配公式：0.35×兴趣 + 0.30×时间 + 0.20×目的地 + 0.15×预算
        </span>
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
          <div style="display: flex; gap: 6px; margin-top: auto; flex-wrap: wrap">
            <button type="button" class="glass-btn-primary" style="flex: 1; min-width: 110px" :disabled="pendingPartner !== null" @click="applyPartner(p.user.id, p.user.displayName)">
              {{ p.relationStatus === 'requested' ? '已申请 · 发私信' : '申请同行' }}
            </button>
            <button
              type="button"
              class="glass-btn-secondary"
              style="padding: 6px 10px; font-size: 12px"
              @click="emit('openOnMap', { city: p.user.residentCity || city, placeName: p.user.displayName })"
            >
              地图定位
            </button>
            <button
              type="button"
              class="glass-btn-secondary"
              style="padding: 6px 10px; font-size: 12px"
              @click="activeTab = 'chatroom'"
            >
              进聊天室
            </button>
          </div>
        </div>
      </div>
    </template>

    <!-- Tab 2: Live City Chatroom -->
    <PartnerChatroom
      v-else-if="activeTab === 'chatroom'"
      :city="filterCity === '全部' ? city : filterCity"
      :signed-in="signedIn"
      @require-login="emit('requireLogin')"
      @open-private-inbox="emit('openChat')"
    />

    <!-- Tab 3: Live Nearby Radar -->
    <NearbyRadarPanel
      v-else-if="activeTab === 'radar'"
      :city="filterCity === '全部' ? city : filterCity"
      :signed-in="signedIn"
      @open-vr="(sid, t) => emit('openVr', sid, t)"
      @open-on-map="(loc) => emit('openOnMap', loc)"
      @open-activity="(id) => emit('openActivity', id)"
      @greet-user="handleGreetFromRadar"
      @require-login="emit('requireLogin')"
    />
  </div>
</template>
