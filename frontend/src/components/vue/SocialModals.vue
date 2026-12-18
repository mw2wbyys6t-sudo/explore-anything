<script setup lang="ts">
import { ref, watch } from 'vue';
import { v1Api } from '../../api/v1';
import type { ActivityMemberRecord, ActivityRecord } from '../../types';
import AnimeAvatar from './AnimeAvatar.vue';
import CommunityComments from './CommunityComments.vue';

const props = defineProps<{
  activityId: number | null;
  createOpen: boolean;
  messagesOpen: boolean;
  notificationsOpen: boolean;
  city: string;
}>();

const emit = defineEmits<{
  (e: 'closeActivity'): void;
  (e: 'closeCreate'): void;
  (e: 'closeMessages'): void;
  (e: 'closeNotifications'): void;
  (e: 'changed'): void;
}>();

const activity = ref<ActivityRecord | null>(null);
const members = ref<ActivityMemberRecord[]>([]);
const title = ref('');
const placeName = ref('');
const description = ref('');
const notifs = ref<Array<{ id: number; title: string; body: string }>>([]);

watch(
  () => props.activityId,
  async (id) => {
    if (!id) {
      activity.value = null;
      return;
    }
    const r = await v1Api.getActivity(id).catch(() => null);
    if (r) {
      activity.value = r.activity;
      members.value = r.members;
    }
  }
);

watch(
  () => props.notificationsOpen,
  async (open) => {
    if (open) {
      const r = await v1Api.listNotifications().catch(() => ({ notifications: [] }));
      notifs.value = r.notifications;
    }
  }
);

async function createAct() {
  if (!title.value || !placeName.value) return;
  await v1Api.createActivity({
    title: title.value,
    category: '摄影',
    placeName: placeName.value,
    city: props.city,
    description: description.value || '欢迎同频伙伴加入！',
    lng: 120.1551,
    lat: 30.2588,
  });
  title.value = '';
  placeName.value = '';
  description.value = '';
  emit('changed');
  emit('closeCreate');
}
</script>

<template>
  <!-- Activity Detail Modal -->
  <div v-if="activityId && activity" class="glass-modal-backdrop" @click="emit('closeActivity')">
    <div class="glass-panel-strong glass-modal" @click.stop>
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px">
        <span class="glass-tag blue">{{ activity.category }}</span>
        <button type="button" class="glass-btn-secondary" @click="emit('closeActivity')">关闭</button>
      </div>
      <h3 style="margin: 0 0 8px">{{ activity.title }}</h3>
      <p style="font-size: 13.5px; color: var(--ink-secondary); line-height: 1.6">{{ activity.description }}</p>
      <div style="font-size: 12.5px; color: var(--ink-muted); margin-bottom: 12px">
        地点：{{ activity.placeName }} · {{ activity.memberCount }}/{{ activity.capacity }} 人
      </div>
      <div style="display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 14px">
        <div v-for="m in members" :key="m.id" class="glass-pill" style="cursor: default">
          <AnimeAvatar :config="m.avatarConfig" :size="22" />
          <span>{{ m.nickname }}</span>
        </div>
      </div>
      <button
        type="button"
        class="glass-btn-primary"
        @click="
          v1Api.joinActivity(activity.id).then((r) => {
            activity = r.activity;
            members = r.members;
            emit('changed');
          })
        "
      >
        {{ activity.joinedByMe ? '已报名' : '立即申请加入' }}
      </button>

      <CommunityComments
        target-type="activity"
        :target-id="String(activity.id)"
        title="活动讨论区"
        placeholder="问问集合点、装备要求或提前认识下..."
        :quick-chips="['几点集合？', '新手可参加吗', '带上相机一起', '我已报名']"
      />
    </div>
  </div>

  <!-- Create Activity Modal -->
  <div v-if="createOpen" class="glass-modal-backdrop" @click="emit('closeCreate')">
    <div class="glass-panel-strong glass-modal" @click.stop>
      <h3 style="margin: 0 0 12px">发起 {{ city }} 线下活动</h3>
      <form style="display: grid; gap: 10px" @submit.prevent="createAct">
        <input v-model="title" class="glass-input" required placeholder="活动标题" />
        <input v-model="placeName" class="glass-input" required placeholder="集合地点" />
        <textarea v-model="description" class="glass-textarea" rows="3" placeholder="活动介绍..." />
        <div style="display: flex; gap: 8px; justify-content: flex-end">
          <button type="button" class="glass-btn-secondary" @click="emit('closeCreate')">取消</button>
          <button type="submit" class="glass-btn-primary">立即发布</button>
        </div>
      </form>
    </div>
  </div>

  <!-- Notifications Modal -->
  <div v-if="notificationsOpen" class="glass-modal-backdrop" @click="emit('closeNotifications')">
    <div class="glass-panel-strong glass-modal" @click.stop>
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px">
        <h3 style="margin: 0">回响 · 通知中心</h3>
        <button type="button" class="glass-btn-secondary" @click="emit('closeNotifications')">关闭</button>
      </div>
      <div v-if="notifs.length === 0" style="font-size: 13px; color: var(--ink-muted)">暂无新通知</div>
      <div v-for="n in notifs" :key="n.id" style="padding: 10px; border-radius: 12px; background: rgba(255,255,255,0.6); margin-bottom: 8px">
        <strong style="font-size: 13.5px">{{ n.title }}</strong>
        <div style="font-size: 12.5px; color: var(--ink-secondary); margin-top: 2px">{{ n.body }}</div>
      </div>
    </div>
  </div>
</template>
