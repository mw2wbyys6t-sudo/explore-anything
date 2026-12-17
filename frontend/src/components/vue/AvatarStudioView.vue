<script setup lang="ts">
import { ref, watch } from 'vue';
import { v1Api } from '../../api/v1';
import type { AvatarConfig } from '../../types';
import {
  VOICE_TIMBRES,
  getSavedTimbre,
  saveTimbre,
  speakText,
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

const props = defineProps<{ initialConfig: AvatarConfig }>();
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
const customVersion = ref(0);
const customFileName = ref(getCustomVrmFile()?.name || '');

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
  { id: 'studio', label: '琉璃日光' },
  { id: 'sakura', label: '樱粉柔光' },
  { id: 'sunset', label: '暖阳黄昏' },
  { id: 'cyber', label: '赛博霓虹' },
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
  const preset = VOICE_TIMBRES.find((t) => t.id === id);
  if (preset) {
    speakText(preset.sampleText, id, {
      onStart: () => (isSpeaking.value = true),
      onEnd: () => (isSpeaking.value = false),
    });
  }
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
        <h2 style="margin: 0; font-size: 22px; font-weight: 800">高精 VRM 3D 形象工作室</h2>
        <p style="margin: 4px 0 0; font-size: 13px; color: var(--ink-muted)">
          由 Three.js + @pixiv/three-vrm 驱动的真实日系二次元 3D 建模 · 支持头发物理飘动、真实眨眼与语音口型同步
        </p>
      </div>
      <div style="display: flex; gap: 8px; flex-wrap: wrap">
        <label class="glass-btn-secondary" style="cursor: pointer">
          导入 Blender / VRoid (.vrm)
          <input type="file" accept=".vrm" style="display: none" @change="handleVrmUpload" />
        </label>
        <button type="button" class="glass-btn-secondary" @click="avatar3dRef?.exportPng()">导出 3D PNG</button>
        <button type="button" class="glass-btn-primary" :disabled="saving" @click="handleSave">
          {{ saving ? '保存中...' : '保存并同步全站' }}
        </button>
      </div>
    </div>

    <div v-if="statusMsg" class="glass-panel" style="padding: 12px 16px; margin-bottom: 16px; color: var(--accent-sapphire); font-weight: 600">
      {{ statusMsg }}
    </div>

    <div class="glass-grid-2" style="grid-template-columns: 380px 1fr">
      <!-- Left: Real 3D VRM Showcase Stage -->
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

        <div v-if="customFileName" class="glass-tag green">
          当前使用自定义模型：{{ customFileName }}
        </div>
      </div>

      <!-- Right: Character Presets, Expressions, Lighting & Voice Timbres -->
      <div class="glass-panel" style="padding: 22px; display: flex; flex-direction: column; gap: 18px">
        <div>
          <div style="font-size: 13px; font-weight: 700; margin-bottom: 10px">
            精选高精 VRM 二次元角色（VRoid Studio 官方建模）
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
          <div style="font-size: 13px; font-weight: 700; margin-bottom: 8px">摄影棚 3D 光影氛围</div>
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

        <div style="border-top: 1px solid rgba(15, 23, 42, 0.08); padding-top: 14px">
          <div style="font-size: 13px; font-weight: 700; margin-bottom: 8px">
            专属声线试听（含清甜少女音 · 同步触发 3D 角色真实口型与动作）
          </div>
          <div style="display: flex; gap: 8px; flex-wrap: wrap">
            <button
              v-for="t in VOICE_TIMBRES"
              :key="t.id"
              type="button"
              :class="selectedTimbre === t.id ? 'glass-btn-primary' : 'glass-btn-secondary'"
              style="padding: 6px 12px; font-size: 12.5px"
              @click="previewTimbre(t.id)"
            >
              🔊 {{ t.label }}
            </button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
