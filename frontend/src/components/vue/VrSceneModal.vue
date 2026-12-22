<script setup lang="ts">
import * as THREE from 'three';
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { v1Api } from '../../api/v1';
import type { EtaModeItem } from '../../types';

export interface VrHotspot {
  id: string;
  label: string;
  detail: string;
  lon: number;
  lat: number;
  tag: string;
}

export interface VrSceneDef {
  id: string;
  city: string;
  title: string;
  subtitle: string;
  imageUrl: string;
  lng: number;
  lat: number;
  lightingTip: string;
  crowdLevel: string;
  hotspots: VrHotspot[];
}

const VR_SCENES: VrSceneDef[] = [
  {
    id: 'hangzhou-westlake',
    city: '杭州',
    title: '西湖断桥 · 北山街梧桐实景',
    subtitle: '不用到现场，先看日落光线、湖畔座位与人流密度',
    imageUrl: '/vr/hangzhou-westlake.jpg',
    lng: 120.1515,
    lat: 30.2591,
    lightingTip: '最佳时段 16:00–18:00 落日逆光',
    crowdLevel: '工作日适中 · 周末傍晚偏热',
    hotspots: [
      { id: 'hz-1', label: '断桥东侧机位', detail: '可拍出宝石山与保俶塔倒影，适合广角与胶片扫街。', lon: -55, lat: 2, tag: '摄影机位' },
      { id: 'hz-2', label: '保俶塔远眺点', detail: '沿湖步道视野无遮挡，傍晚亮灯后氛围极佳。', lon: 8, lat: 12, tag: '地标景观' },
      { id: 'hz-3', label: '北山街临湖茶座', detail: '木质露台约有 12 桌外摆，建议比日落早 30 分钟占位。', lon: 75, lat: -3, tag: '休息补给' },
    ],
  },
  {
    id: 'chengdu-yulin',
    city: '成都',
    title: '玉林西路 · 独立咖啡社区街景',
    subtitle: '提前查看外摆氛围、遮荫与门店密集度',
    imageUrl: '/vr/chengdu-yulin.jpg',
    lng: 104.0558,
    lat: 30.6311,
    lightingTip: '最佳时段 14:30–17:30 树荫斑驳',
    crowdLevel: '松弛慢节奏 · 适合办公与聚会',
    hotspots: [
      { id: 'cd-1', label: '竹椅外摆咖啡区', detail: '多家社区独立咖啡带插座，室外竹椅适合晒太阳聊天。', lon: -42, lat: -2, tag: '咖啡办公' },
      { id: 'cd-2', label: '黑胶与书屋门面', detail: '街角小店集中在东段，步行 5 分钟内可连续探访 4 家。', lon: 48, lat: 4, tag: '文创好店' },
      { id: 'cd-3', label: '街巷慢行通道', detail: '梧桐树荫覆盖率高，骑行或步行前往地铁站都很舒服。', lon: 2, lat: -4, tag: '路线提示' },
    ],
  },
  {
    id: 'shanghai-westbund',
    city: '上海',
    title: '西岸美术馆 · 徐汇滨江全景',
    subtitle: '提前感受江风开阔度、展馆外廊与天际线视角',
    imageUrl: '/vr/shanghai-westbund.jpg',
    lng: 121.4648,
    lat: 31.1753,
    lightingTip: '最佳时段 15:30–18:30 蓝调时刻',
    crowdLevel: '空间开阔 · 舒适不拥挤',
    hotspots: [
      { id: 'sh-1', label: '混凝土美术馆外廊', detail: '极简建筑光影很出片，阴晴天都有层次感。', lon: -78, lat: 6, tag: '艺术展馆' },
      { id: 'sh-2', label: '浦东天际线对景', detail: '木质亲水平台正面朝江，适合黄昏摄影与散步集合。', lon: -4, lat: 8, tag: '核心视野' },
      { id: 'sh-3', label: '滨江草坪休息区', detail: '周末常有市集与户外分享，适合小队碰头。', lon: 84, lat: -5, tag: '活动草坪' },
    ],
  },
  {
    id: 'beijing-798',
    city: '北京',
    title: '798 艺术区 · 包豪斯红砖广场',
    subtitle: '云游老厂房画廊集群、户外雕塑与步行尺度',
    imageUrl: '/vr/beijing-798.jpg',
    lng: 116.4957,
    lat: 39.9844,
    lightingTip: '最佳时段 14:00–16:30 斜阳红砖影',
    crowdLevel: '主街较热闹 · 侧巷安静',
    hotspots: [
      { id: 'bj-1', label: '包豪斯锯齿厂房', detail: '经典工业采光屋顶画廊，多为免费当代艺术常设展。', lon: -50, lat: 8, tag: '免费展览' },
      { id: 'bj-2', label: '中央雕塑广场', detail: '标志性碰头集合点，周边路牌清晰不易迷路。', lon: 0, lat: -6, tag: '集合地标' },
      { id: 'bj-3', label: '独立设计书店区', detail: '东侧连廊下方设有咖啡与设计书店，适合逛累歇脚。', lon: 74, lat: 2, tag: '休憩空间' },
    ],
  },
];

const props = defineProps<{
  open: boolean;
  sceneId?: string;
  customTitle?: string;
  origin?: { lng: number; lat: number } | null;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'openOnMap', payload: { city: string; placeName: string; lng: number; lat: number }): void;
}>();

const activeSceneId = ref(props.sceneId || VR_SCENES[0].id);
const customUploadUrl = ref<string | null>(null);
const customUploadName = ref('');
const stereoMode = ref(false);
const autoRotate = ref(true);
const activeHotspot = ref<VrHotspot | null>(null);
const etaModes = ref<EtaModeItem[]>([]);
const etaSource = ref<'amap' | 'estimate'>('estimate');
const loadingScene = ref(false);
const canvasHost = ref<HTMLDivElement | null>(null);
const projectedHotspots = ref<Array<VrHotspot & { x: number; y: number; visible: boolean }>>([]);
const uploadInput = ref<HTMLInputElement | null>(null);

const activeScene = computed(() => VR_SCENES.find((s) => s.id === activeSceneId.value) ?? VR_SCENES[0]);

let renderer: THREE.WebGLRenderer | null = null;
let scene: THREE.Scene | null = null;
let camera: THREE.PerspectiveCamera | null = null;
let sphereMesh: THREE.Mesh | null = null;
let rafId = 0;
let isDragging = false;
let pointerDownX = 0;
let pointerDownY = 0;
let pointerDownLon = 0;
let pointerDownLat = 0;
let lon = 0;
let lat = 0;
let fov = 72;

function loadTexture(url: string) {
  if (!sphereMesh) return;
  loadingScene.value = true;
  const loader = new THREE.TextureLoader();
  loader.load(
    url,
    (tex) => {
      tex.colorSpace = THREE.SRGBColorSpace;
      const mat = sphereMesh?.material as THREE.MeshBasicMaterial | undefined;
      if (mat) {
        mat.map?.dispose();
        mat.map = tex;
        mat.needsUpdate = true;
      }
      loadingScene.value = false;
    },
    undefined,
    () => {
      loadingScene.value = false;
    }
  );
}

function updateHotspotProjections() {
  if (!camera || !canvasHost.value || stereoMode.value || customUploadUrl.value) {
    projectedHotspots.value = [];
    return;
  }
  const rect = canvasHost.value.getBoundingClientRect();
  const list: Array<VrHotspot & { x: number; y: number; visible: boolean }> = [];
  for (const hs of activeScene.value.hotspots) {
    const phi = THREE.MathUtils.degToRad(90 - hs.lat);
    const theta = THREE.MathUtils.degToRad(hs.lon);
    const v = new THREE.Vector3(
      400 * Math.sin(phi) * Math.cos(theta),
      400 * Math.cos(phi),
      400 * Math.sin(phi) * Math.sin(theta)
    );
    const camDir = new THREE.Vector3();
    camera.getWorldDirection(camDir);
    const inFront = camDir.dot(v.clone().normalize()) > 0.15;
    v.project(camera);
    const x = (v.x * 0.5 + 0.5) * rect.width;
    const y = (-v.y * 0.5 + 0.5) * rect.height;
    list.push({
      ...hs,
      x,
      y,
      visible: inFront && x > 40 && x < rect.width - 40 && y > 48 && y < rect.height - 60,
    });
  }
  projectedHotspots.value = list;
}

function renderFrame() {
  if (!renderer || !scene || !camera || !canvasHost.value) return;
  if (autoRotate.value && !isDragging) {
    lon += 0.06;
  }
  lat = Math.max(-68, Math.min(68, lat));
  const phi = THREE.MathUtils.degToRad(90 - lat);
  const theta = THREE.MathUtils.degToRad(lon);
  const target = new THREE.Vector3(
    500 * Math.sin(phi) * Math.cos(theta),
    500 * Math.cos(phi),
    500 * Math.sin(phi) * Math.sin(theta)
  );
  camera.fov = fov;
  camera.lookAt(target);

  const w = canvasHost.value.clientWidth || 800;
  const h = canvasHost.value.clientHeight || 460;

  if (stereoMode.value) {
    renderer.setScissorTest(true);
    const half = Math.floor(w / 2);
    camera.aspect = half / h;
    camera.updateProjectionMatrix();

    // Left eye
    renderer.setViewport(0, 0, half, h);
    renderer.setScissor(0, 0, half, h);
    renderer.render(scene, camera);

    // Right eye (slight horizontal parallax angle for VR headset effect)
    const rightTheta = THREE.MathUtils.degToRad(lon + 1.8);
    camera.lookAt(
      500 * Math.sin(phi) * Math.cos(rightTheta),
      500 * Math.cos(phi),
      500 * Math.sin(phi) * Math.sin(rightTheta)
    );
    renderer.setViewport(half, 0, w - half, h);
    renderer.setScissor(half, 0, w - half, h);
    renderer.render(scene, camera);
    renderer.setScissorTest(false);
  } else {
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setViewport(0, 0, w, h);
    renderer.render(scene, camera);
  }

  updateHotspotProjections();
  rafId = requestAnimationFrame(renderFrame);
}

function initThree() {
  if (!canvasHost.value || renderer) return;
  const w = canvasHost.value.clientWidth || 800;
  const h = canvasHost.value.clientHeight || 460;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(fov, w / h, 1, 1100);
  const geom = new THREE.SphereGeometry(500, 60, 40);
  geom.scale(-1, 1, 1);
  const mat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  sphereMesh = new THREE.Mesh(geom, mat);
  scene.add(sphereMesh);

  renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(w, h);
  canvasHost.value.appendChild(renderer.domElement);

  loadTexture(customUploadUrl.value || activeScene.value.imageUrl);
  renderFrame();
}

function disposeThree() {
  cancelAnimationFrame(rafId);
  if (sphereMesh) {
    sphereMesh.geometry.dispose();
    const mat = sphereMesh.material as THREE.MeshBasicMaterial;
    mat.map?.dispose();
    mat.dispose();
    sphereMesh = null;
  }
  if (renderer) {
    renderer.domElement.remove();
    renderer.dispose();
    renderer = null;
  }
  scene = null;
  camera = null;
}

function onPointerDown(e: PointerEvent) {
  isDragging = true;
  autoRotate.value = false;
  pointerDownX = e.clientX;
  pointerDownY = e.clientY;
  pointerDownLon = lon;
  pointerDownLat = lat;
}

function onPointerMove(e: PointerEvent) {
  if (!isDragging) return;
  lon = (pointerDownX - e.clientX) * 0.16 + pointerDownLon;
  lat = (e.clientY - pointerDownY) * 0.14 + pointerDownLat;
}

function onPointerUp() {
  isDragging = false;
}

function onWheel(e: WheelEvent) {
  e.preventDefault();
  fov = Math.max(38, Math.min(92, fov + e.deltaY * 0.04));
}

function onResize() {
  if (!renderer || !canvasHost.value) return;
  renderer.setSize(canvasHost.value.clientWidth || 800, canvasHost.value.clientHeight || 460);
}

function onKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape' && props.open) emit('close');
}

function switchScene(id: string) {
  customUploadUrl.value = null;
  customUploadName.value = '';
  activeSceneId.value = id;
  activeHotspot.value = null;
  lon = 0;
  lat = 0;
  autoRotate.value = true;
  loadTexture(activeScene.value.imageUrl);
  void loadEtaForScene();
}

function onPickCustomPano(e: Event) {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    if (typeof reader.result === 'string') {
      customUploadUrl.value = reader.result;
      customUploadName.value = file.name;
      activeHotspot.value = null;
      loadTexture(reader.result);
    }
  };
  reader.readAsDataURL(file);
  input.value = '';
}

async function loadEtaForScene() {
  const s = activeScene.value;
  const orig = props.origin ?? { lng: s.lng - 0.018, lat: s.lat - 0.011 };
  try {
    const res = await v1Api.getMultiModeEta({
      origLng: orig.lng,
      origLat: orig.lat,
      destLng: s.lng,
      destLat: s.lat,
      city: s.city,
    });
    etaModes.value = res.modes;
    etaSource.value = res.hasLiveAmap ? 'amap' : 'estimate';
  } catch {
    etaModes.value = [];
  }
}

watch(
  () => [props.open, props.sceneId] as const,
  ([isOpen, nextId]) => {
    if (isOpen) {
      if (nextId && VR_SCENES.some((s) => s.id === nextId)) {
        activeSceneId.value = nextId;
      }
      activeHotspot.value = null;
      setTimeout(() => {
        initThree();
        void loadEtaForScene();
      }, 30);
    } else {
      disposeThree();
    }
  }
);

onMounted(() => {
  window.addEventListener('resize', onResize);
  window.addEventListener('keydown', onKeydown);
  if (props.open) {
    initThree();
    void loadEtaForScene();
  }
});

onUnmounted(() => {
  window.removeEventListener('resize', onResize);
  window.removeEventListener('keydown', onKeydown);
  disposeThree();
});
</script>

<template>
  <div v-if="open" class="glass-modal-backdrop" style="z-index: 1100; padding: 16px" @click="emit('close')">
    <section
      class="glass-panel-strong"
      role="dialog"
      aria-modal="true"
      aria-label="VR 360度实景预览"
      style="width: min(1080px, 96vw); max-height: 92vh; overflow-y: auto; border-radius: 22px; padding: 18px; display: flex; flex-direction: column; gap: 12px"
      @click.stop
    >
      <!-- Header -->
      <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; flex-wrap: wrap">
        <div>
          <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap">
            <span class="glass-tag blue">360° VR 实景云探</span>
            <span class="glass-tag green">{{ customUploadUrl ? '本地全景图预览' : '精选地标全景参考' }}</span>
          </div>
          <h3 style="margin: 6px 0 2px; font-size: 19px; font-weight: 800">
            {{ customUploadName || customTitle || activeScene.title }}
          </h3>
          <p style="margin: 0; font-size: 12.5px; color: var(--ink-muted)">
            {{ activeScene.subtitle }} · 拖拽环视 / 滚轮缩放 / 支持双目 VR 分屏
          </p>
        </div>
        <div style="display: flex; gap: 6px; flex-wrap: wrap; align-items: center">
          <input ref="uploadInput" type="file" accept="image/*" style="display: none" @change="onPickCustomPano" />
          <button type="button" class="glass-btn-secondary" style="font-size: 12px; padding: 6px 10px" @click="uploadInput?.click()">
            上传我的全景图
          </button>
          <button
            type="button"
            :class="autoRotate ? 'glass-btn-primary' : 'glass-btn-secondary'"
            style="font-size: 12px; padding: 6px 10px"
            @click="autoRotate = !autoRotate"
          >
            {{ autoRotate ? '自动环视中' : '开启环视' }}
          </button>
          <button
            type="button"
            :class="stereoMode ? 'glass-btn-primary' : 'glass-btn-secondary'"
            style="font-size: 12px; padding: 6px 10px"
            @click="stereoMode = !stereoMode"
          >
            {{ stereoMode ? '退出 VR 分屏' : 'VR 双目分屏' }}
          </button>
          <button type="button" class="glass-btn-secondary" style="font-size: 12px; padding: 6px 10px" @click="emit('close')">
            关闭
          </button>
        </div>
      </div>

      <!-- Scene Switcher -->
      <div style="display: flex; gap: 6px; flex-wrap: wrap">
        <button
          v-for="s in VR_SCENES"
          :key="s.id"
          type="button"
          class="glass-pill"
          :style="!customUploadUrl && activeSceneId === s.id ? { background: 'var(--accent-sapphire)', color: '#fff', borderColor: 'transparent' } : {}"
          style="font-size: 12px; padding: 5px 12px"
          @click="switchScene(s.id)"
        >
          {{ s.city }} · {{ s.title.split('·')[0].trim() }}
        </button>
      </div>

      <!-- 3D WebGL Panorama Stage -->
      <div
        ref="canvasHost"
        style="position: relative; width: 100%; height: 430px; border-radius: 16px; overflow: hidden; cursor: grab; background: #0f172a; user-select: none; touch-action: none"
        @pointerdown="onPointerDown"
        @pointermove="onPointerMove"
        @pointerup="onPointerUp"
        @pointerleave="onPointerUp"
        @wheel="onWheel"
      >
        <div v-if="loadingScene" style="position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; color: #fff; font-size: 13px; background: rgba(15,23,42,0.55); z-index: 5">
          正在加载 360° 全景纹理…
        </div>

        <!-- Stereo Divider -->
        <div v-if="stereoMode" style="position: absolute; top: 0; bottom: 0; left: 50%; width: 2px; background: rgba(255,255,255,0.75); z-index: 8; pointer-events: none" />
        <div v-if="stereoMode" style="position: absolute; bottom: 12px; left: 50%; transform: translateX(-50%); background: rgba(15,23,42,0.72); color: #fff; padding: 4px 12px; border-radius: 999px; font-size: 11.5px; z-index: 9; pointer-events: none">
          VR 双目分屏模式 · 适配手机 VR 眼镜盒观看
        </div>

        <!-- 3D Projected Hotspots -->
        <button
          v-for="hs in projectedHotspots"
          :key="hs.id"
          v-show="hs.visible"
          type="button"
          :style="{ left: `${hs.x}px`, top: `${hs.y}px` }"
          style="position: absolute; transform: translate(-50%, -50%); z-index: 6; display: inline-flex; align-items: center; gap: 5px; padding: 5px 10px; border-radius: 999px; border: 1.5px solid rgba(255,255,255,0.9); background: rgba(15,23,42,0.72); color: #fff; font-size: 11.5px; font-weight: 600; cursor: pointer; backdrop-filter: blur(8px); box-shadow: 0 8px 20px rgba(0,0,0,0.3)"
          @pointerdown.stop
          @click.stop="activeHotspot = hs"
        >
          <span style="width: 7px; height: 7px; border-radius: 50%; background: #38bdf8" />
          {{ hs.label }}
        </button>

        <!-- Active Hotspot Card -->
        <div
          v-if="activeHotspot && !stereoMode"
          class="glass-panel-strong"
          style="position: absolute; left: 14px; bottom: 14px; z-index: 10; max-width: 300px; padding: 12px 14px; border-radius: 14px"
          @pointerdown.stop
        >
          <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px">
            <span class="glass-tag blue">{{ activeHotspot.tag }}</span>
            <button type="button" style="border: none; background: transparent; cursor: pointer; font-size: 12px; color: var(--ink-muted)" @click="activeHotspot = null">
              收起
            </button>
          </div>
          <div style="font-weight: 700; font-size: 13.5px; margin-top: 4px">{{ activeHotspot.label }}</div>
          <div style="font-size: 12px; color: var(--ink-secondary); line-height: 1.55; margin-top: 2px">{{ activeHotspot.detail }}</div>
        </div>

        <!-- Zoom Controls -->
        <div style="position: absolute; right: 12px; bottom: 12px; z-index: 7; display: flex; gap: 6px" @pointerdown.stop>
          <button type="button" style="width: 30px; height: 30px; border-radius: 50%; border: 1px solid rgba(255,255,255,0.6); background: rgba(15,23,42,0.65); color: #fff; font-weight: 700; cursor: pointer" @click="fov = Math.max(38, fov - 8)">+</button>
          <button type="button" style="width: 30px; height: 30px; border-radius: 50%; border: 1px solid rgba(255,255,255,0.6); background: rgba(15,23,42,0.65); color: #fff; font-weight: 700; cursor: pointer" @click="fov = Math.min(92, fov + 8)">−</button>
        </div>
      </div>

      <!-- Scene Meta + Real Travel Time Comparison -->
      <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 10px; align-items: stretch">
        <div class="glass-panel" style="padding: 12px; display: flex; flex-direction: column; gap: 4px; font-size: 12.5px">
          <strong style="font-size: 13px">现场实况参考</strong>
          <div style="color: var(--ink-secondary)">光线建议：{{ activeScene.lightingTip }}</div>
          <div style="color: var(--ink-secondary)">拥挤度：{{ activeScene.crowdLevel }}</div>
        </div>

        <div class="glass-panel" style="padding: 12px; display: flex; flex-direction: column; gap: 6px; font-size: 12px">
          <div style="display: flex; justify-content: space-between; align-items: center">
            <strong style="font-size: 13px">从你出发要花多久</strong>
            <span class="glass-tag" :class="etaSource === 'amap' ? 'green' : 'amber'">
              {{ etaSource === 'amap' ? '高德实时测算' : '距离路网估算' }}
            </span>
          </div>
          <div v-if="etaModes.length" style="display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px">
            <div
              v-for="m in etaModes"
              :key="m.mode"
              style="padding: 6px 8px; border-radius: 10px; background: rgba(255,255,255,0.68); display: flex; justify-content: space-between; align-items: center; gap: 4px; white-space: nowrap; font-size: 11.5px"
            >
              <span><strong>{{ m.label }}</strong> {{ m.durationMinutes }}′</span>
              <span style="color: var(--ink-muted)">¥{{ m.costEstimate }}</span>
            </div>
          </div>
        </div>

        <div class="glass-panel" style="padding: 12px; display: flex; flex-direction: column; justify-content: center; gap: 8px">
          <button
            type="button"
            class="glass-btn-primary"
            style="width: 100%"
            @click="emit('openOnMap', { city: activeScene.city, placeName: activeScene.title.split('·')[0].trim(), lng: activeScene.lng, lat: activeScene.lat }); emit('close')"
          >
            决定去现场 · 在地图上定位规划
          </button>
          <div style="font-size: 11px; color: var(--ink-muted); text-align: center">
            提前看清场景与耗时，不再盲目跑空
          </div>
        </div>
      </div>
    </section>
  </div>
</template>
