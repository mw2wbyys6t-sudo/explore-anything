<script setup lang="ts">
import { nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { qianyuApi, v1Api } from '../../api/v1';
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
  signedIn: boolean;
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
const memoryState = ref<{
  identity: string;
  preferredCities: string[];
  favoriteTags: string[];
  dislikedTags: string[];
  budgetPref: string;
  pacePref: string;
  customNotes: string[];
} | null>(null);
const chatHistory = ref<Array<{ id: number; role: 'user' | 'assistant'; content: string; sources: string[] }>>([]);
const msg = ref('');
const timbre = ref<VoiceTimbreId>(getSavedTimbre());
const listening = ref(false);
const speaking = ref(false);
let stopRec: (() => void) | null = null;

const chatBoxRef = ref<HTMLElement | null>(null);

function scrollChatBottom() {
  void nextTick(() => {
    if (chatBoxRef.value) {
      chatBoxRef.value.scrollTop = chatBoxRef.value.scrollHeight;
    }
  });
}

const QUICK_ASKS = [
  '杭州哪家咖啡适合带电脑办公？',
  '推荐杭州两个适合看书的地方',
  '记住我喜欢人少安静的地方',
  '你还记得我喜欢什么吗？',
  '帮我规划周末两天杭州慢游行程',
];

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
  if (!props.signedIn) return;
  try {
    const r = await v1Api.listTrips();
    trips.value = r.trips;
  } catch {
    // ignore
  }
}

async function loadMemory() {
  if (!props.signedIn) return;
  try {
    const r = await v1Api.getAgentMemory();
    memoryState.value = r.memory;
    chatHistory.value = r.history;
    scrollChatBottom();
  } catch {
    // ignore
  }
}

const clearingMemory = ref(false);

async function clearHistory() {
  if (clearingMemory.value || loading.value) return;
  clearingMemory.value = true;
  try {
    await v1Api.clearAgentMemory(false);
    chatHistory.value = [];
    agentResult.value = null;
  } catch (err) {
    msg.value = err instanceof Error ? err.message : '清空对话失败';
  } finally {
    clearingMemory.value = false;
  }
}

async function clearPreferences() {
  if (clearingMemory.value || loading.value) return;
  clearingMemory.value = true;
  try {
    await v1Api.clearAgentMemory(true);
    memoryState.value = null;
    chatHistory.value = [];
    agentResult.value = null;
    msg.value = '已清除保存的长期偏好与对话';
  } catch (err) {
    msg.value = err instanceof Error ? err.message : '清除长期偏好失败';
  } finally {
    clearingMemory.value = false;
  }
}

async function runAgent(text: string) {
  const clean = text.trim();
  if (!clean || loading.value || clearingMemory.value) return;
  loading.value = true;
  msg.value = '';
  // Optimistically show the user message and scroll right to the newest turn
  const tempId = -Date.now();
  chatHistory.value = [...chatHistory.value, { id: tempId, role: 'user', content: clean, sources: [] }];
  prompt.value = '';
  scrollChatBottom();
  try {
    const res = await v1Api.agentChat(clean, props.city);
    agentResult.value = res;
    editableStops.value = res.suggestedTrip?.stops ?? [];
    if (props.signedIn) {
      await loadMemory();
    } else {
      chatHistory.value = [
        ...chatHistory.value,
        { id: tempId - 1, role: 'assistant', content: res.reply, sources: res.knowledgeSources ?? [] },
      ];
      scrollChatBottom();
    }
  } catch (err) {
    chatHistory.value = chatHistory.value.filter((t) => t.id !== tempId);
    prompt.value = clean;
    msg.value = err instanceof Error ? err.message : '对话请求暂时失败，请稍后重试';
  } finally {
    loading.value = false;
  }
}

async function saveTrip() {
  if (!agentResult.value?.suggestedTrip) return;
  try {
    const start = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
    const end = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);
    await v1Api.createTrip({
      title: agentResult.value.suggestedTrip.title,
      city: agentResult.value.suggestedTrip.city,
      startDate: start,
      endDate: end,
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

const shareBusy = ref(false);
const sharedMapInfo = ref<{ url?: string; qrUrl?: string; raw?: string } | null>(null);

async function sharePersonalMap() {
  if (!editableStops.value.length || shareBusy.value) return;
  shareBusy.value = true;
  msg.value = '';
  try {
    const stops = editableStops.value.slice(0, 16).filter((s) => s.poiId && s.lng && s.lat);
    if (!stops.length) {
      msg.value = '当前站点缺少有效点位编码，请先重新生成实景路线';
      return;
    }
    const targetCity = agentResult.value?.suggestedTrip?.city || props.city;
    const title = agentResult.value?.suggestedTrip?.title || `${targetCity}探索路线`;
    const res = await qianyuApi.createPersonalMap({
      orgName: `栖境 · ${title}`,
      city: targetCity,
      lineList: [
        {
          title,
          pointInfoList: stops.map((s) => ({
            name: s.name,
            lon: s.lng,
            lat: s.lat,
            poiId: s.poiId,
          })),
        },
      ],
    });
    const d = (res.data || {}) as Record<string, unknown>;
    const url = String(d.url ?? d.shareUrl ?? d.mapUrl ?? d.h5Url ?? d.shortUrl ?? '');
    const qrUrl = String(d.qrcode ?? d.qrCodeUrl ?? d.qr_url ?? '');
    sharedMapInfo.value = { url, qrUrl, raw: url ? '' : JSON.stringify(d).slice(0, 200) };
    msg.value = url ? '已生成可分享路线地图与二维码！' : '已提交生成可分享路线地图';
  } catch (err) {
    msg.value = err instanceof Error ? err.message : '请先登录后生成分享路线图';
  } finally {
    shareBusy.value = false;
  }
}

onUnmounted(() => {
  stopRec?.();
  stopSpeaking();
});

onMounted(() => {
  void loadTrips();
  void loadMemory();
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
    <div style="margin-bottom: 16px; display: flex; justify-content: space-between; align-items: flex-end; flex-wrap: wrap; gap: 10px">
      <div>
        <h2 style="margin: 0; font-size: 22px; font-weight: 800">循迹 · 知识库记忆智能体</h2>
        <p style="margin: 4px 0 0; font-size: 13px; color: var(--ink-muted)">
          融合实时城市空间、社区笔记、破界情报与长上下文记忆 · 自动记住你的喜好，回答任何探索与行程问题
        </p>
      </div>
      <button v-if="chatHistory.length" type="button" class="glass-btn-secondary" style="font-size: 12px" :disabled="clearingMemory || loading" @click="clearHistory">
        清空上下文对话
      </button>
      <button v-if="signedIn && memoryState && (memoryState.identity || memoryState.preferredCities.length || memoryState.favoriteTags.length || memoryState.dislikedTags.length || memoryState.customNotes.length || memoryState.budgetPref || memoryState.pacePref)" type="button" class="glass-btn-secondary" style="font-size: 12px" :disabled="clearingMemory || loading" @click="clearPreferences">
        清除全部偏好和对话
      </button>
    </div>
    <p v-if="msg" role="status" style="font-size: 12.5px; margin: -8px 0 12px; color: var(--ink-secondary)">{{ msg }}</p>

    <p style="font-size: 12px; color: var(--ink-secondary)">{{ signedIn ? '登录后的问答会保存对话并提取偏好，可通过上方按钮清除。' : '访客问答不保存历史与偏好，登录后可使用个人记忆。' }} 智能体问题及相关上下文可能发送至配置的外部服务。语音输入在点击麦克风后申请权限，可能使用浏览器在线识别。<a href="/privacy.html" target="_blank" rel="noopener noreferrer">了解数据使用</a></p>

    <!-- 长期记忆偏好条 -->
    <div
      v-if="memoryState && (memoryState.favoriteTags.length || memoryState.customNotes.length || memoryState.budgetPref || memoryState.pacePref)"
      class="glass-panel"
      style="padding: 12px 16px; margin-bottom: 14px; display: flex; gap: 8px; flex-wrap: wrap; align-items: center"
    >
      <span style="font-size: 12px; font-weight: 700; color: var(--accent-sapphire)">已记住的你的喜好：</span>
      <span v-if="memoryState.identity" class="glass-tag blue">{{ memoryState.identity }}</span>
      <span v-for="t in memoryState.favoriteTags" :key="t" class="glass-tag green">{{ t }}</span>
      <span v-if="memoryState.pacePref" class="glass-tag">{{ memoryState.pacePref }}</span>
      <span v-if="memoryState.budgetPref" class="glass-tag amber">{{ memoryState.budgetPref }}</span>
      <span v-for="n in memoryState.customNotes" :key="n" class="glass-tag rose">{{ n }}</span>
    </div>

    <div class="glass-panel" style="padding: 20px; margin-bottom: 22px; display: flex; flex-direction: column; gap: 14px">
      <form
        style="display: flex; gap: 8px; padding: 6px; border-radius: 14px; background: rgba(255,255,255,0.72); border: 1px solid rgba(255,255,255,0.9); flex-wrap: wrap"
        @submit.prevent="prompt.trim() && runAgent(prompt.trim())"
      >
        <button
          type="button"
          :class="listening ? 'glass-btn-primary' : 'glass-btn-secondary'"
          :style="listening ? { background: 'linear-gradient(135deg,#e11d48,#f43f5e)', display: 'inline-flex', alignItems: 'center', gap: '6px' } : { display: 'inline-flex', alignItems: 'center', gap: '6px' }"
          @click="toggleVoiceInput"
        >
          <svg v-if="listening" width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <rect x="6" y="6" width="12" height="12" rx="2" />
          </svg>
          <svg v-else width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
            <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
            <line x1="12" y1="19" x2="12" y2="22" />
          </svg>
          {{ listening ? '聆听中' : '语音提问' }}
        </button>
        <input
          v-model="prompt"
          style="flex: 1; min-width: 200px; border: none; background: transparent; padding: 8px 10px; font-size: 13.5px; outline: none"
          placeholder="问任何问题：找安静咖啡、推荐书店、记住你的喜好、或规划多日行程..."
        />
        <select v-model="timbre" class="glass-pill" aria-label="选择播报音色" @change="saveTimbre(timbre)">
          <option v-for="t in VOICE_TIMBRES" :key="t.id" :value="t.id">{{ t.label }}</option>
        </select>
        <button type="submit" class="glass-btn-primary" :disabled="loading">
          {{ loading ? '思考与检索中...' : '发送提问' }}
        </button>
      </form>

      <div style="display: flex; gap: 6px; flex-wrap: wrap">
        <button
          v-for="q in QUICK_ASKS"
          :key="q"
          type="button"
          class="glass-pill"
          style="font-size: 11.5px"
          @click="prompt = q; runAgent(q)"
        >
          {{ q }}
        </button>
      </div>

      <!-- 长上下文多轮对话流 -->
      <div
        v-if="chatHistory.length"
        ref="chatBoxRef"
        style="display: flex; flex-direction: column; gap: 10px; max-height: 360px; overflow-y: auto; padding: 4px 2px; scroll-behavior: smooth"
      >
        <div
          v-for="turn in chatHistory"
          :key="turn.id"
          style="padding: 12px 14px; border-radius: 14px; font-size: 13.5px; line-height: 1.7; white-space: pre-wrap"
          :style="turn.role === 'user' ? { background: 'rgba(239,246,255,0.85)', alignSelf: 'flex-end', maxWidth: '88%' } : { background: 'rgba(255,255,255,0.75)', alignSelf: 'flex-start', maxWidth: '94%' }"
        >
          <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-bottom: 4px">
            <strong style="font-size: 12px; color: var(--ink-muted)">{{ turn.role === 'user' ? '我' : '栖境智能体' }}</strong>
            <div v-if="turn.role === 'assistant'" style="display: flex; gap: 5px; flex-wrap: wrap; align-items: center">
              <span v-for="src in turn.sources" :key="src" class="glass-tag blue" style="font-size: 10.5px; padding: 1px 6px">{{ src }}</span>
              <button type="button" class="glass-pill" style="padding: 2px 8px; font-size: 11px; display: inline-flex; align-items: center; gap: 4px" @click="speakReply(turn.content)">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                  <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                </svg>
                播报
              </button>
            </div>
          </div>
          <div>{{ turn.content }}</div>
        </div>
      </div>

      <template v-if="agentResult && editableStops.length">
        <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px">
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
            <button
              type="button"
              class="glass-btn-secondary"
              :disabled="shareBusy"
              @click="sharePersonalMap"
            >
              {{ shareBusy ? '生成中…' : '生成分享路线图' }}
            </button>
            <button type="button" class="glass-btn-primary" @click="saveTrip">确认保存为我的行程</button>
          </div>
        </div>
        <div
          v-if="sharedMapInfo"
          class="glass-panel"
          style="padding: 10px 14px; font-size: 12.5px; background: rgba(236, 253, 245, 0.85); display: flex; align-items: center; gap: 12px; flex-wrap: wrap"
        >
          <img
            v-if="sharedMapInfo.qrUrl"
            :src="sharedMapInfo.qrUrl"
            alt="分享路线二维码"
            style="width: 68px; height: 68px; border-radius: 8px; border: 1px solid rgba(15,23,42,0.1)"
          />
          <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap">
            <span class="glass-tag green">分享路线已生成</span>
            <a v-if="sharedMapInfo.url" :href="sharedMapInfo.url" target="_blank" rel="noopener noreferrer" style="color: #047857; font-weight: 700">
              打开分享路线图 →
            </a>
            <span v-else class="cm-note-meta">{{ sharedMapInfo.raw }}</span>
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
        <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap">
          <strong>{{ t.title }}</strong>
          <div style="display: flex; gap: 6px; align-items: center">
            <span class="glass-tag blue">{{ t.city }} · ¥{{ t.budget }}</span>
            <button
              v-if="t.stops.length"
              type="button"
              class="glass-pill"
              style="padding: 2px 8px; font-size: 11px; color: #1d4ed8"
              @click="
                emit(
                  'openTripOnMap',
                  t.stops.map((s) => ({ name: s.name, lng: s.lng, lat: s.lat })),
                  t.city
                )
              "
            >
              地图串联
            </button>
          </div>
        </div>
        <div
          v-for="s in t.stops"
          :key="s.id"
          style="font-size: 12.5px; padding: 6px 10px; border-radius: 10px; background: rgba(255,255,255,0.55); display: flex; justify-content: space-between; align-items: center; gap: 8px"
        >
          <span>Day {{ s.dayIndex }} · {{ s.name }}</span>
          <button
            v-if="s.id"
            type="button"
            style="border: none; background: transparent; cursor: pointer; font-size: 11px; color: var(--ink-muted)"
            @click="v1Api.deleteTripStop(t.id, s.id).then(loadTrips).catch(() => {})"
          >
            移除
          </button>
        </div>
      </div>
    </div>
  </div>
</template>
