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
import Avatar3D from './Avatar3D.vue';
import AnimeAvatar from './AnimeAvatar.vue';

const props = defineProps<{ initialConfig: AvatarConfig }>();
const emit = defineEmits<{ (e: 'saved', cfg: AvatarConfig): void }>();

const config = ref<AvatarConfig>({ ...props.initialConfig });
const viewMode = ref<'3d' | '2d'>('3d');
const saving = ref(false);
const statusMsg = ref('');
const avatar3dRef = ref<InstanceType<typeof Avatar3D> | null>(null);
const selectedTimbre = ref<VoiceTimbreId>(getSavedTimbre());
const isSpeaking = ref(false);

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

watch(
  () => props.initialConfig,
  (val) => {
    config.value = { ...val };
  }
);

const OPTIONS = {
  faceShapes: [
    { id: 'oval', label: '鹅蛋脸' },
    { id: 'round', label: '圆脸' },
    { id: 'sharp', label: '瓜子脸' },
  ],
  backHairs: [
    { id: 'short', label: '短发' },
    { id: 'bob', label: '波波头' },
    { id: 'long_straight', label: '长直发' },
    { id: 'ponytail', label: '高马尾' },
    { id: 'twin_tails', label: '双马尾' },
  ],
  hairColors: ['#2B2D42', '#3B2F2F', '#9D174D', '#1D4ED8', '#0F766E', '#D97706', '#7C3AED'],
  topColors: ['#2563EB', '#EC4899', '#0F766E', '#EA580C', '#334155', '#7C3AED'],
  hats: [
    { id: 'none', label: '无帽子' },
    { id: 'beret', label: '贝雷帽' },
    { id: 'cap', label: '棒球帽' },
    { id: 'beanie', label: '针织帽' },
  ],
  glasses: [
    { id: 'none', label: '无眼镜' },
    { id: 'round', label: '圆框眼镜' },
  ],
  accessories: [
    { id: 'none', label: '无装饰' },
    { id: 'camera', label: '挂脖胶片机' },
  ],
  bgColors: ['#DBEAFE', '#FCE7F3', '#CCFBF1', '#FEF3C7', '#E0E7FF', '#F1F5F9'],
};

function pick<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function randomize() {
  config.value = {
    ...config.value,
    faceShape: pick(OPTIONS.faceShapes).id as AvatarConfig['faceShape'],
    backHair: pick(OPTIONS.backHairs).id as AvatarConfig['backHair'],
    hairColor: pick(OPTIONS.hairColors),
    topColor: pick(OPTIONS.topColors),
    hat: pick(OPTIONS.hats).id as AvatarConfig['hat'],
    glasses: pick(OPTIONS.glasses).id as AvatarConfig['glasses'],
    accessory: pick(OPTIONS.accessories).id as AvatarConfig['accessory'],
    bgColor: pick(OPTIONS.bgColors),
  };
}

async function handleSave() {
  saving.value = true;
  statusMsg.value = '';
  try {
    const res = await v1Api.saveAvatarConfig(config.value);
    emit('saved', res.config);
    statusMsg.value = '3D 立体形象已保存并同步至地图社交图层与个人主页';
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
        <h2 style="margin: 0; font-size: 22px; font-weight: 800">3D 立体 IP 形象工作室</h2>
        <p style="margin: 4px 0 0; font-size: 13px; color: var(--ink-muted)">
          自由定制专属数字潮玩 · 支持 360° 拖拽旋转与地图 3D 实时呈现
        </p>
      </div>
      <div style="display: flex; gap: 8px; flex-wrap: wrap">
        <button type="button" class="glass-btn-secondary" @click="randomize">随机形象</button>
        <button type="button" class="glass-btn-secondary" @click="avatar3dRef?.exportPng()">导出 3D PNG</button>
        <button type="button" class="glass-btn-primary" :disabled="saving" @click="handleSave">
          {{ saving ? '保存中...' : '保存并同步到地图' }}
        </button>
      </div>
    </div>

    <div v-if="statusMsg" class="glass-panel" style="padding: 12px 16px; margin-bottom: 16px; color: var(--accent-sapphire); font-weight: 600">
      {{ statusMsg }}
    </div>

    <div class="glass-grid-2" style="grid-template-columns: 330px 1fr">
      <div class="glass-panel" style="padding: 22px; display: flex; flex-direction: column; align-items: center; gap: 14px">
        <Avatar3D
          v-if="viewMode === '3d'"
          ref="avatar3dRef"
          :config="config"
          :size="250"
          :auto-rotate="!isSpeaking"
          :speaking="isSpeaking"
        />
        <AnimeAvatar v-else :config="config" :size="220" />
        <div style="display: flex; gap: 8px">
          <button type="button" :class="viewMode === '3d' ? 'glass-btn-primary' : 'glass-btn-secondary'" @click="viewMode = '3d'">
            Three.js 真 3D
          </button>
          <button type="button" :class="viewMode === '2d' ? 'glass-btn-primary' : 'glass-btn-secondary'" @click="viewMode = '2d'">
            2D 平面
          </button>
        </div>
        <div style="width: 100%; border-top: 1px solid rgba(15,23,42,0.08); padding-top: 12px">
          <div style="font-size: 12px; font-weight: 700; color: var(--ink-muted); margin-bottom: 8px">
            专属声线（点击试听并触发 3D 说话口型）
          </div>
          <div style="display: flex; gap: 6px; flex-wrap: wrap; justify-content: center">
            <button
              v-for="t in VOICE_TIMBRES"
              :key="t.id"
              type="button"
              :class="selectedTimbre === t.id ? 'glass-btn-primary' : 'glass-btn-secondary'"
              style="padding: 4px 9px; font-size: 11.5px"
              @click="previewTimbre(t.id)"
            >
              🔊 {{ t.label }}
            </button>
          </div>
        </div>
      </div>

      <div class="glass-panel" style="padding: 22px; display: flex; flex-direction: column; gap: 16px">
        <div>
          <div style="font-size: 12.5px; font-weight: 700; margin-bottom: 8px">脸型</div>
          <div style="display: flex; gap: 8px; flex-wrap: wrap">
            <button
              v-for="opt in OPTIONS.faceShapes"
              :key="opt.id"
              type="button"
              :class="config.faceShape === opt.id ? 'glass-btn-primary' : 'glass-btn-secondary'"
              @click="config.faceShape = opt.id as AvatarConfig['faceShape']"
            >
              {{ opt.label }}
            </button>
          </div>
        </div>

        <div>
          <div style="font-size: 12.5px; font-weight: 700; margin-bottom: 8px">发型</div>
          <div style="display: flex; gap: 8px; flex-wrap: wrap">
            <button
              v-for="opt in OPTIONS.backHairs"
              :key="opt.id"
              type="button"
              :class="config.backHair === opt.id ? 'glass-btn-primary' : 'glass-btn-secondary'"
              @click="config.backHair = opt.id as AvatarConfig['backHair']"
            >
              {{ opt.label }}
            </button>
          </div>
        </div>

        <div style="display: flex; gap: 18px; flex-wrap: wrap">
          <div>
            <div style="font-size: 12.5px; font-weight: 700; margin-bottom: 6px">发色</div>
            <div style="display: flex; gap: 6px">
              <button
                v-for="c in OPTIONS.hairColors"
                :key="c"
                type="button"
                :style="{
                  width: '24px',
                  height: '24px',
                  borderRadius: '50%',
                  background: c,
                  border: config.hairColor === c ? '2.5px solid #2563eb' : '1px solid rgba(0,0,0,0.2)',
                  cursor: 'pointer',
                }"
                @click="config.hairColor = c"
              />
            </div>
          </div>

          <div>
            <div style="font-size: 12.5px; font-weight: 700; margin-bottom: 6px">服饰配色</div>
            <div style="display: flex; gap: 6px">
              <button
                v-for="c in OPTIONS.topColors"
                :key="c"
                type="button"
                :style="{
                  width: '24px',
                  height: '24px',
                  borderRadius: '50%',
                  background: c,
                  border: config.topColor === c ? '2.5px solid #2563eb' : '1px solid rgba(0,0,0,0.2)',
                  cursor: 'pointer',
                }"
                @click="config.topColor = c"
              />
            </div>
          </div>

          <div>
            <div style="font-size: 12.5px; font-weight: 700; margin-bottom: 6px">背景光晕</div>
            <div style="display: flex; gap: 6px">
              <button
                v-for="c in OPTIONS.bgColors"
                :key="c"
                type="button"
                :style="{
                  width: '24px',
                  height: '24px',
                  borderRadius: '50%',
                  background: c,
                  border: config.bgColor === c ? '2.5px solid #2563eb' : '1px solid rgba(0,0,0,0.2)',
                  cursor: 'pointer',
                }"
                @click="config.bgColor = c"
              />
            </div>
          </div>
        </div>

        <div>
          <div style="font-size: 12.5px; font-weight: 700; margin-bottom: 8px">帽子与配饰</div>
          <div style="display: flex; gap: 8px; flex-wrap: wrap">
            <button
              v-for="opt in OPTIONS.hats"
              :key="opt.id"
              type="button"
              :class="config.hat === opt.id ? 'glass-btn-primary' : 'glass-btn-secondary'"
              @click="config.hat = opt.id as AvatarConfig['hat']"
            >
              {{ opt.label }}
            </button>
            <button
              v-for="opt in OPTIONS.glasses"
              :key="opt.id"
              type="button"
              :class="config.glasses === opt.id ? 'glass-btn-primary' : 'glass-btn-secondary'"
              @click="config.glasses = opt.id as AvatarConfig['glasses']"
            >
              {{ opt.label }}
            </button>
            <button
              v-for="opt in OPTIONS.accessories"
              :key="opt.id"
              type="button"
              :class="config.accessory === opt.id ? 'glass-btn-primary' : 'glass-btn-secondary'"
              @click="config.accessory = opt.id as AvatarConfig['accessory']"
            >
              {{ opt.label }}
            </button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
