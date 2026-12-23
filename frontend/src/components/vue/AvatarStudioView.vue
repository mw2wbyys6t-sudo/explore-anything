<script setup lang="ts">
import { onMounted, ref, watch } from 'vue';
import { v1Api } from '../../api/v1';
import type { AvatarConfig } from '../../types';
import {
  VOICE_TIMBRES,
  clearCustomTimbreAudio,
  getCustomTimbreAudio,
  getSavedTimbre,
  playTimbreSample,
  saveTimbre,
  setCustomTimbreAudio,
  speakText,
  stopSpeaking,
  type VoiceTimbreId,
} from '../../utils/voiceEngine';
import {
  VRM_PRESETS,
  clearCustomVrmFile,
  getCustomVrmFile,
  setCustomVrmFile,
  type BuiltinVrmId,
} from '../../utils/vrmCache';
import AnimeAvatar from './AnimeAvatar.vue';
import Avatar3D from './Avatar3D.vue';

const props = withDefaults(
  defineProps<{ initialConfig: AvatarConfig; city?: string }>(),
  { city: '杭州' }
);
const emit = defineEmits<{ (e: 'saved', cfg: AvatarConfig): void }>();

const config = ref<AvatarConfig>({
  vrmModel: 'vroid_a',
  expression: 'happy',
  lighting: 'studio',
  cameraView: 'full',
  ...props.initialConfig,
});
const viewMode = ref<'3d' | '2d'>('3d');
const saving = ref(false);
const statusMsg = ref('');
const avatar3dRef = ref<InstanceType<typeof Avatar3D> | null>(null);
const selectedTimbre = ref<VoiceTimbreId>(getSavedTimbre());
const isSpeaking = ref(false);
const customAudioName = ref(getCustomTimbreAudio(selectedTimbre.value)?.name || '');
const customTestText = ref('');
const customVersion = ref(0);
const customFileName = ref(getCustomVrmFile()?.name || '');
const exploreStats = ref({ trips: 0, vault: 0, history: 0, weather: '晴朗', temp: '--' });

async function loadExplorationStats() {
  try {
    const [tripsRes, vaultRes, histRes, compRes] = await Promise.all([
      v1Api.listTrips().catch(() => ({ trips: [] })),
      v1Api.listVault().catch(() => ({ items: [] })),
      v1Api.listReasoningHistory(50).catch(() => ({ history: [] })),
      v1Api.comprehensiveAnalysis({ city: props.city, keyword: '咖啡', radius: 3000 }).catch(() => null),
    ]);
    exploreStats.value = {
      trips: tripsRes.trips.length,
      vault: vaultRes.items.length,
      history: histRes.history.length,
      weather: compRes?.report?.weather?.text || '晴朗',
      temp: compRes?.report?.weather?.temperature ? String(compRes.report.weather.temperature) : '18',
    };
  } catch {
    // non-fatal
  }
}

onMounted(() => {
  void loadExplorationStats();
});

watch(
  () => props.city,
  () => {
    void loadExplorationStats();
  }
);

watch(
  () => props.initialConfig,
  (val) => {
    config.value = {
      vrmModel: 'vroid_a',
      expression: 'happy',
      lighting: 'studio',
      cameraView: 'full',
      ...val,
    };
  }
);

const EXPRESSIONS = [
  { id: 'happy', label: '元气微笑' },
  { id: 'relaxed', label: '温柔放松' },
  { id: 'surprised', label: '灵动惊喜' },
  { id: 'neutral', label: '清冷自然' },
] as const;

const LIGHTINGS = [
  { id: 'studio', label: '晴空琉璃' },
  { id: 'sakura', label: '樱粉晨雾' },
  { id: 'sunset', label: '傍晚斜阳' },
  { id: 'cyber', label: '雨夜霓虹' },
] as const;

const BG_COLORS = ['#DBEAFE', '#FCE7F3', '#CCFBF1', '#FEF3C7', '#E0E7FF', '#F1F5F9'];

function selectPresetModel(id: BuiltinVrmId) {
  clearCustomVrmFile();
  customFileName.value = '';
  customVersion.value++;
  const preset = VRM_PRESETS.find((p) => p.id === id);
  config.value = {
    ...config.value,
    vrmModel: id,
    bgColor: preset?.bgColor || config.value.bgColor,
  };
  if (preset) {
    selectedTimbre.value = preset.recommendedTimbre;
    saveTimbre(preset.recommendedTimbre);
    customAudioName.value = getCustomTimbreAudio(preset.recommendedTimbre)?.name || '';
  }
}

async function handleVrmUpload(e: Event) {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;
  if (!file.name.toLowerCase().endsWith('.vrm')) {
    statusMsg.value = '请上传 .vrm 格式的 3D 角色模型（可由 VRoid Studio 或 Blender 导出）';
    return;
  }
  const buffer = await file.arrayBuffer();
  setCustomVrmFile(buffer, file.name);
  customFileName.value = file.name;
  customVersion.value++;
  statusMsg.value = `已加载你的自定义 3D 模型：${file.name}`;
  input.value = '';
}

function previewTimbre(id: VoiceTimbreId) {
  selectedTimbre.value = id;
  saveTimbre(id);
  customAudioName.value = getCustomTimbreAudio(id)?.name || '';
  void playTimbreSample(id, {
    onStart: () => (isSpeaking.value = true),
    onEnd: () => (isSpeaking.value = false),
    onError: (err) => {
      statusMsg.value = err;
      isSpeaking.value = false;
    },
  });
}

async function handleAudioReplace(e: Event) {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;
  const name = await setCustomTimbreAudio(selectedTimbre.value, file);
  customAudioName.value = name;
  statusMsg.value = `已将当前音色替换为你的音频文件：${name}`;
  input.value = '';
  void playTimbreSample(selectedTimbre.value, {
    onStart: () => (isSpeaking.value = true),
    onEnd: () => (isSpeaking.value = false),
  });
}

function restoreOfficialVoice() {
  clearCustomTimbreAudio(selectedTimbre.value);
  customAudioName.value = '';
  statusMsg.value = '已恢复为高拟真 Neural 神经语音音色';
}

function speakCustomLine() {
  const line = customTestText.value.trim();
  if (!line) return;
  void speakText(line, selectedTimbre.value, {
    onStart: () => (isSpeaking.value = true),
    onEnd: () => (isSpeaking.value = false),
  });
}

async function handleSave() {
  saving.value = true;
  statusMsg.value = '';
  try {
    const res = await v1Api.saveAvatarConfig(config.value);
    emit('saved', res.config);
    statusMsg.value = '高精度 VRM 3D 形象与声线已保存，并同步至个人中心与语音伙伴！';
  } catch (err) {
    statusMsg.value = err instanceof Error ? err.message : '保存失败';
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <div class="glass-container">
    <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 18px; flex-wrap: wrap; gap: 12px">
      <div>
        <h2 style="margin: 0; font-size: 22px; font-weight: 800">城市探索分身工作室</h2>
        <p style="margin: 4px 0 0; font-size: 13px; color: var(--ink-muted)">
          定制你的 3D 随行伴游形象 · 实时联动「{{ city }}」天气氛围与个人探索档案，支持表情与口型同步
        </p>
      </div>
      <div style="display: flex; gap: 8px; flex-wrap: wrap">
        <label class="glass-btn-secondary" style="cursor: pointer">
          导入自定义角色 (.vrm)
          <input type="file" accept=".vrm" style="display: none" @change="handleVrmUpload" />
        </label>
        <button type="button" class="glass-btn-secondary" @click="avatar3dRef?.exportPng()">导出形象海报</button>
        <button type="button" class="glass-btn-primary" :disabled="saving" @click="handleSave">
          {{ saving ? '保存中...' : '保存并同步全站' }}
        </button>
      </div>
    </div>

    <div v-if="statusMsg" class="glass-panel" style="padding: 12px 16px; margin-bottom: 16px; color: var(--accent-sapphire); font-weight: 600">
      {{ statusMsg }}
    </div>

    <div class="cm-avatar-studio-grid">
      <!-- Left: Real 3D Showcase Stage + Live Exploration Data Card -->
      <div class="glass-panel" style="padding: 20px; display: flex; flex-direction: column; align-items: center; gap: 14px">
        <Avatar3D
          v-if="viewMode === '3d'"
          ref="avatar3dRef"
          :config="config"
          :size="320"
          :camera-view="config.cameraView || 'full'"
          :auto-rotate="false"
          :speaking="isSpeaking"
          :custom-version="customVersion"
        />
        <AnimeAvatar v-else :config="config" :size="240" />

        <div style="display: flex; gap: 8px; flex-wrap: wrap; justify-content: center">
          <button
            type="button"
            :class="config.cameraView === 'bust' ? 'glass-btn-primary' : 'glass-btn-secondary'"
            style="padding: 6px 12px; font-size: 12.5px"
            @click="config.cameraView = 'bust'"
          >
            面部特写镜头
          </button>
          <button
            type="button"
            :class="(config.cameraView || 'full') === 'full' ? 'glass-btn-primary' : 'glass-btn-secondary'"
            style="padding: 6px 12px; font-size: 12.5px"
            @click="config.cameraView = 'full'"
          >
            全身展示镜头
          </button>
          <button
            type="button"
            class="glass-btn-secondary"
            style="padding: 6px 12px; font-size: 12.5px"
            @click="viewMode = viewMode === '3d' ? '2d' : '3d'"
          >
            切至 {{ viewMode === '3d' ? '2D 头像' : '3D 模型' }}
          </button>
        </div>

        <!-- Live Exploration Data Ring Summary -->
        <div style="width: 100%; padding: 12px 14px; border-radius: 16px; background: rgba(255,255,255,0.68); border: 1px solid rgba(148,163,184,0.22); display: flex; flex-direction: column; gap: 8px">
          <div style="display: flex; justify-content: space-between; align-items: center; font-size: 12px">
            <strong style="color: var(--ink-primary)">{{ city }} · 分身探索档案</strong>
            <span class="glass-tag blue" style="font-size: 11px">{{ exploreStats.weather }} {{ exploreStats.temp }}°</span>
          </div>
          <div style="display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; text-align: center">
            <div style="padding: 6px 4px; border-radius: 10px; background: rgba(239,246,255,0.8)">
              <strong style="display: block; font-size: 16px; color: #2563eb">{{ exploreStats.trips }}</strong>
              <span class="cm-note-meta" style="font-size: 10.5px">行程计划</span>
            </div>
            <div style="padding: 6px 4px; border-radius: 10px; background: rgba(236,253,245,0.85)">
              <strong style="display: block; font-size: 16px; color: #059669">{{ exploreStats.vault }}</strong>
              <span class="cm-note-meta" style="font-size: 10.5px">收容情报</span>
            </div>
            <div style="padding: 6px 4px; border-radius: 10px; background: rgba(253,242,248,0.85)">
              <strong style="display: block; font-size: 16px; color: #db2777">{{ exploreStats.history }}</strong>
              <span class="cm-note-meta" style="font-size: 10.5px">推理足迹</span>
            </div>
          </div>
        </div>

        <div v-if="customFileName" class="glass-tag green">
          当前使用自定义角色：{{ customFileName }}
        </div>
      </div>

      <!-- Right: Character Presets, Expressions, Lighting & Voice Timbres -->
      <div class="glass-panel" style="padding: 22px; display: flex; flex-direction: column; gap: 18px">
        <div>
          <div style="font-size: 13px; font-weight: 700; margin-bottom: 10px">
            精选 3D 随行分身
          </div>
          <div class="glass-grid-3">
            <button
              v-for="m in VRM_PRESETS"
              :key="m.id"
              type="button"
              class="glass-panel"
              style="padding: 12px; text-align: left; cursor: pointer; display: flex; flex-direction: column; gap: 4px"
              :style="
                !customFileName && (config.vrmModel || 'vroid_a') === m.id
                  ? { borderColor: '#2563eb', background: 'rgba(239, 246, 255, 0.85)' }
                  : {}
              "
              @click="selectPresetModel(m.id)"
            >
              <strong style="font-size: 14px; color: var(--ink-primary)">{{ m.name }}</strong>
              <span style="font-size: 11.5px; color: var(--ink-muted); line-height: 1.45">{{ m.subtitle }}</span>
            </button>
          </div>
        </div>

        <div>
          <div style="font-size: 13px; font-weight: 700; margin-bottom: 8px">3D 面部微表情</div>
          <div style="display: flex; gap: 8px; flex-wrap: wrap">
            <button
              v-for="exp in EXPRESSIONS"
              :key="exp.id"
              type="button"
              :class="(config.expression || 'happy') === exp.id ? 'glass-btn-primary' : 'glass-btn-secondary'"
              style="padding: 6px 13px; font-size: 12.5px"
              @click="config.expression = exp.id"
            >
              {{ exp.label }}
            </button>
          </div>
        </div>

        <div>
          <div style="font-size: 13px; font-weight: 700; margin-bottom: 8px">城市光影与天气氛围</div>
          <div style="display: flex; gap: 8px; flex-wrap: wrap; align-items: center">
            <button
              v-for="lt in LIGHTINGS"
              :key="lt.id"
              type="button"
              :class="(config.lighting || 'studio') === lt.id ? 'glass-btn-primary' : 'glass-btn-secondary'"
              style="padding: 6px 13px; font-size: 12.5px"
              @click="config.lighting = lt.id"
            >
              {{ lt.label }}
            </button>
            <div style="display: flex; gap: 6px; margin-left: 6px">
              <button
                v-for="c in BG_COLORS"
                :key="c"
                type="button"
                :style="{
                  width: '22px',
                  height: '22px',
                  borderRadius: '50%',
                  background: c,
                  border: config.bgColor === c ? '2.5px solid #2563eb' : '1px solid rgba(0,0,0,0.2)',
                  cursor: 'pointer',
                }"
                @click="
                  config.lighting = 'studio';
                  config.bgColor = c;
                "
              />
            </div>
          </div>
        </div>

        <div style="border-top: 1px solid rgba(15, 23, 42, 0.08); padding-top: 14px; display: flex; flex-direction: column; gap: 10px">
          <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px">
            <div style="font-size: 13px; font-weight: 700">
              专属声线试听与替换（实时口型同步）
            </div>
            <div style="display: flex; gap: 6px; align-items: center">
              <label class="glass-btn-secondary" style="padding: 4px 10px; font-size: 12px; cursor: pointer">
                上传替换音频 (.mp3/.wav)
                <input type="file" accept="audio/*" style="display: none" @change="handleAudioReplace" />
              </label>
              <button
                v-if="customAudioName"
                type="button"
                class="glass-btn-secondary"
                style="padding: 4px 10px; font-size: 12px"
                @click="restoreOfficialVoice"
              >
                恢复拟真音色
              </button>
              <button
                v-if="isSpeaking"
                type="button"
                class="glass-btn-secondary"
                style="padding: 4px 10px; font-size: 12px"
                @click="
                  stopSpeaking();
                  isSpeaking = false;
                "
              >
                停止
              </button>
            </div>
          </div>

          <div style="display: flex; gap: 8px; flex-wrap: wrap">
            <button
              v-for="t in VOICE_TIMBRES"
              :key="t.id"
              type="button"
              :class="selectedTimbre === t.id ? 'glass-btn-primary' : 'glass-btn-secondary'"
              style="padding: 6px 12px; font-size: 12.5px; display: inline-flex; align-items: center; gap: 5px"
              @click="previewTimbre(t.id)"
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
              </svg>
              {{ t.label }}
            </button>
          </div>

          <div style="font-size: 12px; color: var(--ink-muted)">
            {{
              customAudioName
                ? `当前试听已替换为本地音频：${customAudioName}`
                : `当前音色引擎：${VOICE_TIMBRES.find((t) => t.id === selectedTimbre)?.desc}`
            }}
          </div>

          <form style="display: flex; gap: 8px" @submit.prevent="speakCustomLine">
            <input
              v-model="customTestText"
              class="glass-input"
              placeholder="输入任意台词，让 3D 角色用当前神经音色为你念出来..."
            />
            <button type="submit" class="glass-btn-secondary">试听台词</button>
          </form>
        </div>
      </div>
    </div>
  </div>
</template>
