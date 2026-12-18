<script setup lang="ts">
import { ref, watch } from 'vue';
import { v1Api } from '../../api/v1';
import type { AvatarConfig } from '../../types';
import { relativeTime, shortName, toast } from '../../utils/human';
import AnimeAvatar from './AnimeAvatar.vue';

const props = withDefaults(
  defineProps<{
    targetType: 'place' | 'activity' | 'intel' | 'post';
    targetId: string;
    title?: string;
    placeholder?: string;
    quickChips?: string[];
  }>(),
  {
    title: '社区讨论',
    placeholder: '说说真实体验、避坑提醒或约伴提问...',
    quickChips: () => ['人少安静', '适合办公有插座', '出片好看', '求同行搭子'],
  }
);

interface CommentItem {
  id: number;
  userId: number;
  nickname: string;
  avatarConfig: AvatarConfig;
  replyToId: number | null;
  replyToName: string;
  content: string;
  likesCount: number;
  createdAt: string;
}

const comments = ref<CommentItem[]>([]);
const loading = ref(false);
const draft = ref('');
const posting = ref(false);
const replyTo = ref<{ id: number; name: string } | null>(null);

async function load() {
  if (!props.targetId) return;
  loading.value = true;
  try {
    const res = await v1Api.listCommunityComments(props.targetType, props.targetId);
    comments.value = res.comments as CommentItem[];
  } catch {
    comments.value = [];
  } finally {
    loading.value = false;
  }
}

async function submit() {
  const text = draft.value.trim();
  if (!text || posting.value) return;
  posting.value = true;
  try {
    await v1Api.addCommunityComment({
      targetType: props.targetType,
      targetId: props.targetId,
      content: text,
      replyToId: replyTo.value?.id ?? null,
      replyToName: replyTo.value?.name ?? '',
    });
    draft.value = '';
    replyTo.value = null;
    await load();
    toast('已发表评论');
  } catch {
    toast('评论发送失败，请稍后重试', 'warn');
  } finally {
    posting.value = false;
  }
}

async function like(c: CommentItem) {
  try {
    const res = await v1Api.likeCommunityComment(c.id);
    c.likesCount = res.likesCount;
  } catch {
    // ignore
  }
}

watch(() => [props.targetType, props.targetId], load, { immediate: true });
</script>

<template>
  <div
    style="
      margin-top: 8px;
      padding: 12px;
      border-radius: 14px;
      background: rgba(255, 255, 255, 0.72);
      border: 1px solid rgba(255, 255, 255, 0.9);
      display: flex;
      flex-direction: column;
      gap: 8px;
    "
  >
    <div style="display: flex; justify-content: space-between; align-items: center">
      <strong style="font-size: 12.5px; color: var(--ink-primary)">{{ title }}（{{ comments.length }}）</strong>
      <span class="cm-note-meta">真实用户交流</span>
    </div>

    <div style="display: flex; gap: 5px; flex-wrap: wrap">
      <button
        v-for="chip in quickChips"
        :key="chip"
        type="button"
        class="glass-pill"
        style="padding: 2px 8px; font-size: 11px"
        @click="draft = draft ? `${draft} ${chip}` : chip"
      >
        + {{ chip }}
      </button>
    </div>

    <div v-if="replyTo" style="display: flex; align-items: center; justify-content: space-between; font-size: 11.5px; color: #1d4ed8; background: rgba(239,246,255,0.9); padding: 4px 8px; border-radius: 8px">
      <span>正在回复 @{{ shortName(replyTo.name) }}</span>
      <button type="button" style="border: none; background: transparent; cursor: pointer; color: var(--ink-muted); font-size: 11px" @click="replyTo = null">取消</button>
    </div>

    <form style="display: flex; gap: 6px" @submit.prevent="submit">
      <input v-model="draft" class="glass-input" style="font-size: 12px; padding: 6px 10px" :placeholder="placeholder" />
      <button type="submit" class="glass-btn-primary" style="padding: 6px 12px; font-size: 12px; white-space: nowrap" :disabled="posting">
        {{ posting ? '发送中' : '评论' }}
      </button>
    </form>

    <div v-if="loading && !comments.length" class="cm-note-meta">正在加载讨论...</div>
    <div v-else-if="!comments.length" class="cm-note-meta">还没有人留过言，写第一条真实反馈吧。</div>
    <div v-else style="display: flex; flex-direction: column; gap: 8px; max-height: 220px; overflow-y: auto">
      <div
        v-for="c in comments"
        :key="c.id"
        style="display: flex; gap: 8px; align-items: flex-start; padding: 7px 8px; border-radius: 10px; background: rgba(248, 250, 252, 0.85)"
      >
        <AnimeAvatar :config="c.avatarConfig" :size="24" />
        <div style="flex: 1; min-width: 0; font-size: 12px; line-height: 1.55">
          <div style="display: flex; justify-content: space-between; align-items: center; gap: 6px">
            <strong>{{ shortName(c.nickname) }}</strong>
            <span class="cm-note-meta">{{ relativeTime(c.createdAt) }}</span>
          </div>
          <div style="color: var(--ink-secondary); word-break: break-word">
            <span v-if="c.replyToName" style="color: #2563eb; font-weight: 600">回复 @{{ shortName(c.replyToName) }}：</span>
            {{ c.content }}
          </div>
          <div style="display: flex; gap: 10px; margin-top: 3px">
            <button type="button" style="border: none; background: transparent; padding: 0; cursor: pointer; font-size: 11px; color: var(--ink-muted)" @click="like(c)">
              赞 {{ c.likesCount || '' }}
            </button>
            <button type="button" style="border: none; background: transparent; padding: 0; cursor: pointer; font-size: 11px; color: #2563eb" @click="replyTo = { id: c.id, name: c.nickname }">
              回复
            </button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
