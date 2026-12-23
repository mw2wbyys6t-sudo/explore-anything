<script setup lang="ts">
import { ref, watch } from 'vue';
import { v1Api } from '../../api/v1';
import type { ActivityMemberRecord, ActivityRecord, UnifiedPoi } from '../../types';
import AnimeAvatar from './AnimeAvatar.vue';
import CommunityComments from './CommunityComments.vue';

const props = defineProps<{
  activityId: number | null;
  createOpen: boolean;
  messagesOpen: boolean;
  conversationId: number | null;
  notificationsOpen: boolean;
  city: string;
}>();

const emit = defineEmits<{
  (e: 'closeActivity'): void;
  (e: 'closeCreate'): void;
  (e: 'closeMessages'): void;
  (e: 'closeNotifications'): void;
  (e: 'openVr', sceneId: string, title: string): void;
  (e: 'changed'): void;
}>();

function errorMessage(err: unknown, fallback: string) {
  return err instanceof Error ? err.message : fallback;
}

const CITY_VR_MAP: Record<string, string> = {
  杭州: 'hangzhou-westlake',
  成都: 'chengdu-yulin',
  上海: 'shanghai-westbund',
  北京: 'beijing-798',
  广州: 'chengdu-yulin',
  深圳: 'shanghai-westbund',
};

const CITY_CENTERS: Record<string, { lng: number; lat: number }> = {
  杭州: { lng: 120.1551, lat: 30.2588 },
  上海: { lng: 121.4737, lat: 31.2304 },
  成都: { lng: 104.0668, lat: 30.657 },
  北京: { lng: 116.4074, lat: 39.9042 },
  广州: { lng: 113.2644, lat: 23.1291 },
  深圳: { lng: 114.0579, lat: 22.5431 },
};

const activity = ref<ActivityRecord | null>(null);
const members = ref<ActivityMemberRecord[]>([]);
const activityEta = ref<import('../../types').EtaModeItem[]>([]);
const activityEtaLive = ref(false);
const activityLoading = ref(false);
const activityPending = ref(false);
const activityError = ref('');
const activityFeedback = ref('');
let activityRequest = 0;

watch(() => props.activityId, async (id) => {
  const request = ++activityRequest;
  activity.value = null;
  members.value = [];
  activityEta.value = [];
  activityEtaLive.value = false;
  activityError.value = '';
  activityFeedback.value = '';
  activityLoading.value = id !== null;
  if (id === null) return;
  try {
    const r = await v1Api.getActivity(id);
    if (request !== activityRequest) return;
    activity.value = r.activity;
    members.value = r.members;
    const orig = CITY_CENTERS[r.activity.city] ?? CITY_CENTERS['杭州'];
    void v1Api
      .getMultiModeEta({
        origLng: orig.lng,
        origLat: orig.lat,
        destLng: r.activity.lng,
        destLat: r.activity.lat,
        city: r.activity.city,
      })
      .then((eta) => {
        if (request !== activityRequest) return;
        activityEta.value = eta.modes;
        activityEtaLive.value = eta.hasLiveAmap;
      })
      .catch(() => {});
  } catch (err) {
    if (request === activityRequest) activityError.value = errorMessage(err, '无法加载活动详情');
  } finally {
    if (request === activityRequest) activityLoading.value = false;
  }
}, { immediate: true });

async function toggleActivityMembership() {
  if (!activity.value || activityPending.value) return;
  const id = activity.value.id;
  const leaving = activity.value.joinedByMe;
  const request = activityRequest;
  activityPending.value = true;
  activityError.value = '';
  activityFeedback.value = '';
  try {
    const r = leaving ? await v1Api.leaveActivity(id) : await v1Api.joinActivity(id);
    emit('changed');
    if (request !== activityRequest) return;
    activity.value = r.activity;
    members.value = r.members;
    activityFeedback.value = leaving ? '已退出活动' : ('message' in r && typeof r.message === 'string' ? r.message : '报名成功');
  } catch (err) {
    if (request === activityRequest) activityError.value = errorMessage(err, '活动报名操作失败');
  } finally {
    activityPending.value = false;
  }
}

const conversations = ref<Array<{ id: number; title: string; lastMessage: string; lastTime: string }>>([]);
const messages = ref<Array<{ id: number; senderId: number; senderName: string; content: string; createdAt: string }>>([]);
const selectedConversationId = ref<number | null>(null);
const messageDraft = ref('');
const conversationError = ref('');
const conversationsLoading = ref(false);
const messagesLoading = ref(false);
const sendPending = ref(false);
let conversationRequest = 0;
let messageRequest = 0;
let messageSession = 0;

async function loadConversations() {
  const request = ++conversationRequest;
  conversationsLoading.value = true;
  try {
    const r = await v1Api.listConversations();
    if (request !== conversationRequest) return;
    conversations.value = r.conversations;
    if (selectedConversationId.value === null && r.conversations[0]) {
      await selectConversation(r.conversations[0].id);
    }
  } catch (err) {
    if (request === conversationRequest) conversationError.value = errorMessage(err, '无法加载会话');
  } finally {
    if (request === conversationRequest) conversationsLoading.value = false;
  }
}

async function selectConversation(id: number) {
  if (selectedConversationId.value !== id) {
    selectedConversationId.value = id;
    messages.value = [];
    messageDraft.value = '';
  }
  const request = ++messageRequest;
  messagesLoading.value = true;
  conversationError.value = '';
  try {
    const r = await v1Api.getMessages(id);
    if (request === messageRequest) messages.value = r.messages;
  } catch (err) {
    if (request === messageRequest) conversationError.value = errorMessage(err, '无法加载消息');
  } finally {
    if (request === messageRequest) messagesLoading.value = false;
  }
}

async function refreshMessages() {
  if (conversationsLoading.value || messagesLoading.value || sendPending.value) return;
  conversationError.value = '';
  const id = selectedConversationId.value;
  await Promise.all([loadConversations(), id === null ? Promise.resolve() : selectConversation(id)]);
}

async function sendMessage() {
  if (sendPending.value || messagesLoading.value) return;
  const id = selectedConversationId.value;
  const content = messageDraft.value.trim();
  if (id === null || !content) {
    conversationError.value = id === null ? '请先选择会话' : '请输入消息内容';
    return;
  }
  const session = messageSession;
  const draft = messageDraft.value;
  sendPending.value = true;
  conversationError.value = '';
  try {
    await v1Api.sendMessage(id, content);
    if (session !== messageSession) return;
    if (selectedConversationId.value === id) {
      if (messageDraft.value === draft) messageDraft.value = '';
      await selectConversation(id);
    }
    await loadConversations();
  } catch (err) {
    if (session === messageSession) conversationError.value = errorMessage(err, '消息发送失败');
  } finally {
    sendPending.value = false;
  }
}

watch(() => [props.messagesOpen, props.conversationId] as const, ([open, id]) => {
  messageSession++;
  conversationRequest++;
  messageRequest++;
  conversationsLoading.value = false;
  messagesLoading.value = false;
  conversationError.value = '';
  conversations.value = [];
  messages.value = [];
  messageDraft.value = '';
  selectedConversationId.value = open ? id : null;
  if (open) {
    if (id !== null) void selectConversation(id);
    void loadConversations();
  }
}, { immediate: true });

const title = ref('');
const placeName = ref('');
const description = ref('');
const activityCity = ref(props.city);
watch(() => props.city, (city) => { activityCity.value = city; });
const placeResults = ref<UnifiedPoi[]>([]);
const selectedPlace = ref<UnifiedPoi | null>(null);
const placeSearchError = ref('');
const placeSearchPending = ref(false);
const placeSearchDone = ref(false);
const createError = ref('');
const createPending = ref(false);
let placeRequest = 0;

watch(() => [placeName.value, activityCity.value] as const, () => {
  placeRequest++;
  selectedPlace.value = null;
  placeResults.value = [];
  placeSearchError.value = '';
  placeSearchPending.value = false;
  placeSearchDone.value = false;
  createError.value = '';
}, { flush: 'sync' });

async function searchActivityPlaces() {
  if (placeSearchPending.value || createPending.value) return;
  const query = placeName.value.trim();
  if (!query || !activityCity.value.trim()) {
    placeSearchError.value = '请输入城市和集合地点再搜索';
    return;
  }
  const request = ++placeRequest;
  placeSearchPending.value = true;
  placeSearchDone.value = false;
  placeSearchError.value = '';
  createError.value = '';
  selectedPlace.value = null;
  placeResults.value = [];
  try {
    const r = await v1Api.searchPlaces(query, activityCity.value.trim());
    if (request !== placeRequest) return;
    placeResults.value = r.places.filter((poi) => Number.isFinite(poi.lng) && Number.isFinite(poi.lat));
    placeSearchDone.value = true;
    if (r.places.length && !placeResults.value.length) placeSearchError.value = '搜索结果缺少有效坐标，请修改地点后重试';
  } catch (err) {
    if (request === placeRequest) placeSearchError.value = errorMessage(err, '地点搜索失败');
  } finally {
    if (request === placeRequest) placeSearchPending.value = false;
  }
}

async function createAct() {
  if (createPending.value) return;
  const poi = selectedPlace.value;
  if (!title.value.trim() || !poi) {
    createError.value = '请填写活动标题，并搜索选择集合地点';
    return;
  }
  if (!Number.isFinite(poi.lng) || !Number.isFinite(poi.lat)) {
    createError.value = '该地点缺少有效坐标，请选择其他地点';
    return;
  }
  createPending.value = true;
  createError.value = '';
  try {
    await v1Api.createActivity({
      title: title.value.trim(),
      category: '摄影',
      placeName: poi.name,
      poiId: poi.id,
      city: activityCity.value.trim(),
      address: poi.address,
      description: description.value.trim() || '欢迎同频伙伴加入！',
      lng: poi.lng,
      lat: poi.lat,
    });
    title.value = '';
    placeName.value = '';
    selectedPlace.value = null;
    placeResults.value = [];
    description.value = '';
    emit('changed');
    emit('closeCreate');
  } catch (err) {
    createError.value = errorMessage(err, '活动发布失败');
  } finally {
    createPending.value = false;
  }
}

const notifs = ref<Array<{ id: number; title: string; body: string; isRead: boolean }>>([]);
const notificationError = ref('');
const notificationFeedback = ref('');
const notificationsLoading = ref(false);
const notificationPending = ref(false);
let notificationRequest = 0;

watch(() => props.notificationsOpen, async (open) => {
  const request = ++notificationRequest;
  notificationError.value = '';
  notificationFeedback.value = '';
  notificationsLoading.value = open;
  if (!open) return;
  notifs.value = [];
  try {
    const r = await v1Api.listNotifications();
    if (request === notificationRequest) notifs.value = r.notifications;
  } catch (err) {
    if (request === notificationRequest) notificationError.value = errorMessage(err, '无法加载通知');
  } finally {
    if (request === notificationRequest) notificationsLoading.value = false;
  }
}, { immediate: true });

async function markNotificationsRead() {
  if (notificationPending.value || notificationsLoading.value) return;
  const request = notificationRequest;
  notificationPending.value = true;
  notificationError.value = '';
  notificationFeedback.value = '';
  try {
    await v1Api.readAllNotifications();
    emit('changed');
    if (request !== notificationRequest) return;
    notifs.value = notifs.value.map((notification) => ({ ...notification, isRead: true }));
    notificationFeedback.value = '通知已全部标记为已读';
  } catch (err) {
    if (request === notificationRequest) notificationError.value = errorMessage(err, '标记通知已读失败');
  } finally {
    notificationPending.value = false;
  }
}
</script>

<template>
  <!-- Activity Detail Modal -->
  <div v-if="activityId !== null" class="glass-modal-backdrop" @click="emit('closeActivity')">
    <section class="glass-panel-strong glass-modal" role="dialog" aria-modal="true" aria-label="活动详情" @click.stop>
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px">
        <span class="glass-tag blue">{{ activity?.category || '活动详情' }}</span>
        <button type="button" class="glass-btn-secondary" @click="emit('closeActivity')">关闭</button>
      </div>
      <p v-if="activityLoading" role="status">正在加载活动…</p>
      <p v-if="activityError" role="alert" style="color: #be123c">{{ activityError }}</p>
      <p v-if="activityFeedback" role="status">{{ activityFeedback }}</p>
      <template v-if="activity">
        <h3 style="margin: 0 0 8px">{{ activity.title }}</h3>
        <p style="font-size: 13.5px; color: var(--ink-secondary); line-height: 1.6">{{ activity.description }}</p>
        <div style="font-size: 12.5px; color: var(--ink-muted); margin-bottom: 10px">
          地点：{{ activity.placeName }} · {{ activity.memberCount }}/{{ activity.capacity }} 人 · 人均约 ¥{{ activity.budgetPerPerson || 0 }}
        </div>
        <div v-if="activityEta.length" style="padding: 10px; border-radius: 12px; background: rgba(239,246,255,0.75); margin-bottom: 12px">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px; font-size: 12px">
            <strong>预计到达耗时（从{{ activity.city }}中心出发）</strong>
            <span class="glass-tag" :class="activityEtaLive ? 'green' : 'amber'">{{ activityEtaLive ? '实时路况测算' : '路网估算' }}</span>
          </div>
          <div style="display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; font-size: 11.5px; text-align: center">
            <div v-for="m in activityEta" :key="m.mode" style="padding: 5px; border-radius: 8px; background: rgba(255,255,255,0.8)">
              <div style="color: var(--ink-muted)">{{ m.label }}</div>
              <strong>{{ m.durationMinutes }} 分钟</strong>
            </div>
          </div>
        </div>
        <div style="display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 14px">
          <div v-for="m in members" :key="m.id" class="glass-pill" style="cursor: default">
            <AnimeAvatar :config="m.avatarConfig" :size="22" />
            <span>{{ m.nickname }}</span>
          </div>
        </div>
        <div style="display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 10px">
          <button type="button" class="glass-btn-primary" :disabled="activityPending" @click="toggleActivityMembership">
            {{ activityPending ? '正在处理…' : activity.joinedByMe ? '退出活动' : '立即申请加入' }}
          </button>
          <button
            type="button"
            class="glass-btn-secondary"
            @click="emit('openVr', CITY_VR_MAP[activity.city] || 'hangzhou-westlake', `${activity.placeName} · ${activity.title}`); emit('closeActivity')"
          >
            VR 实景先看看
          </button>
        </div>
        <CommunityComments
          target-type="activity"
          :target-id="String(activity.id)"
          title="活动讨论区"
          placeholder="问问集合点、装备要求或提前认识下..."
          :quick-chips="['几点集合？', '新手可参加吗', '带上相机一起', '我已报名']"
        />
      </template>
    </section>
  </div>

  <!-- Create Activity Modal -->
  <div v-if="createOpen" class="glass-modal-backdrop" @click="emit('closeCreate')">
    <div class="glass-panel-strong glass-modal" role="dialog" aria-modal="true" aria-label="发起线下活动" @click.stop>
      <h3 style="margin: 0 0 12px">发起 {{ activityCity }} 线下活动</h3>
      <form style="display: grid; gap: 10px" @submit.prevent="createAct">
        <input v-model="activityCity" class="glass-input" required aria-label="活动城市" placeholder="活动城市" :disabled="createPending" />
        <input v-model="title" class="glass-input" required aria-label="活动标题" placeholder="活动标题" :disabled="createPending" />
        <div style="display: flex; gap: 8px">
          <input v-model="placeName" class="glass-input" required aria-label="集合地点搜索词" placeholder="输入集合地点后搜索" :disabled="createPending" @keydown.enter.prevent="searchActivityPlaces" />
          <button type="button" class="glass-btn-secondary" :disabled="placeSearchPending || createPending || !placeName.trim()" @click="searchActivityPlaces">
            {{ placeSearchPending ? '搜索中…' : '搜索地点' }}
          </button>
        </div>
        <p v-if="placeSearchError" role="alert" style="color: #be123c; margin: 0">{{ placeSearchError }}</p>
        <p v-if="placeSearchDone && !placeResults.length && !placeSearchError" role="status" style="margin: 0">没有找到地点，请修改名称后重试。</p>
        <div v-if="placeResults.length" role="group" aria-label="选择集合地点" style="display: grid; gap: 6px; max-height: 180px; overflow-y: auto">
          <button v-for="poi in placeResults" :key="poi.id" type="button" class="glass-pill" :aria-pressed="selectedPlace?.id === poi.id" :disabled="createPending" @click="selectedPlace = poi; createError = ''">
            {{ selectedPlace?.id === poi.id ? '已选 · ' : '' }}{{ poi.name }} · {{ poi.address || poi.city }}
          </button>
        </div>
        <p v-if="selectedPlace" role="status" style="margin: 0; font-size: 12.5px">
          已选择 {{ selectedPlace.name }}，坐标 {{ selectedPlace.lng }}, {{ selectedPlace.lat }}。
        </p>
        <textarea v-model="description" class="glass-textarea" rows="3" aria-label="活动介绍" placeholder="活动介绍..." :disabled="createPending" />
        <p v-if="createError" role="alert" style="color: #be123c; margin: 0">{{ createError }}</p>
        <div style="display: flex; gap: 8px; justify-content: flex-end">
          <button type="button" class="glass-btn-secondary" @click="emit('closeCreate')">取消</button>
          <button type="submit" class="glass-btn-primary" :disabled="createPending || !selectedPlace || !title.trim()">{{ createPending ? '发布中…' : '立即发布' }}</button>
        </div>
      </form>
    </div>
  </div>

  <!-- Messages Modal -->
  <div v-if="messagesOpen" class="glass-modal-backdrop" @click="emit('closeMessages')">
    <section class="glass-panel-strong glass-modal" role="dialog" aria-modal="true" aria-label="私信与会话" aria-labelledby="messages-title" @click.stop>
      <header style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px">
        <h3 id="messages-title" style="margin: 0">私信与会话</h3>
        <div style="display: flex; gap: 8px">
          <button type="button" class="glass-btn-secondary" :disabled="conversationsLoading || messagesLoading || sendPending" @click="refreshMessages">刷新消息</button>
          <button type="button" class="glass-btn-secondary" @click="emit('closeMessages')">关闭</button>
        </div>
      </header>
      <p v-if="conversationError" role="alert" style="color: #be123c">{{ conversationError }}</p>
      <p v-if="conversationsLoading" role="status">正在加载会话…</p>
      <div v-if="!conversationsLoading && !conversations.length && selectedConversationId === null && !conversationError">暂无会话。发起同行申请后可在此继续交流。</div>
      <div v-if="conversations.length || selectedConversationId !== null" style="display: grid; grid-template-columns: minmax(120px, 0.8fr) minmax(0, 1.4fr); gap: 12px; min-height: 280px">
        <nav aria-label="会话列表" style="display: flex; flex-direction: column; gap: 6px; overflow-y: auto">
          <button v-for="c in conversations" :key="c.id" type="button" class="glass-pill" :aria-pressed="selectedConversationId === c.id" @click="selectConversation(c.id)">
            {{ selectedConversationId === c.id ? '当前 · ' : '' }}{{ c.title }}
          </button>
        </nav>
        <div style="display: flex; flex-direction: column; gap: 8px; min-width: 0">
          <div aria-live="polite" :aria-busy="messagesLoading" style="flex: 1; min-height: 180px; max-height: 320px; overflow-y: auto; display: flex; flex-direction: column; gap: 8px">
            <p v-if="messagesLoading" role="status">正在加载消息…</p>
            <p v-else-if="!messages.length && !conversationError">暂无消息，可以开始交流。</p>
            <article v-for="m in messages" :key="m.id" class="glass-panel" style="padding: 8px 10px">
              <strong>{{ m.senderName }}</strong><p style="margin: 4px 0 0; white-space: pre-wrap">{{ m.content }}</p>
            </article>
          </div>
          <form style="display: flex; gap: 8px" @submit.prevent="sendMessage">
            <input v-model="messageDraft" class="glass-input" maxlength="5000" aria-label="私信内容" placeholder="输入消息" :disabled="selectedConversationId === null || sendPending" />
            <button type="submit" class="glass-btn-primary" :disabled="selectedConversationId === null || !messageDraft.trim() || messagesLoading || sendPending">{{ sendPending ? '发送中…' : '发送' }}</button>
          </form>
        </div>
      </div>
    </section>
  </div>

  <!-- Notifications Modal -->
  <div v-if="notificationsOpen" class="glass-modal-backdrop" @click="emit('closeNotifications')">
    <div class="glass-panel-strong glass-modal" role="dialog" aria-modal="true" aria-label="回响通知中心" @click.stop>
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px">
        <h3 style="margin: 0">回响 · 通知中心</h3>
        <div style="display: flex; gap: 8px">
          <button type="button" class="glass-btn-secondary" :disabled="notificationPending || notificationsLoading" @click="markNotificationsRead">{{ notificationPending ? '处理中…' : '全部已读' }}</button>
          <button type="button" class="glass-btn-secondary" @click="emit('closeNotifications')">关闭</button>
        </div>
      </div>
      <p v-if="notificationsLoading" role="status">正在加载通知…</p>
      <p v-if="notificationError" role="alert" style="color: #be123c">{{ notificationError }}</p>
      <p v-if="notificationFeedback" role="status">{{ notificationFeedback }}</p>
      <div v-if="!notificationsLoading && !notificationError && notifs.length === 0" style="font-size: 13px; color: var(--ink-muted)">暂无新通知</div>
      <div v-for="n in notifs" :key="n.id" style="padding: 10px; border-radius: 12px; background: rgba(255,255,255,0.6); margin-bottom: 8px">
        <strong style="font-size: 13.5px">{{ n.title }}</strong>
        <span style="font-size: 12px; color: var(--ink-muted)">{{ n.isRead ? ' · 已读' : ' · 未读' }}</span>
        <div style="font-size: 12.5px; color: var(--ink-secondary); margin-top: 2px">{{ n.body }}</div>
      </div>
    </div>
  </div>
</template>
