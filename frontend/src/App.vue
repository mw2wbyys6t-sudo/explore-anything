<script setup lang="ts">
import { MotionConfig } from 'motion-v';
import { onMounted, ref } from 'vue';
import { api, getStoredToken, setStoredToken } from './api/client';
import { v1Api } from './api/v1';
import AnimeAvatar from './components/vue/AnimeAvatar.vue';
import AvatarStudioView from './components/vue/AvatarStudioView.vue';
import CityMateHeader, { type CityMateRoute } from './components/vue/CityMateHeader.vue';
import DiscoverHome from './components/vue/DiscoverHome.vue';
import ExploreMapView from './components/vue/ExploreMapView.vue';
import LoginPage from './components/vue/LoginPage.vue';
import MomentsView from './components/vue/MomentsView.vue';
import OnboardingGuide from './components/vue/OnboardingGuide.vue';
import PartnersView from './components/vue/PartnersView.vue';
import ProfileMerchantAdminView from './components/vue/ProfileMerchantAdminView.vue';
import SocialModals from './components/vue/SocialModals.vue';
import VoiceCompanionModal from './components/vue/VoiceCompanionModal.vue';
import VrSceneModal from './components/vue/VrSceneModal.vue';
import CommercialReportModal from './components/vue/CommercialReportModal.vue';
import UnifiedIntelligenceHub, { type HubTab } from './components/vue/UnifiedIntelligenceHub.vue';
import type { RuntimeConfigInfo, UserFullProfile, UserProfile } from './types';
import { toast as showToast, toastState } from './utils/human';

export interface MapFocusTarget {
  city: string;
  placeName?: string;
  lng?: number;
  lat?: number;
  routeStops?: Array<{ name: string; lng: number; lat: number }>;
}

const viewStage = ref<'login' | 'workspace'>('login');
const route = ref<CityMateRoute>('discover');
const hubTab = ref<HubTab>('reasoning');
const intelViewMode = ref<'radar' | 'vault' | undefined>(undefined);
const city = ref('杭州');
const config = ref<RuntimeConfigInfo | null>(null);
const fullUser = ref<UserFullProfile | null>(null);
const unreadNotifs = ref(0);
const agentPrompt = ref<string | undefined>(undefined);
const reasoningQuery = ref<string | undefined>(undefined);
const mapFocus = ref<MapFocusTarget | null>(null);
const activityModalId = ref<number | null>(null);
const createOpen = ref(false);
const messagesOpen = ref(false);
const activeConversationId = ref<number | null>(null);
const notificationsOpen = ref(false);
const voiceOpen = ref(false);
const vrState = ref<{ open: boolean; sceneId?: string; title?: string }>({ open: false });
const reportState = ref<{
  open: boolean;
  keyword?: string;
  tab?: 'spatial' | 'roi' | 'deep' | 'business';
  focusPoi?: { poiId?: string; name?: string; lng?: number; lat?: number } | null;
}>({ open: false });
const isochroneOverlay = ref<{ label: string; geojson: Record<string, unknown> } | null>(null);

function openVrScene(sceneId?: string, title?: string) {
  vrState.value = { open: true, sceneId, title };
}

function openCommercialReport(
  keyword?: string,
  tab?: 'spatial' | 'roi' | 'deep' | 'business',
  focusPoi?: { poiId?: string; name?: string; lng?: number; lat?: number } | null
) {
  reportState.value = { open: true, keyword, tab: tab || 'spatial', focusPoi: focusPoi || null };
}

function notify(msg: string, tone: 'ok' | 'warn' = 'ok') {
  showToast(msg, tone);
}

async function syncUser() {
  try {
    const [meRes, notifRes] = await Promise.all([v1Api.getMe(), v1Api.listNotifications()]);
    fullUser.value = meRes.user;
    unreadNotifs.value = notifRes.notifications.filter((n) => !n.isRead).length;
  } catch {
    fullUser.value = null;
  }
}

onMounted(async () => {
  config.value = await api.getConfig().catch(() => null);
  if (getStoredToken()) {
    const me = await api.authMe().catch(() => null);
    if (me?.authenticated && me.user) {
      city.value = me.user.defaultCity || '杭州';
      viewStage.value = 'workspace';
      await syncUser();
    }
  }
});

async function handleAuthenticated(user: UserProfile, message: string) {
  city.value = user.defaultCity || '杭州';
  viewStage.value = 'workspace';
  route.value = 'discover';
  notify(message);
  await syncUser();
}

async function handleLogout() {
  await api.authLogout().catch(() => {});
  setStoredToken(null);
  fullUser.value = null;
  messagesOpen.value = false;
  activeConversationId.value = null;
  notificationsOpen.value = false;
  activityModalId.value = null;
  createOpen.value = false;
  voiceOpen.value = false;
  unreadNotifs.value = 0;
  viewStage.value = 'login';
  notify('已退出登录');
}
</script>

<template>
  <MotionConfig reduced-motion="user">
  <LoginPage
    v-if="viewStage === 'login'"
    @authenticated="handleAuthenticated"
    @guest="
      viewStage = 'workspace';
      route = 'discover';
      notify('当前为访客漫游模式');
    "
  />

  <div v-else class="glass-app">
    <CityMateHeader
      :route="route"
      :city="city"
      :user="fullUser"
      :unread-notifs="unreadNotifs"
      @navigate="
        (r) => {
          if (r === 'reasoning' || r === 'trips' || r === 'intel') {
            hubTab = r;
            route = 'hub';
          } else {
            route = r;
          }
        }
      "
      @city-change="(c) => (city = c)"
      @open-messages="() => { activeConversationId = null; messagesOpen = true; }"
      @open-notifications="notificationsOpen = true"
      @open-login="viewStage = 'login'"
      @logout="handleLogout"
    />

    <DiscoverHome
      v-if="route === 'discover'"
      :city="city"
      @city-change="(c) => (city = c)"
      @navigate="
        (r) => {
          if (r === 'reasoning' || r === 'trips' || r === 'intel') {
            hubTab = r;
            route = 'hub';
          } else {
            route = r;
          }
        }
      "
      @launch-agent="
        (p, targetCity) => {
          city = targetCity;
          agentPrompt = p;
          hubTab = 'trips';
          route = 'hub';
        }
      "
      @open-activity="(id) => (activityModalId = id)"
      @open-vr="(sid, t) => openVrScene(sid, t)"
      @open-report="(kw) => openCommercialReport(kw)"
      @require-login="() => { viewStage = 'login'; }"
      @open-on-map="
        (loc) => {
          city = loc.city;
          mapFocus = loc;
          route = 'explore';
          notify(`已在探索地图定位 ${loc.city}${loc.placeName ? ' · ' + loc.placeName : ''}`);
        }
      "
    />

    <ExploreMapView
      v-else-if="route === 'explore'"
      :city="city"
      :signed-in="Boolean(fullUser)"
      :config="config"
      :avatar-config="fullUser?.avatarConfig"
      :focus-target="mapFocus"
      :isochrone-overlay="isochroneOverlay"
      @consume-focus="mapFocus = null"
      @clear-isochrone="isochroneOverlay = null"
      @city-change="(c) => (city = c)"
      @open-activity="(id) => (activityModalId = id)"
      @open-create-activity="createOpen = true"
      @open-vr="(sid, t) => openVrScene(sid, t)"
      @open-report="(kw) => openCommercialReport(kw)"
      @open-profile="(poi) => openCommercialReport(poi.name, 'deep', poi)"
      @require-login="() => { viewStage = 'login'; }"
    />

    <UnifiedIntelligenceHub
      v-else-if="route === 'hub' || route === 'reasoning' || route === 'trips' || route === 'intel'"
      :city="city"
      :signed-in="Boolean(fullUser)"
      :initial-tab="route === 'reasoning' || route === 'trips' || route === 'intel' ? route : hubTab"
      :initial-intel-view="intelViewMode"
      :initial-query="reasoningQuery"
      :initial-prompt="agentPrompt"
      @tab-change="(t) => (hubTab = t)"
      @consume-query="reasoningQuery = undefined"
      @consume-prompt="agentPrompt = undefined"
      @consume-intel-view="intelViewMode = undefined"
      @city-change="(c) => (city = c)"
      @open-activity="(id) => (activityModalId = id)"
      @open-on-map="
        (loc) => {
          city = loc.city;
          mapFocus = loc;
          route = 'explore';
          notify(`已在探索地图定位 ${loc.city}${loc.placeName ? ' · ' + loc.placeName : ''}`);
        }
      "
      @open-trip-on-map="
        (stops, targetCity) => {
          city = targetCity;
          mapFocus = { city: targetCity, routeStops: stops };
          route = 'explore';
          notify(`已在探索地图串联 ${stops.length} 个行程站点`);
        }
      "
    />

    <PartnersView
      v-else-if="route === 'partners'"
      :city="city"
      :signed-in="Boolean(fullUser)"
      @open-chat="(id) => { activeConversationId = id ?? null; messagesOpen = true; }"
      @open-activity="(id) => (activityModalId = id)"
      @open-vr="(sid, t) => openVrScene(sid, t)"
      @require-login="() => { viewStage = 'login'; }"
      @open-on-map="
        (loc) => {
          city = loc.city;
          mapFocus = loc;
          route = 'explore';
          notify(`已在探索地图定位 ${loc.city}${loc.placeName ? ' · ' + loc.placeName : ''}`);
        }
      "
    />

    <MomentsView
      v-else-if="route === 'moments'"
      :city="city"
      @open-on-map="
        (loc) => {
          city = loc.city;
          mapFocus = loc;
          route = 'explore';
          notify(`已在探索地图定位 ${loc.city}${loc.placeName ? ' · ' + loc.placeName : ''}`);
        }
      "
    />

    <AvatarStudioView
      v-else-if="route === 'avatar' && fullUser"
      :initial-config="fullUser.avatarConfig"
      :city="city"
      @saved="(cfg) => fullUser && (fullUser = { ...fullUser, avatarConfig: cfg })"
    />

    <ProfileMerchantAdminView
      :key="fullUser?.id"
      v-else-if="(route === 'profile' || route === 'merchant' || route === 'admin') && fullUser"
      :tab="route"
      :user="fullUser"
      @user-updated="(u) => (fullUser = u)"
      @navigate="
        (r) => {
          if (r === 'intel') {
            intelViewMode = 'vault';
            hubTab = 'intel';
            route = 'hub';
          } else {
            route = r;
          }
        }
      "
      @open-activity="(id) => (activityModalId = id)"
      @open-report="(kw) => openCommercialReport(kw)"
    />

    <section v-else class="glass-container" style="max-width: 560px; margin-top: 40px">
      <div class="glass-panel-strong" style="padding: 28px; text-align: center; display: flex; flex-direction: column; gap: 12px; align-items: center">
        <h3 style="margin: 0; font-size: 19px">登录后解锁完整体验</h3>
        <p style="margin: 0; font-size: 13.5px; color: var(--ink-secondary)">当前页面需要登录账号以同步你的 3D 形象、个人资料、行程与商家数据。</p>
        <div style="display: flex; gap: 10px">
          <button type="button" class="glass-btn-primary" @click="viewStage = 'login'">前往登录</button>
          <button type="button" class="glass-btn-secondary" @click="route = 'discover'">返回首页</button>
        </div>
      </div>
    </section>

    <OnboardingGuide
      @navigate="(r) => (route = r)"
      @city-change="(c) => (city = c)"
    />

    <SocialModals
      :activity-id="activityModalId"
      :create-open="createOpen"
      :messages-open="messagesOpen"
      :conversation-id="activeConversationId"
      :notifications-open="notificationsOpen"
      :city="city"
      @close-activity="activityModalId = null"
      @close-create="createOpen = false"
      @close-messages="messagesOpen = false; activeConversationId = null"
      @close-notifications="notificationsOpen = false"
      @open-vr="(sid, t) => openVrScene(sid, t)"
      @changed="() => { notify('操作已同步'); if (fullUser) void syncUser(); }"
    />

    <VrSceneModal
      :open="vrState.open"
      :scene-id="vrState.sceneId"
      :custom-title="vrState.title"
      @close="vrState.open = false"
      @open-on-map="
        (loc) => {
          city = loc.city;
          mapFocus = loc;
          route = 'explore';
          notify(`已定位至 ${loc.city} · ${loc.placeName}`);
        }
      "
    />

    <CommercialReportModal
      :open="reportState.open"
      :city="city"
      :keyword="reportState.keyword"
      :initial-tab="reportState.tab"
      :focus-poi="reportState.focusPoi"
      @close="reportState.open = false"
      @navigate="(r) => (route = r)"
      @city-change="(c) => (city = c)"
      @locate-on-map="
        (loc) => {
          city = loc.city;
          mapFocus = loc;
          route = 'explore';
          notify(`已在地图定位：${loc.placeName || loc.city}`);
        }
      "
      @draw-isochrone="
        (p) => {
          isochroneOverlay = { label: p.label, geojson: p.geojson };
          route = 'explore';
          notify(`已在地图绘制等时圈：${p.label}`);
        }
      "
    />

    <VoiceCompanionModal
      :open="voiceOpen"
      :city="city"
      :avatar-config="fullUser?.avatarConfig"
      @close="voiceOpen = false"
    />

    <button
      type="button"
      class="cm-voice-fab"
      :aria-label="`唤醒栖伴 · ${city}伴游`"
      @click="voiceOpen = true"
    >
      <span class="cm-fab-avatar">
        <AnimeAvatar :config="fullUser?.avatarConfig" :size="32" />
        <i class="cm-fab-dot" />
      </span>
      <span class="cm-fab-text">
        <strong>栖伴</strong>
        <small>{{ city }}伴游中</small>
      </span>
    </button>

    <div
      v-if="toastState"
      class="cm-toast-bar"
      role="status"
      aria-live="polite"
      :style="toastState.tone === 'warn' ? { background: 'rgba(120, 53, 15, 0.92)' } : {}"
    >
      {{ toastState.msg }}
    </div>
  </div>
  </MotionConfig>
</template>
