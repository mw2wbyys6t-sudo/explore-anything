<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, ref, watch } from 'vue';
import { v1Api } from '../../api/v1';
import type { AvatarConfig, MomentPostRecord } from '../../types';
import { relativeTime, shortName, toast } from '../../utils/human';
import AnimeAvatar from './AnimeAvatar.vue';
import EmptyState from './EmptyState.vue';
import SkeletonCards from './SkeletonCards.vue';

const props = defineProps<{ city: string }>();
const emit = defineEmits<{
  (e: 'openOnMap', loc: { city: string; placeName?: string; lng?: number; lat?: number }): void;
}>();
const posts = ref<MomentPostRecord[]>([]);
const sortBy = ref<'latest' | 'hot'>('latest');
const displayedPosts = computed(() => {
  if (sortBy.value === 'hot') {
    return [...posts.value].sort((a, b) => b.likesCount + b.commentsCount * 2 - (a.likesCount + a.commentsCount * 2));
  }
  return posts.value;
});
const content = ref('');
const placeName = ref('');
const selectedImages = ref<string[]>([]);
const readingCount = ref(0);
const fileInput = ref<HTMLInputElement | null>(null);
const lightboxUrl = ref<string | null>(null);
const loading = ref(true);
const publishing = ref(false);
const onlyCity = ref(false);
type C = { id: number; content: string; createdAt: string; nickname: string; avatarConfig: AvatarConfig };
const comments = reactive<Record<number, C[] | undefined>>({});
const drafts = reactive<Record<number, string>>({});

function replyToComment(postId: number, nickname: string) {
  const prefix = `@${shortName(nickname)} `;
  if (!drafts[postId]?.startsWith(prefix)) {
    drafts[postId] = prefix + (drafts[postId] || '');
  }
}

const PROMPTS = ['几点去人最少？', '哪道菜可以不点？', '老板是个什么样的人？', '怎么走最不绕？'];

function onKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape' && lightboxUrl.value) {
    lightboxUrl.value = null;
  }
}

function onPickImages(e: Event) {
  const input = e.target as HTMLInputElement;
  const files = Array.from(input.files || []);
  const remaining = 4 - selectedImages.value.length - readingCount.value;
  if (remaining <= 0) {
    toast('每条笔记最多上传 4 张照片', 'warn');
    input.value = '';
    return;
  }
  for (const file of files.slice(0, remaining)) {
    if (!file.type.startsWith('image/')) continue;
    if (file.size > 6 * 1024 * 1024) {
      toast(`「${file.name}」超过 6MB，请压缩后再上传`, 'warn');
      continue;
    }
    readingCount.value += 1;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string' && selectedImages.value.length < 4) {
        selectedImages.value.push(reader.result);
      }
      readingCount.value = Math.max(0, readingCount.value - 1);
    };
    reader.onerror = () => {
      readingCount.value = Math.max(0, readingCount.value - 1);
      toast(`读取「${file.name}」失败，请重试`, 'warn');
    };
    reader.readAsDataURL(file);
  }
  input.value = '';
}

function removeSelectedImage(idx: number) {
  selectedImages.value.splice(idx, 1);
}

async function load() {
  try {
    const r = await v1Api.listPosts(onlyCity.value ? props.city : undefined);
    posts.value = r.posts;
  } catch {
    toast('笔记没加载出来，稍后再刷新试试', 'warn');
  } finally {
    loading.value = false;
  }
}

onMounted(() => {
  void load();
  window.addEventListener('keydown', onKeydown);
});
onUnmounted(() => {
  window.removeEventListener('keydown', onKeydown);
});
watch([onlyCity, () => props.city], load);

async function publish() {
  if (readingCount.value > 0) {
    toast('照片正在读取中，请稍候一秒再发布', 'warn');
    return;
  }
  if (!content.value.trim() && !selectedImages.value.length) {
    toast('先写点什么或传张照片吧', 'warn');
    return;
  }
  publishing.value = true;
  try {
    const uploaded = await Promise.all(selectedImages.value.map((dataUrl) => v1Api.uploadImage(dataUrl)));
    const uploadedUrls = uploaded.map((u) => u.url);
    await v1Api.createPost({
      content: content.value.trim() || '分享一张现场照片',
      images: uploadedUrls,
      city: props.city,
      placeName: placeName.value.trim(),
    });
    content.value = '';
    placeName.value = '';
    selectedImages.value = [];
    toast('发出去了，谢谢你的分享');
    await load();
  } catch (err) {
    toast(err instanceof Error && err.message ? err.message : '要先登录才能发笔记', 'warn');
  } finally {
    publishing.value = false;
  }
}

async function like(post: MomentPostRecord) {
  try {
    const r = await v1Api.likePost(post.id);
    post.likedByMe = r.liked;
    post.likesCount += r.liked ? 1 : -1;
  } catch {
    toast('登录后才能点赞哦', 'warn');
  }
}

async function fav(post: MomentPostRecord) {
  try {
    const r = await v1Api.favoritePost(post.id);
    post.favoritedByMe = r.favorited;
    toast(r.favorited ? '收进口袋了，想去的时候翻出来' : '已取消收藏');
  } catch {
    toast('登录后才能收藏', 'warn');
  }
}

async function toggleComments(post: MomentPostRecord) {
  if (comments[post.id]) {
    comments[post.id] = undefined;
    return;
  }
  try {
    comments[post.id] = (await v1Api.getPostComments(post.id)).comments;
  } catch {
    comments[post.id] = [];
  }
}

async function sendComment(post: MomentPostRecord) {
  const text = (drafts[post.id] || '').trim();
  if (!text) return;
  try {
    await v1Api.addPostComment(post.id, text);
    drafts[post.id] = '';
    post.commentsCount += 1;
    comments[post.id] = (await v1Api.getPostComments(post.id)).comments;
    toast('回复好了');
  } catch {
    toast('登录后才能回复', 'warn');
  }
}
</script>

<template>
  <div class="glass-container" style="max-width: 860px">
    <h2 style="margin: 0 0 4px; font-size: 22px; font-weight: 800">风物 · 大家的探店笔记</h2>
    <p style="margin: 0 0 14px; font-size: 13px; color: var(--ink-secondary)">
      不用写得很好。几点去的、人多不多、哪个座位舒服——这些小事最有用。
    </p>

    <form class="glass-panel" style="padding: 18px; margin-bottom: 18px; display: flex; flex-direction: column; gap: 10px" @submit.prevent="publish">
      <textarea v-model="content" class="glass-textarea" rows="3" :placeholder="`今天在${city}去了哪？有什么想告诉下一个人的？`" />
      <div style="display: flex; gap: 6px; flex-wrap: wrap">
        <button
          v-for="p in PROMPTS"
          :key="p"
          type="button"
          class="glass-pill"
          style="font-size: 12px"
          @click="content = content ? `${content}\n${p}` : p"
        >
          {{ p }}
        </button>
      </div>
      <div v-if="selectedImages.length" style="display: flex; gap: 10px; flex-wrap: wrap">
        <div
          v-for="(img, idx) in selectedImages"
          :key="idx"
          style="position: relative; width: 82px; height: 82px; border-radius: 12px; overflow: hidden; border: 1px solid rgba(255,255,255,0.85)"
        >
          <img :src="img" alt="预览图片" style="width: 100%; height: 100%; object-fit: cover" />
          <button
            type="button"
            aria-label="移除图片"
            style="position: absolute; top: 4px; right: 4px; width: 20px; height: 20px; border-radius: 999px; border: none; background: rgba(15,23,42,0.7); color: #fff; font-size: 12px; line-height: 1; cursor: pointer"
            @click="removeSelectedImage(idx)"
          >
            ×
          </button>
        </div>
      </div>
      <div style="display: flex; gap: 10px; flex-wrap: wrap; align-items: center">
        <input ref="fileInput" type="file" accept="image/*" multiple style="display: none" @change="onPickImages" />
        <button
          type="button"
          class="glass-btn-secondary"
          style="display: inline-flex; align-items: center; gap: 6px; padding: 8px 12px; font-size: 13px"
          @click="fileInput?.click()"
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
            <circle cx="8.5" cy="8.5" r="1.5" />
            <polyline points="21 15 16 10 5 21" />
          </svg>
          上传照片 ({{ selectedImages.length }}/4)
        </button>
        <input v-model="placeName" class="glass-input" style="flex: 1; min-width: 160px" placeholder="在哪儿？比如：满觉陇路 / 某某咖啡" />
        <button type="submit" class="glass-btn-primary" :disabled="publishing || readingCount > 0">
          {{ readingCount > 0 ? '读取照片中…' : publishing ? '上传并发布中…' : '发出去' }}
        </button>
      </div>
    </form>

    <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-bottom: 12px; flex-wrap: wrap">
      <div style="display: flex; gap: 8px">
        <button type="button" class="glass-pill" :class="{ active: !onlyCity }" @click="onlyCity = false">全部城市</button>
        <button type="button" class="glass-pill" :class="{ active: onlyCity }" @click="onlyCity = true">只看{{ city }}</button>
      </div>
      <div style="display: flex; gap: 6px">
        <button type="button" class="glass-pill" :class="{ active: sortBy === 'latest' }" @click="sortBy = 'latest'">最新发布</button>
        <button type="button" class="glass-pill" :class="{ active: sortBy === 'hot' }" @click="sortBy = 'hot'">热门讨论</button>
      </div>
    </div>

    <SkeletonCards v-if="loading" :cards="2" :rows="4" />
    <EmptyState
      v-else-if="!displayedPosts.length"
      :title="`${onlyCity ? city : '这里'}还没人写过`"
      hint="你去过的那家小店，可能正是别人在找的。写第一条吧。"
      action-text="看看全部城市"
      @action="onlyCity = false"
    />

    <div v-else style="display: flex; flex-direction: column; gap: 14px">
      <article v-for="post in displayedPosts" :key="post.id" class="glass-panel" style="padding: 18px; display: flex; flex-direction: column; gap: 10px">
        <div style="display: flex; align-items: center; gap: 10px">
          <AnimeAvatar :config="post.avatarConfig" :size="38" />
          <div>
            <strong style="font-size: 14px">{{ shortName(post.nickname) }}</strong>
            <div class="cm-note-meta">
              {{ relativeTime(post.createdAt) }} · {{ post.city }}{{ post.placeName ? ` · ${post.placeName}` : '' }}
            </div>
          </div>
        </div>
        <p style="margin: 0; font-size: 14px; line-height: 1.75; white-space: pre-wrap">{{ post.content }}</p>
        <div
          v-if="post.images && post.images.length"
          style="display: grid; grid-template-columns: repeat(auto-fill, minmax(120px, 1fr)); gap: 8px; max-width: 540px"
        >
          <img
            v-for="(img, i) in post.images"
            :key="i"
            :src="img"
            alt="探店照片"
            style="width: 100%; height: 120px; object-fit: cover; border-radius: 12px; cursor: zoom-in; border: 1px solid rgba(255,255,255,0.8)"
            @click="lightboxUrl = img"
          />
        </div>
        <div style="display: flex; gap: 8px; flex-wrap: wrap">
          <button type="button" class="glass-pill" :class="{ active: post.likedByMe }" style="font-size: 12px" @click="like(post)">
            {{ post.likedByMe ? '♥' : '♡' }} {{ post.likesCount }}
          </button>
          <button type="button" class="glass-pill" style="font-size: 12px" @click="toggleComments(post)">
            回复 {{ post.commentsCount }}
          </button>
          <button type="button" class="glass-pill" :class="{ active: post.favoritedByMe }" style="font-size: 12px" @click="fav(post)">
            {{ post.favoritedByMe ? '已收藏' : '想去' }}
          </button>
          <button
            type="button"
            class="glass-pill"
            style="font-size: 12px; color: #1d4ed8"
            @click="emit('openOnMap', { city: post.city || city, placeName: post.placeName || undefined, lng: post.lng ?? undefined, lat: post.lat ?? undefined })"
          >
            在地图上看
          </button>
        </div>
        <div v-if="comments[post.id]" style="display: flex; flex-direction: column; gap: 8px; padding: 10px; border-radius: 12px; background: rgba(255,255,255,.5)">
          <div v-if="!comments[post.id]!.length" class="cm-note-meta">还没人回复，问问作者吧。</div>
          <div v-for="c in comments[post.id]" :key="c.id" style="display: flex; gap: 8px; align-items: flex-start">
            <AnimeAvatar :config="c.avatarConfig" :size="24" />
            <div style="flex: 1; font-size: 13px; line-height: 1.6">
              <div style="display: flex; justify-content: space-between; align-items: center">
                <span>
                  <strong>{{ shortName(c.nickname) }}</strong>
                  <span class="cm-note-meta"> · {{ relativeTime(c.createdAt) }}</span>
                </span>
                <button type="button" style="border: none; background: transparent; cursor: pointer; font-size: 11px; color: #2563eb" @click="replyToComment(post.id, c.nickname)">
                  @回复
                </button>
              </div>
              <div>{{ c.content }}</div>
            </div>
          </div>
          <form style="display: flex; gap: 6px" @submit.prevent="sendComment(post)">
            <input v-model="drafts[post.id]" class="glass-input" placeholder="说点什么，或者问个问题" />
            <button type="submit" class="glass-btn-primary" style="padding: 6px 12px">回复</button>
          </form>
        </div>
      </article>
    </div>

    <div
      v-if="lightboxUrl"
      role="dialog"
      aria-modal="true"
      aria-label="照片放大预览"
      style="position: fixed; inset: 0; z-index: 1200; background: rgba(15,23,42,0.78); backdrop-filter: blur(6px); display: flex; align-items: center; justify-content: center; padding: 20px; cursor: zoom-out"
      @click="lightboxUrl = null"
    >
      <button
        type="button"
        aria-label="关闭预览"
        style="position: fixed; top: 18px; right: 20px; width: 36px; height: 36px; border-radius: 999px; border: 1px solid rgba(255,255,255,0.4); background: rgba(15,23,42,0.65); color: #fff; font-size: 20px; line-height: 1; cursor: pointer"
        @click.stop="lightboxUrl = null"
      >
        ×
      </button>
      <img
        :src="lightboxUrl"
        alt="放大查看照片"
        style="max-width: 92vw; max-height: 88vh; border-radius: 14px; box-shadow: 0 24px 60px rgba(0,0,0,0.45); cursor: default"
        @click.stop
      />
    </div>
  </div>
</template>
