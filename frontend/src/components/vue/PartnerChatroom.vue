<script setup lang="ts">
import { nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { v1Api } from '../../api/v1';
import type { CityChatMessage } from '../../types';
import { relativeTime, shortName } from '../../utils/human';
import AnimeAvatar from './AnimeAvatar.vue';

const props = defineProps<{
  city: string;
  signedIn: boolean;
}>();

const emit = defineEmits<{
  (e: 'requireLogin'): void;
  (e: 'openPrivateInbox'): void;
}>();

const CHANNELS = ['同频广场', '找人同行', '情报速递', '全部'] as const;
const QUICK_CHIPS = [
  '有人现在在附近喝咖啡吗？',
  '求推荐安静适合办公的店',
  '周末想组个摄影小队',
  '刚看了 VR 实景感觉很不错',
];

const channel = ref<string>('同频广场');
const messages = ref<CityChatMessage[]>([]);
const draft = ref('');
const msgType = ref<'text' | 'invite'>('text');
const sending = ref(false);
const errorMsg = ref('');
const connected = ref(false);
const pollHealthy = ref(false);
const listRef = ref<HTMLDivElement | null>(null);

let es: EventSource | null = null;
let pollTimer: number | undefined;

function scrollToBottom() {
  void nextTick(() => {
    if (listRef.value) listRef.value.scrollTop = listRef.value.scrollHeight;
  });
}

async function load(silent = false) {
  try {
    const res = await v1Api.listCityChat(props.city, channel.value);
    const prevLast = messages.value[messages.value.length - 1]?.id;
    const nextLast = res.messages[res.messages.length - 1]?.id;
    messages.value = res.messages;
    pollHealthy.value = true;
    if (!silent || prevLast !== nextLast) scrollToBottom();
  } catch {
    pollHealthy.value = false;
    if (!silent) errorMsg.value = '聊天室消息加载失败，稍后再试';
  }
}

function connectStream() {
  es?.close();
  try {
    es = new EventSource(`/api/v1/chatroom/stream?city=${encodeURIComponent(props.city)}`);
    es.onopen = () => {
      connected.value = true;
    };
    es.addEventListener('connected', () => {
      connected.value = true;
    });
    es.addEventListener('message', (evt) => {
      try {
        const incoming = JSON.parse((evt as MessageEvent).data) as CityChatMessage;
        if (channel.value !== '全部' && incoming.channel !== channel.value) return;
        if (!messages.value.some((m) => m.id === incoming.id)) {
          messages.value.push(incoming);
          scrollToBottom();
        }
      } catch {
        // ignore malformed chunk
      }
    });
    es.onerror = () => {
      connected.value = false;
    };
  } catch {
    connected.value = false;
  }
}

async function send(text?: string) {
  if (!props.signedIn) {
    emit('requireLogin');
    return;
  }
  const content = (text ?? draft.value).trim();
  if (!content || sending.value) return;
  sending.value = true;
  errorMsg.value = '';
  try {
    const res = await v1Api.postCityChat({
      city: props.city,
      channel: channel.value === '全部' ? '同频广场' : channel.value,
      content,
      msgType: msgType.value,
    });
    if (!messages.value.some((m) => m.id === res.message.id)) {
      messages.value.push(res.message);
      scrollToBottom();
    }
    if (!text) draft.value = '';
  } catch (err) {
    errorMsg.value = err instanceof Error ? err.message : '发送失败，请稍后重试';
  } finally {
    sending.value = false;
  }
}

onMounted(() => {
  void load();
  connectStream();
  pollTimer = window.setInterval(() => {
    if (!connected.value) void load(true);
  }, 5000);
});

onUnmounted(() => {
  es?.close();
  if (pollTimer) clearInterval(pollTimer);
});

watch(() => props.city, () => {
  void load();
  connectStream();
});

watch(channel, () => void load());
</script>

<template>
  <div class="glass-panel" style="padding: 18px; display: flex; flex-direction: column; gap: 12px">
    <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px">
      <div style="display: flex; align-items: center; gap: 8px">
        <span :style="{ background: connected ? '#10b981' : pollHealthy ? '#2563eb' : '#f59e0b' }" style="width: 8px; height: 8px; border-radius: 50%" />
        <strong style="font-size: 16px">{{ city }} · 同频搭子聊天室</strong>
        <span class="glass-tag" :class="connected ? 'green' : pollHealthy ? 'blue' : 'amber'">
          {{ connected ? '实时同步中' : pollHealthy ? '在线轮询同步' : '自动重连中' }}
        </span>
      </div>
      <div style="display: flex; gap: 6px; flex-wrap: wrap">
        <button
          v-for="ch in CHANNELS"
          :key="ch"
          type="button"
          class="glass-pill"
          :style="channel === ch ? { background: 'var(--accent-sapphire)', color: '#fff', borderColor: 'transparent' } : {}"
          style="font-size: 12px; padding: 4px 10px"
          @click="channel = ch"
        >
          {{ ch }}
        </button>
        <button v-if="signedIn" type="button" class="glass-btn-secondary" style="font-size: 12px; padding: 4px 10px" @click="emit('openPrivateInbox')">
          我的私信/群聊
        </button>
      </div>
    </div>

    <div
      ref="listRef"
      style="display: flex; flex-direction: column; gap: 10px; height: 340px; overflow-y: auto; padding: 12px; border-radius: 14px; background: rgba(255,255,255,0.52); border: 1px solid rgba(255,255,255,0.8)"
    >
      <div v-if="!messages.length" class="cm-note-meta" style="text-align: center; padding: 40px 0">
        这个频道刚开张，发第一句话喊醒附近同频伙伴吧。
      </div>
      <div
        v-for="m in messages"
        :key="m.id"
        style="display: flex; gap: 10px; align-items: flex-start"
      >
        <AnimeAvatar :config="m.avatarConfig" :size="36" />
        <div style="flex: 1; min-width: 0; padding: 9px 12px; border-radius: 12px; background: rgba(255,255,255,0.85); border: 1px solid rgba(226,232,240,0.7)">
          <div style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap; margin-bottom: 3px">
            <strong style="font-size: 13px">{{ shortName(m.nickname) }}</strong>
            <span class="glass-tag blue" style="font-size: 10px; padding: 1px 6px">{{ m.channel }}</span>
            <span v-if="m.msgType === 'invite'" class="glass-tag rose" style="font-size: 10px; padding: 1px 6px">组局邀约</span>
            <span class="cm-note-meta" style="margin-left: auto">{{ relativeTime(m.createdAt) }}</span>
          </div>
          <div style="font-size: 13.5px; line-height: 1.55; color: var(--ink-primary); word-break: break-word">{{ m.content }}</div>
        </div>
      </div>
    </div>

    <div style="display: flex; gap: 6px; flex-wrap: wrap">
      <button
        v-for="q in QUICK_CHIPS"
        :key="q"
        type="button"
        class="glass-pill"
        style="font-size: 11.5px; padding: 3px 9px"
        @click="draft = q"
      >
        {{ q }}
      </button>
    </div>

    <form style="display: flex; gap: 8px; flex-wrap: wrap; align-items: center" @submit.prevent="send()">
      <select v-model="msgType" class="glass-select" style="width: auto; font-size: 12px; padding: 7px 10px">
        <option value="text">聊天</option>
        <option value="invite">组局邀约</option>
      </select>
      <input
        v-model="draft"
        class="glass-input"
        style="flex: 1; min-width: 180px"
        :placeholder="signedIn ? `在 ${city} · ${channel} 说点什么…` : '登录后即可加入实时聊天室发言'"
      />
      <button type="submit" class="glass-btn-primary" :disabled="sending">
        {{ signedIn ? (sending ? '发送中…' : '发送') : '登录后发言' }}
      </button>
    </form>
    <div v-if="errorMsg" style="font-size: 12px; color: #be123c">{{ errorMsg }}</div>
  </div>
</template>
