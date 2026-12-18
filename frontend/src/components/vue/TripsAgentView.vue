<script setup lang="ts">
import { onMounted, ref, watch } from 'vue';
import { v1Api } from '../../api/v1';
import type { AgentChatResponse, TripRecord, TripStopRecord } from '../../types';
import { userIntent } from '../../utils/human';
import {
  VOICE_TIMBRES,
  getSavedTimbre,
  saveTimbre,
  speakText,
  startVoiceRecognition,
  stopSpeaking,
  type VoiceTimbreId,
} from '../../utils/voiceEngine';

const props = defineProps<{
  city: string;
  initialPrompt?: string;
}>();

const emit = defineEmits<{
  (e: 'consumePrompt'): void;
  (e: 'openActivity', id: number): void;
  (e: 'openTripOnMap', stops: Array<{ name: string; lng: number; lat: number }>, city: string): void;
}>();

function buildDefaultPrompt() {
  const budgetText = userIntent.value?.budget === 'light' ? '300元以内' : userIntent.value?.budget === 'open' ? '1500元' : '800元';
  const paceText = userIntent.value?.pace === 'deep' ? '想多去几个经典打卡点' : '希望行程不要太赶';
  return `我准备周末去${props.city}玩两天，预算${budgetText}，喜欢美食、动漫和摄影，${paceText}。`;
}

const prompt = ref(props.initialPrompt || buildDefaultPrompt());
const loading = ref(false);
const agentResult = ref<AgentChatResponse | null>(null);
const editableStops = ref<TripStopRecord[]>([]);
const trips = ref<TripRecord[]>([]);
const msg = ref('');
const timbre = ref<VoiceTimbreId>(getSavedTimbre());
const listening = ref(false);
const speaking = ref(false);
let stopRec: (() => void) | null = null;

function toggleVoiceInput() {
  if (listening.value) {
    stopRec?.();
    listening.value = false;
    return;
  }
  listening.value = true;
  stopRec = startVoiceRecognition({
    onInterim: (t) => (prompt.value = t),
    onFinal: (t) => {
      prompt.value = t;
      void runAgent(t);
    },
    onEnd: () => (listening.value = false),
    onError: (e) => {
      msg.value = e;
      listening.value = false;
    },
  });
}

function speakReply(text: string) {
  saveTimbre(timbre.value);
  speakText(text, timbre.value, {
    onStart: () => (speaking.value = true),
    onEnd: () => (speaking.value = false),
  });
}

async function loadTrips() {
  try {
    const r = await v1Api.listTrips();
    trips.value = r.trips;
  } catch {
    // ignore
  }
}

async function runAgent(text: string) {
  loading.value = true;
  msg.value = '';
  try {
    const res = await v1Api.agentChat(text, props.city);
    agentResult.value = res;
    editableStops.value = res.suggestedTrip?.stops ?? [];
  } catch (err) {
    msg.value = err instanceof Error ? err.message : 'Agent 调用失败';
  } finally {
    loading.value = false;
  }
}

async function saveTrip() {
  if (!agentResult.value?.suggestedTrip) return;
  try {
    await v1Api.createTrip({
      title: agentResult.value.suggestedTrip.title,
      city: agentResult.value.suggestedTrip.city,
      startDate: '2026-12-20',
      endDate: '2026-12-21',
      budget: agentResult.value.suggestedTrip.budget,
      preferences: agentResult.value.extractedNeeds?.interests ?? [],
      transportMode: agentResult.value.suggestedTrip.transportMode,
      source: 'ai',
      aiSummary: agentResult.value.reply,
      budgetBasis: agentResult.value.suggestedTrip.budgetBasis,
      stops: editableStops.value,
    });
    msg.value = '已保存为个人旅行计划！';
    await loadTrips();
  } catch (err) {
    msg.value = err instanceof Error ? err.message : '请先登录后保存';
  }
}

onMounted(() => {
  void loadTrips();
  if (props.initialPrompt) {
    prompt.value = props.initialPrompt;
    void runAgent(props.initialPrompt);
    emit('consumePrompt');
  }
});

watch(
  () => props.initialPrompt,
  (val) => {
    if (val) {
      prompt.value = val;
      void runAgent(val);
      emit('consumePrompt');
    }
  }
);
</script>

<template>
  <div class="glass-container">
    <div style="margin-bottom: 16px">
      <h2 style="margin: 0; font-size: 22px; font-weight: 800">循迹 · AI 旅行规划</h2>
      <p style="margin: 4px 0 0; font-size: 13px; color: var(--ink-muted)">
        调用高德真实 POI + 路线规划 + CityMate 活动与搭子库
      </p>
    </div>

    <div class="glass-panel" style="padding: 20px; margin-bottom: 22px; display: flex; flex-direction: column; gap: 14px">
      <form
        style="display: flex; gap: 8px; padding: 6px; border-radius: 14px; background: rgba(255,255,255,0.72); border: 1px solid rgba(255,255,255,0.9)"
        @submit.prevent="prompt.trim() && runAgent(prompt.trim())"
      >
        <button
          type="button"
          :class="listening ? 'glass-btn-primary' : 'glass-btn-secondary'"
          :style="listening ? { background: 'linear-gradient(135deg,#e11d48,#f43f5e)' } : {}"
          @click="toggleVoiceInput"
        >
          {{ listening ? '⏹ 聆听中' : '🎙️ 语音说需求' }}
        </button>
        <input
          v-model="prompt"
          style="flex: 1; border: none; background: transparent; padding: 8px 10px; font-size: 13.5px; outline: none"
          placeholder="输入或语音说出旅行需求，例如：我准备在成都玩两天，预算800元..."
        />
        <select v-model="timbre" class="glass-pill" aria-label="选择播报音色" @change="saveTimbre(timbre)">
          <option v-for="t in VOICE_TIMBRES" :key="t.id" :value="t.id">{{ t.label }}</option>
        </select>
        <button type="submit" class="glass-btn-primary" :disabled="loading">
          {{ loading ? 'Agent 规划中...' : '生成 AI 旅行方案' }}
        </button>
      </form>

      <template v-if="agentResult">
        <div style="display: flex; gap: 6px; flex-wrap: wrap; align-items: center; justify-content: space-between">
          <div style="display: flex; gap: 6px; flex-wrap: wrap">
            <span v-for="(t, i) in agentResult.toolTraces" :key="i" class="glass-tag blue">
              {{ t.tool }}: {{ t.summary }}
            </span>
          </div>
          <div style="display: flex; gap: 6px">
            <button type="button" class="glass-btn-secondary" style="padding: 5px 11px; font-size: 12px" @click="speakReply(agentResult.reply)">
              🔊 语音播报方案
            </button>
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
              停止
            </button>
          </div>
        </div>
        <div style="padding: 14px; border-radius: 14px; background: rgba(255,255,255,0.62); font-size: 13.5px; line-height: 1.7; white-space: pre-wrap">
          {{ agentResult.reply }}
        </div>
        <div v-if="editableStops.length" style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px">
          <strong style="font-size: 14px">可编辑站点（{{ editableStops.length }} 个）</strong>
          <div style="display: flex; gap: 8px; flex-wrap: wrap">
            <button
              type="button"
              class="glass-btn-secondary"
              @click="
                emit(
                  'openTripOnMap',
                  editableStops.map((s) => ({ name: s.name, lng: s.lng, lat: s.lat })),
                  agentResult?.suggestedTrip?.city || city
                )
              "
            >
              在地图上串联路线 · 栖伴带路
            </button>
            <button type="button" class="glass-btn-primary" @click="saveTrip">确认保存为我的行程</button>
          </div>
        </div>
        <div class="glass-grid-2">
          <div v-for="(s, idx) in editableStops" :key="idx" class="glass-panel" style="padding: 12px; display: flex; justify-content: space-between; align-items: center">
            <div>
              <span class="glass-tag blue">Day {{ s.dayIndex }}</span>
              <strong style="margin-left: 8px; font-size: 14px">{{ s.name }}</strong>
              <div style="font-size: 12px; color: var(--ink-muted); margin-top: 2px">{{ s.category }} · 约 ¥{{ s.estimatedCost }}</div>
            </div>
            <button type="button" class="glass-btn-secondary" style="padding: 4px 8px; font-size: 12px" @click="editableStops.splice(idx, 1)">
              移除
            </button>
          </div>
        </div>
      </template>

      <div v-if="msg" style="color: var(--accent-emerald); font-weight: 600; font-size: 13px">{{ msg }}</div>
    </div>

    <h3 style="margin: 0 0 12px; font-size: 18px">我的旅行计划</h3>
    <div v-if="trips.length === 0" class="glass-panel" style="padding: 18px">暂无已保存行程，使用上方 AI 助手生成并保存即可。</div>
    <div v-else class="glass-grid-2">
      <div v-for="t in trips" :key="t.id" class="glass-panel" style="padding: 18px; display: flex; flex-direction: column; gap: 8px">
        <div style="display: flex; justify-content: space-between">
          <strong>{{ t.title }}</strong>
          <span class="glass-tag blue">{{ t.city }} · ¥{{ t.budget }}</span>
        </div>
        <div v-for="s in t.stops" :key="s.id" style="font-size: 12.5px; padding: 6px 10px; border-radius: 10px; background: rgba(255,255,255,0.55)">
          Day {{ s.dayIndex }} · {{ s.name }}
        </div>
      </div>
    </div>
  </div>
</template>
