<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { v1Api } from '../../api/v1';
import type { MomentPostRecord } from '../../types';
import AnimeAvatar from './AnimeAvatar.vue';

const props = defineProps<{ city: string }>();
const posts = ref<MomentPostRecord[]>([]);
const content = ref('');
const placeName = ref('');
const msg = ref('');

async function load() {
  try {
    const r = await v1Api.listPosts();
    posts.value = r.posts;
  } catch {
    // ignore
  }
}

onMounted(load);

async function publish() {
  if (!content.value.trim()) return;
  try {
    await v1Api.createPost({ content: content.value.trim(), city: props.city, placeName: placeName.value.trim() });
    content.value = '';
    placeName.value = '';
    await load();
  } catch (err) {
    msg.value = err instanceof Error ? err.message : '请先登录';
  }
}
</script>

<template>
  <div class="glass-container" style="max-width: 860px">
    <h2 style="margin: 0 0 14px; font-size: 22px; font-weight: 800">风物 · 城市动态</h2>

    <form class="glass-panel" style="padding: 18px; margin-bottom: 18px; display: flex; flex-direction: column; gap: 10px" @submit.prevent="publish">
      <textarea v-model="content" class="glass-textarea" rows="3" :placeholder="`记录在 ${city} 的拾光瞬间...`" />
      <div style="display: flex; gap: 10px">
        <input v-model="placeName" class="glass-input" placeholder="关联地点（可选）" />
        <button type="submit" class="glass-btn-primary">发布动态</button>
      </div>
    </form>

    <div v-if="msg" style="color: var(--accent-rose); margin-bottom: 12px; font-size: 13px">{{ msg }}</div>

    <div style="display: flex; flex-direction: column; gap: 14px">
      <div v-for="post in posts" :key="post.id" class="glass-panel" style="padding: 18px; display: flex; flex-direction: column; gap: 10px">
        <div style="display: flex; align-items: center; gap: 10px">
          <AnimeAvatar :config="post.avatarConfig" :size="38" />
          <div>
            <strong style="font-size: 14px">{{ post.nickname }}</strong>
            <div style="font-size: 12px; color: var(--ink-muted)">{{ post.city }} {{ post.placeName ? `· ${post.placeName}` : '' }}</div>
          </div>
        </div>
        <p style="margin: 0; font-size: 14px; line-height: 1.65">{{ post.content }}</p>
        <div style="display: flex; gap: 10px">
          <button type="button" class="glass-btn-secondary" style="padding: 5px 12px; font-size: 12px" @click="v1Api.likePost(post.id).then(load)">
            点赞 ({{ post.likesCount }})
          </button>
          <button type="button" class="glass-btn-secondary" style="padding: 5px 12px; font-size: 12px" @click="v1Api.favoritePost(post.id).then(load)">
            {{ post.favoritedByMe ? '已收藏' : '收藏' }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>
