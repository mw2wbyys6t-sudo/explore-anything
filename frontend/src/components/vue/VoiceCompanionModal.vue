<script setup lang="ts">
import { onUnmounted, ref } from 'vue';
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
const autoSpeak = ref(true);
const speaking = ref(false);
const listening = ref(false);
const thinking = ref(false);
const inputText = ref('');
const statusHint = ref('点击麦克风直接说话，或输入文字与 3D 语音搭子对话');
const messages = ref<Array<{ role: 'user' | 'assistant'; text: string }>>([
  {
    role: 'assistant',
    text: `你好呀！我是你的栖境 3D 语音旅行伙伴，目前定位在${props.city}。你可以直接用语音问我行程规划、周边好店或同频活动哦~`,
  },
]);

let stopRecFn: (() => void) | null = null;

function selectTimbre(id: VoiceTimbreId) {
  selectedTimbre.value = id;
  saveTimbre(id);
  void playTimbreSample(id, {
    onStart: () => (speaking.value = true),
    onEnd: () => (speaking.value = false),
  });
}

function toggleMic() {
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
      inputText.value = t;
    },
    onFinal: (finalText) => {
      inputText.value = finalText;
      void sendPrompt(finalText);
    },
    onEnd: () => {
      listening.value = false;
    },
    onError: (msg) => {
      statusHint.value = msg;
      listening.value = false;
    },
  });
}

async function sendPrompt(textOverride?: string) {
  const q = (textOverride ?? inputText.value).trim();
  if (!q || thinking.value) return;
  inputText.value = '';
  messages.value.push({ role: 'user', text: q });
  thinking.value = true;
  statusHint.value = '正在调用高德空间服务与 CityMate 活动库思考中...';

  try {
    const res = await v1Api.agentChat(q, props.city);
    messages.value.push({ role: 'assistant', text: res.reply });
    statusHint.value = `已完成规划（调用 ${res.toolTraces.length} 个真实工具）`;
    if (autoSpeak.value) {
      speakText(res.reply, selectedTimbre.value, {
        onStart: () => (speaking.value = true),
        onEnd: () => (speaking.value = false),
      });
    }
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : '对话请求失败';
    messages.value.push({ role: 'assistant', text: `抱歉，刚才遇到一点小问题：${errMsg}` });
    statusHint.value = errMsg;
  } finally {
    thinking.value = false;
  }
}

function replayMsg(text: string) {
  speakText(text, selectedTimbre.value, {
    onStart: () => (speaking.value = true),
    onEnd: () => (speaking.value = false),
  });
}

function handleClose() {
  stopRecFn?.();
  stopSpeaking();
  speaking.value = false;
  listening.value = false;
  emit('close');
}

onUnmounted(() => {
  stopRecFn?.();
  stopSpeaking();
});
</script>

<template>
  <div v-if="open" class="glass-modal-backdrop" @click="handleClose">
    <div
      class="glass-panel-strong glass-modal"
      style="max-width: 820px; padding: 22px"
      @click.stop
    >
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 14px">
        <div style="display: flex; align-items: center; gap: 10px">
          <span class="glass-tag rose">栖伴 · 伴游</span>
          <strong style="font-size: 16.5px">城市 3D 漫游伴侣 · 动作语音实时同步</strong>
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
          <button type="button" class="glass-btn-secondary" @click="handleClose">关闭</button>
        </div>
      </div>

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
                style="margin-top: 6px; border: none; background: transparent; color: #2563eb; font-size: 11.5px; font-weight: 600; cursor: pointer; padding: 0"
                @click="replayMsg(m.text)"
              >
                🔊 用「{{ VOICE_TIMBRES.find((t) => t.id === selectedTimbre)?.label }}」朗读
              </button>
            </div>
          </div>

          <div style="font-size: 11.5px; color: var(--ink-muted)">{{ statusHint }}</div>

          <form style="display: flex; gap: 8px" @submit.prevent="sendPrompt()">
            <button
              type="button"
              :class="listening ? 'glass-btn-primary' : 'glass-btn-secondary'"
              :style="listening ? { background: 'linear-gradient(135deg, #e11d48, #f43f5e)' } : {}"
              @click="toggleMic"
            >
              {{ listening ? '⏹ 停止说话' : '🎙️ 语音输入' }}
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
