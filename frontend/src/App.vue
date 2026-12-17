<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { api, getStoredToken, setStoredToken } from './api/client';
import { v1Api } from './api/v1';
import AvatarStudioView from './components/vue/AvatarStudioView.vue';
import CityMateHeader, { type CityMateRoute } from './components/vue/CityMateHeader.vue';
import DiscoverHome from './components/vue/DiscoverHome.vue';
import ExploreMapView from './components/vue/ExploreMapView.vue';
import IntelHubView from './components/vue/IntelHubView.vue';
import LoginPage from './components/vue/LoginPage.vue';
import MomentsView from './components/vue/MomentsView.vue';
import PartnersView from './components/vue/PartnersView.vue';
import ProfileMerchantAdminView from './components/vue/ProfileMerchantAdminView.vue';
import SocialModals from './components/vue/SocialModals.vue';
import TripsAgentView from './components/vue/TripsAgentView.vue';
import VoiceCompanionModal from './components/vue/VoiceCompanionModal.vue';
import type { RuntimeConfigInfo, UserFullProfile, UserProfile } from './types';

const viewStage = ref<'login' | 'workspace'>('login');
const route = ref<CityMateRoute>('discover');
const city = ref('杭州');
const config = ref<RuntimeConfigInfo | null>(null);
const fullUser = ref<UserFullProfile | null>(null);
const unreadNotifs = ref(0);
const agentPrompt = ref<string | undefined>(undefined);
const activityModalId = ref<number | null>(null);
const createOpen = ref(false);
const messagesOpen = ref(false);
const notificationsOpen = ref(false);
const voiceOpen = ref(false);
const toast = ref('');

function notify(msg: string) {
  toast.value = msg;
  setTimeout(() => {
    toast.value = '';
  }, 2600);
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
  config.value = await api.getRuntimeConfig().catch(() => null);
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
  viewStage.value = 'login';
  notify('已退出登录');
}
</script>

<template>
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
      @navigate="(r) => (route = r)"
      @city-change="(c) => (city = c)"
      @open-messages="messagesOpen = true"
      @open-notifications="notificationsOpen = true"
      @open-login="viewStage = 'login'"
      @logout="handleLogout"
    />

    <DiscoverHome
      v-if="route === 'discover'"
      :city="city"
      @city-change="(c) => (city = c)"
      @navigate="(r) => (route = r)"
      @launch-agent="
        (p, targetCity) => {
          city = targetCity;
          agentPrompt = p;
          route = 'trips';
        }
      "
      @open-activity="(id) => (activityModalId = id)"
    />

    <ExploreMapView
      v-else-if="route === 'explore'"
      :city="city"
      :config="config"
      @open-activity="(id) => (activityModalId = id)"
      @open-create-activity="createOpen = true"
    />

    <PartnersView
      v-else-if="route === 'partners'"
      :city="city"
      @open-chat="messagesOpen = true"
      @require-login="Boolean(fullUser)"
    />

    <TripsAgentView
      v-else-if="route === 'trips'"
      :city="city"
      :initial-prompt="agentPrompt"
      @consume-prompt="agentPrompt = undefined"
      @open-activity="(id) => (activityModalId = id)"
    />

    <MomentsView v-else-if="route === 'moments'" :city="city" />

    <IntelHubView
      v-else-if="route === 'intel'"
      @open-on-map="
        (loc) => {
          city = loc.city;
          route = 'explore';
          notify(`已定位至 ${loc.city} · ${loc.placeName}`);
        }
      "
    />

    <AvatarStudioView
      v-else-if="route === 'avatar' && fullUser"
      :initial-config="fullUser.avatarConfig"
      @saved="(cfg) => fullUser && (fullUser = { ...fullUser, avatarConfig: cfg })"
    />

    <ProfileMerchantAdminView
      v-else-if="(route === 'profile' || route === 'merchant' || route === 'admin') && fullUser"
      :tab="route"
      :user="fullUser"
      @user-updated="(u) => (fullUser = u)"
      @navigate="(r) => (route = r)"
    />

    <SocialModals
      :activity-id="activityModalId"
      :create-open="createOpen"
      :messages-open="messagesOpen"
      :notifications-open="notificationsOpen"
      :city="city"
      @close-activity="activityModalId = null"
      @close-create="createOpen = false"
      @close-messages="messagesOpen = false"
      @close-notifications="notificationsOpen = false"
      @changed="notify('操作已同步')"
    />

    <VoiceCompanionModal
      :open="voiceOpen"
      :city="city"
      :avatar-config="fullUser?.avatarConfig"
      @close="voiceOpen = false"
    />

    <button
      type="button"
      class="glass-btn-primary"
      style="
        position: fixed;
        right: 22px;
        bottom: 24px;
        z-index: 70;
        border-radius: 999px;
        padding: 11px 18px;
        font-size: 13.5px;
        background: linear-gradient(135deg, #2563eb 0%, #ec4899 100%);
        box-shadow: 0 12px 28px rgba(37, 99, 235, 0.34);
      "
      @click="voiceOpen = true"
    >
      🎙️ 3D 语音伙伴
    </button>

    <div
      v-if="toast"
      style="
        position: fixed;
        bottom: 24px;
        left: 50%;
        transform: translateX(-50%);
        z-index: 120;
        background: rgba(15, 23, 42, 0.86);
        backdrop-filter: blur(12px);
        color: #ffffff;
        padding: 9px 18px;
        border-radius: 999px;
        font-size: 13px;
        font-weight: 600;
      "
    >
      {{ toast }}
    </div>
  </div>
</template>
