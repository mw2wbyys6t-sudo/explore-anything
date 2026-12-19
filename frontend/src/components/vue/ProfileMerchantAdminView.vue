<script setup lang="ts">
import { ref, watch } from 'vue';
import { v1Api } from '../../api/v1';
import type { ActivityRecord, TripRecord, UserFullProfile } from '../../types';
import Avatar3D from './Avatar3D.vue';
import type { CityMateRoute } from './CityMateHeader.vue';

const props = defineProps<{
  tab: 'profile' | 'merchant' | 'admin';
  user: UserFullProfile;
}>();

const emit = defineEmits<{
  (e: 'userUpdated', u: UserFullProfile): void;
  (e: 'navigate', r: CityMateRoute): void;
}>();

const bio = ref(props.user.bio);
const activities = ref<ActivityRecord[]>([]);
const trips = ref<TripRecord[]>([]);
const msg = ref('');
const adminStats = ref<Record<string, number> | null>(null);
const merchantStats = ref<{ publishedActivities: number; totalSignups: number; estimatedExposure: number } | null>(null);
const loading = ref(false);

async function loadTabData() {
  loading.value = true;
  msg.value = '';
  activities.value = [];
  trips.value = [];
  adminStats.value = null;
  merchantStats.value = null;
  try {
    if (props.tab === 'profile') {
      const [a, t] = await Promise.all([v1Api.listActivities(), v1Api.listTrips()]);
      activities.value = a.activities.filter((x) => x.creatorId === props.user.id || x.joinedByMe);
      trips.value = t.trips;
    } else if (props.tab === 'merchant') {
      const s = await v1Api.getMerchantStats();
      merchantStats.value = s.stats;
    } else if (props.tab === 'admin') {
      const o = await v1Api.getAdminOverview();
      adminStats.value = o.stats;
    }
  } catch (err) {
    msg.value = err instanceof Error ? err.message : '页面数据加载失败';
  } finally {
    loading.value = false;
  }
}

watch(() => [props.tab, props.user.id], loadTabData, { immediate: true });
watch(() => props.user.bio, (value) => { bio.value = value; });

const saving = ref(false);

async function saveProfile() {
  if (saving.value) return;
  saving.value = true;
  try {
    const res = await v1Api.updateMe({ bio: bio.value });
    emit('userUpdated', res.user);
    msg.value = '个人资料已更新';
  } catch (err) {
    msg.value = err instanceof Error ? err.message : '个人资料保存失败';
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <div class="glass-container">
    <p v-if="loading" role="status">正在加载页面数据…</p>
    <p v-if="msg" role="status">{{ msg }}</p>
    <template v-if="tab === 'profile'">
      <div class="glass-panel" style="padding: 22px; display: flex; align-items: center; gap: 20px; flex-wrap: wrap; margin-bottom: 20px">
        <Avatar3D :config="user.avatarConfig" :size="126" camera-view="bust" :auto-rotate="false" :interactive="false" />
        <div style="flex: 1; min-width: 220px">
          <h2 style="margin: 0; font-size: 22px">{{ user.displayName }}</h2>
          <div style="font-size: 13px; color: var(--ink-muted); margin-top: 4px">
            {{ user.email }} · 常驻 {{ user.residentCity }} · {{ user.budgetPref }}
          </div>
        </div>
        <button type="button" class="glass-btn-primary" @click="emit('navigate', 'avatar')">去 3D 形象工作室</button>
      </div>

      <div class="glass-grid-2">
        <div class="glass-panel" style="padding: 18px; display: flex; flex-direction: column; gap: 10px">
          <strong>个人简介</strong>
          <textarea v-model="bio" class="glass-textarea" rows="3" aria-label="个人简介" />
          <button type="button" class="glass-btn-primary" :disabled="saving" @click="saveProfile">{{ saving ? '保存中…' : '保存资料' }}</button>
        </div>
        <div class="glass-panel" style="padding: 18px; display: flex; flex-direction: column; gap: 8px">
          <strong>我的活动与行程（{{ activities.length }} 场活动 · {{ trips.length }} 个行程）</strong>
          <div v-for="a in activities" :key="a.id" style="padding: 8px 10px; border-radius: 10px; background: rgba(255,255,255,0.55); font-size: 13px">
            {{ a.title }} · {{ a.city }}
          </div>
          <div v-for="t in trips" :key="t.id" style="padding: 8px 10px; border-radius: 10px; background: rgba(219,234,254,0.65); font-size: 13px">
            {{ t.title }} · {{ t.stops.length }} 个站点
          </div>
        </div>
      </div>
    </template>

    <template v-else-if="tab === 'merchant'">
      <h2 style="margin: 0 0 16px">商家工作台</h2>
      <div v-if="merchantStats" class="glass-grid-3">
        <div class="glass-panel" style="padding: 18px"><span>已发布活动</span><strong style="display:block;font-size:26px">{{ merchantStats.publishedActivities }}</strong></div>
        <div class="glass-panel" style="padding: 18px"><span>累计报名人次</span><strong style="display:block;font-size:26px">{{ merchantStats.totalSignups }}</strong></div>
        <div class="glass-panel" style="padding: 18px"><span>地图预估曝光</span><strong style="display:block;font-size:26px">{{ merchantStats.estimatedExposure }}</strong></div>
      </div>
    </template>

    <template v-else>
      <h2 style="margin: 0 0 16px">平台管理后台</h2>
      <div v-if="adminStats" class="glass-grid-4">
        <div class="glass-panel" style="padding: 18px"><span>注册用户</span><strong style="display:block;font-size:24px">{{ adminStats.userCount }}</strong></div>
        <div class="glass-panel" style="padding: 18px"><span>活动总数</span><strong style="display:block;font-size:24px">{{ adminStats.actCount }}</strong></div>
        <div class="glass-panel" style="padding: 18px"><span>旅行计划</span><strong style="display:block;font-size:24px">{{ adminStats.tripCount }}</strong></div>
        <div class="glass-panel" style="padding: 18px"><span>待处理举报</span><strong style="display:block;font-size:24px">{{ adminStats.pendingReports }}</strong></div>
      </div>
    </template>
  </div>
</template>
