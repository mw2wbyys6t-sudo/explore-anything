<script setup lang="ts">
import { nextTick, onUnmounted, ref, useId, watch } from 'vue';
import { v1Api } from '../../api/v1';
import type { AvatarConfig } from '../../types';
import {
  VOICE_TIMBRES,
  getSavedTimbre,
  playTimbreSample,
  saveTimbre,
  speakText,
  startVoiceRecognition,
  stopSpeaking,
  type VoiceTimbreId,
} from '../../utils/voiceEngine';
import Avatar3D from './Avatar3D.vue';

const props = defineProps<{
  open: boolean;
  city: string;
  avatarConfig?: Partial<AvatarConfig> | null;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
}>();

const selectedTimbre = ref<VoiceTimbreId>(getSavedTimbre());
const autoSpeak = ref(false);
const dialogRef = ref<HTMLElement | null>(null);
const closeButtonRef = ref<HTMLButtonElement | null>(null);
const titleId = useId();
const speaking = ref(false);
const listening = ref(false);
const thinking = ref(false);
const inputText = ref('');
const statusHint = ref('点击麦克风直接说话，或输入文字与 3D 语音搭子对话');
const messages = ref<Array<{ role: 'user' | 'assistant'; text: string }>>([
  {
    role: 'assistant',
    text: `你好呀！我是你的栖境 3D 语音旅行伙伴，当前选择城市为${props.city}。你可以直接用语音问我行程规划、周边好店或同频活动哦~`,
  },
]);

let stopRecFn: (() => void) | null = null;
let previousFocus: HTMLElement | null = null;
let session = 0;
let dialogActive = false;

function isCurrentSession(id: number) {
  return props.open && dialogActive && id === session;
}

function deactivateDialog() {
  if (!dialogActive) return;
  dialogActive = false;
  session++;
  stopRecFn?.();
  stopRecFn = null;
  stopSpeaking();
  speaking.value = false;
  listening.value = false;
  thinking.value = false;
  document.removeEventListener('keydown', handleDialogKeydown, true);
  const target = previousFocus;
  previousFocus = null;
  if (target?.isConnected) target.focus();
}

function handleDialogKeydown(event: KeyboardEvent) {
  if (!props.open || !dialogActive) return;
  if (event.key === 'Escape') {
    event.preventDefault();
    event.stopPropagation();
    handleClose();
    return;
  }
  if (event.key !== 'Tab') return;
  const dialog = dialogRef.value;
  if (!dialog) return;
  const focusable = Array.from(dialog.querySelectorAll<HTMLElement>(
    'a[href], button, input, select, textarea, [tabindex]'
  )).filter((element) => element.tabIndex >= 0 && !element.matches(':disabled') && element.getClientRects().length > 0);
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  const active = document.activeElement;
  if (!first || !last) {
    event.preventDefault();
    dialog.focus();
  } else if (!dialog.contains(active) || (event.shiftKey ? active === first : active === last) || active === dialog) {
    event.preventDefault();
    (event.shiftKey ? last : first).focus();
  }
}

watch(() => props.open, async (open) => {
  if (!open) {
    deactivateDialog();
    return;
  }
  const currentSession = ++session;
  dialogActive = true;
  previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  document.addEventListener('keydown', handleDialogKeydown, true);
  await nextTick();
  if (isCurrentSession(currentSession)) closeButtonRef.value?.focus();
}, { immediate: true, flush: 'sync' });

function selectTimbre(id: VoiceTimbreId) {
  selectedTimbre.value = id;
  saveTimbre(id);
  void playTimbreSample(id, {
    onStart: () => (speaking.value = true),
    onEnd: () => (speaking.value = false),
  });
}

function toggleMic() {
  if (!props.open || !dialogActive) return;
  const currentSession = session;
  if (listening.value) {
    stopRecFn?.();
    listening.value = false;
    return;
  }
  stopSpeaking();
  speaking.value = false;
  listening.value = true;
  statusHint.value = '正在聆听中... 请说出你的城市探索或旅行需求';
  stopRecFn = startVoiceRecognition({
    onInterim: (t) => {
      if (!isCurrentSession(currentSession)) return;
      inputText.value = t;
    },
    onFinal: (finalText) => {
      if (!isCurrentSession(currentSession)) return;
      inputText.value = finalText;
      void sendPrompt(finalText);
    },
    onEnd: () => {
      if (!isCurrentSession(currentSession)) return;
      listening.value = false;
    },
    onError: (msg) => {
      if (!isCurrentSession(currentSession)) return;
      statusHint.value = msg;
      listening.value = false;
    },
  });
}

async function sendPrompt(textOverride?: string) {
  const q = (textOverride ?? inputText.value).trim();
  if (!q || thinking.value || !props.open || !dialogActive) return;
  const currentSession = session;
  inputText.value = '';
  messages.value.push({ role: 'user', text: q });
  thinking.value = true;
  statusHint.value = '正在根据你的问题和当前选择城市生成建议...';

  try {
    const res = await v1Api.agentChat(q, props.city);
    if (!isCurrentSession(currentSession)) return;
    messages.value.push({ role: 'assistant', text: res.reply });
    statusHint.value = `已生成建议（${res.toolTraces.length} 条工具调用记录，信息时效性请自行核实）`;
    if (autoSpeak.value) {
      speakText(res.reply, selectedTimbre.value, {
        onStart: () => (speaking.value = true),
        onEnd: () => (speaking.value = false),
      });
    }
  } catch (err) {
    if (!isCurrentSession(currentSession)) return;
    const errMsg = err instanceof Error ? err.message : '对话请求失败';
    messages.value.push({ role: 'assistant', text: `抱歉，刚才遇到一点小问题：${errMsg}` });
    statusHint.value = errMsg;
  } finally {
    if (isCurrentSession(currentSession)) thinking.value = false;
  }
}

function replayMsg(text: string) {
  speakText(text, selectedTimbre.value, {
    onStart: () => (speaking.value = true),
    onEnd: () => (speaking.value = false),
  });
}

function handleClose() {
  deactivateDialog();
  emit('close');
}

onUnmounted(deactivateDialog);
</script>

<template>
  <div v-if="open" class="glass-modal-backdrop" @click="handleClose">
    <div
      ref="dialogRef"
      role="dialog"
      aria-modal="true"
      :aria-labelledby="titleId"
      tabindex="-1"
      class="glass-panel-strong glass-modal"
      style="max-width: 820px; padding: 22px"
      @click.stop
    >
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 14px">
        <div style="display: flex; align-items: center; gap: 10px">
          <span class="glass-tag rose">栖伴 · 伴游</span>
          <strong :id="titleId" style="font-size: 16.5px">城市 3D 漫游伴侣 · 动作语音实时同步</strong>
        </div>
        <div style="display: flex; gap: 8px; align-items: center">
          <label style="font-size: 12px; color: var(--ink-secondary); display: flex; align-items: center; gap: 5px; cursor: pointer">
            <input v-model="autoSpeak" type="checkbox" />
            自动语音回复
          </label>
          <button
            v-if="speaking"
            type="button"
            class="glass-btn-secondary"
            style="padding: 5px 10px; font-size: 12px"
            @click="
              stopSpeaking();
              speaking = false;
            "
          >
            停止播报
          </button>
          <button ref="closeButtonRef" type="button" class="glass-btn-secondary" @click="handleClose">关闭</button>
        </div>
      </div>

      <p style="font-size: 12px; color: var(--ink-secondary); line-height: 1.6; margin: 0 0 14px">
        点击麦克风才请求权限。语音识别可能使用浏览器在线服务，也可改用文字。问题和相关上下文可能发送至配置的外部智能服务。
        <a href="/privacy.html" target="_blank" rel="noopener noreferrer">隐私说明</a>
      </p>

      <!-- Timbre selector bar -->
      <div style="display: flex; gap: 6px; flex-wrap: wrap; margin-bottom: 14px; align-items: center">
        <span style="font-size: 12px; font-weight: 700; color: var(--ink-muted)">音色选择（点击试听）：</span>
        <button
          v-for="t in VOICE_TIMBRES"
          :key="t.id"
          type="button"
          :class="selectedTimbre === t.id ? 'glass-btn-primary' : 'glass-btn-secondary'"
          style="padding: 5px 11px; font-size: 12px"
          @click="selectTimbre(t.id)"
        >
          {{ t.label }}
        </button>
      </div>

      <div class="cm-voice-modal-grid">
        <!-- Left: Live Three.js 3D Companion -->
        <div
          class="glass-panel"
          style="padding: 14px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px"
        >
          <Avatar3D
            :config="avatarConfig"
            :size="210"
            camera-view="bust"
            :auto-rotate="false"
            :speaking="speaking"
            :action="speaking ? 'wave' : listening ? 'point' : 'idle'"
          />
          <div style="font-size: 12px; color: var(--ink-secondary); text-align: center">
            {{ speaking ? '正在为你语音播报...' : listening ? '正在认真听你说话...' : '随时可以和我语音对话' }}
          </div>
        </div>

        <!-- Right: Dialogue Stream & Mic Controls -->
        <div style="display: flex; flex-direction: column; gap: 10px">
          <div
            style="
              height: 250px;
              overflow-y: auto;
              padding: 12px;
              border-radius: 16px;
              background: rgba(255, 255, 255, 0.58);
              border: 1px solid rgba(255, 255, 255, 0.8);
              display: flex;
              flex-direction: column;
              gap: 10px;
            "
          >
            <div
              v-for="(m, idx) in messages"
              :key="idx"
              :style="{
                alignSelf: m.role === 'user' ? 'flex-end' : 'flex-start',
                maxWidth: '88%',
                padding: '9px 13px',
                borderRadius: '14px',
                fontSize: '13px',
                lineHeight: '1.6',
                whiteSpace: 'pre-wrap',
                background: m.role === 'user' ? '#2563eb' : 'rgba(255,255,255,0.88)',
                color: m.role === 'user' ? '#ffffff' : '#0f172a',
              }"
            >
              <div>{{ m.text }}</div>
              <button
                v-if="m.role === 'assistant'"
                type="button"
                style="margin-top: 6px; border: none; background: transparent; color: #2563eb; font-size: 11.5px; font-weight: 600; cursor: pointer; padding: 0; display: inline-flex; align-items: center; gap: 4px"
                @click="replayMsg(m.text)"
              >
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                  <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                </svg>
                用「{{ VOICE_TIMBRES.find((t) => t.id === selectedTimbre)?.label }}」朗读
              </button>
            </div>
          </div>

          <div style="font-size: 11.5px; color: var(--ink-muted)">{{ statusHint }}</div>

          <form style="display: flex; gap: 8px" @submit.prevent="sendPrompt()">
            <button
              type="button"
              :class="listening ? 'glass-btn-primary' : 'glass-btn-secondary'"
              :style="listening ? { background: 'linear-gradient(135deg, #e11d48, #f43f5e)', display: 'inline-flex', alignItems: 'center', gap: '6px' } : { display: 'inline-flex', alignItems: 'center', gap: '6px' }"
              @click="toggleMic"
            >
              <svg v-if="listening" width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <rect x="6" y="6" width="12" height="12" rx="2" />
              </svg>
              <svg v-else width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
                <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                <line x1="12" y1="19" x2="12" y2="22" />
              </svg>
              {{ listening ? '停止说话' : '语音输入' }}
            </button>
            <input
              v-model="inputText"
              class="glass-input"
              placeholder="说一句话或打字提问，如：周末杭州两天怎么玩？"
            />
            <button type="submit" class="glass-btn-primary" :disabled="thinking">
              {{ thinking ? '思考中...' : '发送' }}
            </button>
          </form>
        </div>
      </div>
    </div>
  </div>
</template>
