<script setup lang="ts">
import { VRM, VRMLoaderPlugin, VRMUtils } from '@pixiv/three-vrm';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import type { AvatarConfig } from '../../types';
import { fetchVrmBuffer, getCustomVrmFile, VRM_PRESETS } from '../../utils/vrmCache';

const props = withDefaults(
  defineProps<{
    config?: Partial<AvatarConfig> | null;
    size?: number;
    autoRotate?: boolean;
    interactive?: boolean;
    speaking?: boolean;
    cameraView?: 'bust' | 'full';
    customVersion?: number;
    action?: 'idle' | 'walk' | 'wave' | 'point' | 'cheer';
    facing?: 'front' | 'left' | 'right';
    transparent?: boolean;
  }>(),
  {
    size: 280,
    autoRotate: false,
    interactive: true,
    speaking: false,
    cameraView: 'bust',
    customVersion: 0,
    action: 'idle',
    facing: 'front',
    transparent: false,
  }
);

const containerRef = ref<HTMLDivElement | null>(null);
const loading = ref(true);
const loadError = ref('');

let renderer: THREE.WebGLRenderer | null = null;
let scene: THREE.Scene | null = null;
let camera: THREE.PerspectiveCamera | null = null;
let controls: OrbitControls | null = null;
let currentVrm: VRM | null = null;
let vrmBaseYaw = Math.PI;
let hipsBaseY = 0;
let keyLight: THREE.DirectionalLight | null = null;
let rimLight: THREE.DirectionalLight | null = null;
let hemiLight: THREE.HemisphereLight | null = null;
let contourRingGroup: THREE.Group | null = null;
let rafId = 0;
let disposed = false;
let loadSeq = 0;

const effectiveView = computed(() => props.config?.cameraView || props.cameraView || 'bust');
const activeModelId = computed(() => props.config?.vrmModel || 'vroid_a');

const LIGHTING_THEMES = {
  studio: {
    hemiSky: '#FFFFFF',
    hemiGround: '#CBD5E1',
    keyColor: '#FFFDF7',
    keyIntensity: 0.92,
    rimColor: '#60A5FA',
    rimIntensity: 0.58,
    bgCss: 'radial-gradient(circle at 32% 24%, #ffffff 0%, #e0f2fe 58%, #cbd5e1 100%)',
  },
  sakura: {
    hemiSky: '#FFF1F2',
    hemiGround: '#FBCFE8',
    keyColor: '#FFF5F7',
    keyIntensity: 0.9,
    rimColor: '#F472B6',
    rimIntensity: 0.58,
    bgCss: 'radial-gradient(circle at 35% 25%, #ffffff 0%, #fce7f3 58%, #fbcfe8 100%)',
  },
  sunset: {
    hemiSky: '#FEF3C7',
    hemiGround: '#FDBA74',
    keyColor: '#FFE4B5',
    keyIntensity: 0.96,
    rimColor: '#FB923C',
    rimIntensity: 0.62,
    bgCss: 'radial-gradient(circle at 35% 25%, #fffbeb 0%, #fef3c7 55%, #fed7aa 100%)',
  },
  cyber: {
    hemiSky: '#E0E7FF',
    hemiGround: '#1E1B4B',
    keyColor: '#E0F2FE',
    keyIntensity: 0.88,
    rimColor: '#38BDF8',
    rimIntensity: 0.82,
    bgCss: 'radial-gradient(circle at 35% 25%, #1e293b 0%, #0f172a 65%, #1e1b4b 100%)',
  },
} as const;

const stageBackground = computed(() => {
  const theme = props.config?.lighting || 'studio';
  if (props.config?.bgColor && theme === 'studio') {
    return `radial-gradient(circle at 35% 24%, #ffffff 0%, ${props.config.bgColor} 64%, #cbd5e1 100%)`;
  }
  return LIGHTING_THEMES[theme]?.bgCss || LIGHTING_THEMES.studio.bgCss;
});

function applyLightingTheme() {
  const theme = LIGHTING_THEMES[props.config?.lighting || 'studio'] || LIGHTING_THEMES.studio;
  if (hemiLight) {
    hemiLight.color.set(theme.hemiSky);
    hemiLight.groundColor.set(theme.hemiGround);
  }
  if (keyLight) {
    keyLight.color.set(theme.keyColor);
    keyLight.intensity = theme.keyIntensity;
  }
  if (rimLight) {
    rimLight.color.set(theme.rimColor);
    rimLight.intensity = theme.rimIntensity;
  }
}

function updateCameraFraming() {
  if (!camera || !controls) return;
  if (!currentVrm) {
    if (effectiveView.value === 'full') {
      camera.position.set(0.24, 0.92, 3.15);
      controls.target.set(0, 0.85, 0);
    } else {
      camera.position.set(0.16, 1.38, 1.08);
      controls.target.set(0, 1.32, 0);
    }
    controls.update();
    return;
  }

  currentVrm.scene.updateMatrixWorld(true);
  const h = currentVrm.humanoid;
  const headNode = h?.getNormalizedBoneNode('head');
  const leftFoot = h?.getNormalizedBoneNode('leftFoot');
  const rightFoot = h?.getNormalizedBoneNode('rightFoot');

  const headPos = new THREE.Vector3();
  const lfPos = new THREE.Vector3();
  const rfPos = new THREE.Vector3();
  const hasHead = Boolean(headNode);
  if (headNode) headNode.getWorldPosition(headPos);
  if (leftFoot) leftFoot.getWorldPosition(lfPos);
  if (rightFoot) rightFoot.getWorldPosition(rfPos);

  const footY = leftFoot && rightFoot ? Math.min(lfPos.y, rfPos.y) : 0;
  const topY = hasHead ? headPos.y + 0.18 : 1.62;
  const height = Math.max(0.9, topY - footY);
  const cx = hasHead ? headPos.x : 0;
  const cz = hasHead ? headPos.z : 0;

  const halfFovTan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  if (effectiveView.value === 'full') {
    const dist = (height * 0.69) / halfFovTan;
    const targetY = footY + height * 0.53;
    camera.position.set(cx + dist * 0.06, targetY + height * 0.03, cz + dist);
    controls.target.set(cx, targetY, cz);
  } else {
    const bustSpan = Math.max(0.42, height * 0.28);
    const dist = (bustSpan * 0.56) / halfFovTan;
    const targetY = hasHead ? headPos.y + 0.01 : footY + height * 0.85;
    camera.position.set(cx + dist * 0.12, targetY + 0.02, cz + dist);
    controls.target.set(cx, targetY, cz);
  }
  controls.update();
}

function disposeVrm(vrm: VRM) {
  if (scene) scene.remove(vrm.scene);
  VRMUtils.deepDispose(vrm.scene);
}

async function loadVrmModel() {
  if (!scene) return;
  const seq = ++loadSeq;
  loading.value = true;
  loadError.value = '';

  try {
    const custom = getCustomVrmFile();
    let buffer: ArrayBuffer;
    if (custom) {
      buffer = custom.buffer.slice(0);
    } else {
      const preset = VRM_PRESETS.find((p) => p.id === activeModelId.value) ?? VRM_PRESETS[0];
      const cached = await fetchVrmBuffer(preset.url);
      buffer = cached.slice(0);
    }

    if (disposed || seq !== loadSeq) return;

    const loader = new GLTFLoader();
    loader.register((parser) => new VRMLoaderPlugin(parser));
    const gltf = await loader.parseAsync(buffer, '');

    if (disposed || seq !== loadSeq) return;

    const vrm = gltf.userData.vrm as VRM | undefined;
    if (!vrm) throw new Error('无效的 3D 角色模型文件');

    VRMUtils.removeUnnecessaryVertices(gltf.scene);
    VRMUtils.combineSkeletons(gltf.scene);
    VRMUtils.rotateVRM0(vrm);
    // Preserve front-facing base yaw so applyNaturalPose never flips VRM0 models backwards
    vrmBaseYaw = vrm.scene.rotation.y;
    const initialHips = vrm.humanoid?.getNormalizedBoneNode('hips');
    hipsBaseY = initialHips ? initialHips.position.y : 0;

    vrm.scene.traverse((obj) => {
      obj.frustumCulled = false;
    });

    if (currentVrm) {
      disposeVrm(currentVrm);
    }
    currentVrm = vrm;
    scene.add(vrm.scene);

    // Pose naturally out of T-pose immediately
    applyNaturalPose(vrm, 0, 1);
    updateCameraFraming();
    loading.value = false;
  } catch (err) {
    if (seq === loadSeq) {
      loadError.value = err instanceof Error ? err.message : '3D 模型加载失败';
      loading.value = false;
    }
  }
}

function lerpVal(cur: number, target: number, alpha = 0.16) {
  return cur + (target - cur) * alpha;
}

function setRot(node: THREE.Object3D | null, tx: number, ty: number, tz: number, alpha = 0.16) {
  if (!node) return;
  node.rotation.x = lerpVal(node.rotation.x, tx, alpha);
  node.rotation.y = lerpVal(node.rotation.y, ty, alpha);
  node.rotation.z = lerpVal(node.rotation.z, tz, alpha);
}

function dampAlpha(rate: number, dt: number) {
  return 1 - Math.exp(-rate * Math.max(0.004, dt));
}

function applyNaturalPose(vrm: VRM, t: number, dt = 0.016) {
  const h = vrm.humanoid;
  if (!h) return;

  const hips = h.getNormalizedBoneNode('hips');
  const spine = h.getNormalizedBoneNode('spine');
  const chest = h.getNormalizedBoneNode('chest');
  const upperChest = h.getNormalizedBoneNode('upperChest');
  const neck = h.getNormalizedBoneNode('neck');
  const head = h.getNormalizedBoneNode('head');

  const leftShoulder = h.getNormalizedBoneNode('leftShoulder');
  const rightShoulder = h.getNormalizedBoneNode('rightShoulder');
  const leftUpper = h.getNormalizedBoneNode('leftUpperArm');
  const rightUpper = h.getNormalizedBoneNode('rightUpperArm');
  const leftLower = h.getNormalizedBoneNode('leftLowerArm');
  const rightLower = h.getNormalizedBoneNode('rightLowerArm');
  const leftHand = h.getNormalizedBoneNode('leftHand');
  const rightHand = h.getNormalizedBoneNode('rightHand');

  const leftUpperLeg = h.getNormalizedBoneNode('leftUpperLeg');
  const rightUpperLeg = h.getNormalizedBoneNode('rightUpperLeg');
  const leftLowerLeg = h.getNormalizedBoneNode('leftLowerLeg');
  const rightLowerLeg = h.getNormalizedBoneNode('rightLowerLeg');
  const leftFoot = h.getNormalizedBoneNode('leftFoot');
  const rightFoot = h.getNormalizedBoneNode('rightFoot');

  const breathe = Math.sin(t * 1.9);
  const act = props.action || 'idle';
  const aFast = dampAlpha(12, dt);
  const aMed = dampAlpha(8.5, dt);
  const aSoft = dampAlpha(6.5, dt);

  // Smoothly face direction relative to model's calibrated front-facing yaw
  const yawOffset = props.facing === 'right' ? 0.52 : props.facing === 'left' ? -0.52 : 0;
  vrm.scene.rotation.y = lerpVal(vrm.scene.rotation.y, vrmBaseYaw + yawOffset, aMed);

  // VRM 0.x normalized bone axes (after rotateVRM0 -> facing +Z in world):
  // - leftUpperArm  (+Z = down ~+1.26, -Z = raised overhead ~-0.95)
  // - rightUpperArm (-Z = down ~-1.26, +Z = raised overhead ~+0.95)
  // - Upper legs    (+X = swing forward, -X = swing back)
  // - Lower legs    (-X = bend knee backward naturally, never positive)

  if (act === 'walk') {
    const phase = t * 6.8;
    const stride = Math.sin(phase);
    const cosStride = Math.cos(phase);
    const leftSwing = Math.max(0, stride);
    const rightSwing = Math.max(0, -stride);
    const bounce = Math.abs(cosStride) * 0.028;

    if (hips) hips.position.y = lerpVal(hips.position.y, hipsBaseY + bounce, aFast);
    setRot(hips, -0.025, stride * 0.085, stride * 0.032, aFast);

    // Legs & anatomically backward-bending knees
    setRot(leftUpperLeg, stride * 0.42, 0, 0.025, aFast);
    setRot(rightUpperLeg, -stride * 0.42, 0, -0.025, aFast);
    setRot(leftLowerLeg, -(0.06 + rightSwing * 0.46 + Math.max(0, -cosStride) * 0.2), 0, 0, aFast);
    setRot(rightLowerLeg, -(0.06 + leftSwing * 0.46 + Math.max(0, cosStride) * 0.2), 0, 0, aFast);
    setRot(leftFoot, cosStride * 0.16, 0, 0, aFast);
    setRot(rightFoot, -cosStride * 0.16, 0, 0, aFast);

    // Opposite natural arm swing with relaxed shoulders & softly bent elbows
    setRot(leftShoulder, 0, -stride * 0.05, 0.05, aMed);
    setRot(rightShoulder, 0, stride * 0.05, -0.05, aMed);
    setRot(leftUpper, -stride * 0.36 + 0.04, 0, 1.24, aFast);
    setRot(rightUpper, stride * 0.36 + 0.04, 0, -1.24, aFast);
    setRot(leftLower, 0.12, -0.26 - Math.max(0, -stride) * 0.24, -0.05, aFast);
    setRot(rightLower, 0.12, 0.26 + Math.max(0, stride) * 0.24, 0.05, aFast);
    setRot(leftHand, 0, 0, -0.06, aMed);
    setRot(rightHand, 0, 0, 0.06, aMed);

    // Counter-rotating torso & energetic head bob
    setRot(spine, -0.03, -stride * 0.055, -stride * 0.018, aMed);
    setRot(chest, -0.02, -stride * 0.065, 0, aMed);
    setRot(upperChest, 0, -stride * 0.04, 0, aMed);
    setRot(neck, 0.015, stride * 0.035, 0, aMed);
    setRot(head, props.speaking ? Math.sin(t * 4.6) * 0.045 : -0.02 + Math.abs(cosStride) * 0.025, 0, Math.sin(phase * 0.5) * 0.032, aMed);
    return;
  }

  if (act === 'cheer') {
    const hopPhase = t * 6.4;
    const rawHop = Math.sin(hopPhase);
    const hop = Math.max(0, rawHop) * 0.058;
    const kneeSquat = rawHop < 0 ? Math.abs(rawHop) * 0.18 : 0.04;
    const sway = Math.sin(t * 6.4);

    if (hips) hips.position.y = lerpVal(hips.position.y, hipsBaseY + hop - kneeSquat * 0.05, aFast);
    setRot(hips, -0.02, sway * 0.05, sway * 0.04, aFast);

    // Subtle celebratory bounce in legs
    setRot(leftUpperLeg, kneeSquat * 0.65, 0, 0.055, aFast);
    setRot(rightUpperLeg, kneeSquat * 0.65, 0, -0.055, aFast);
    setRot(leftLowerLeg, -kneeSquat * 1.25, 0, 0, aFast);
    setRot(rightLowerLeg, -kneeSquat * 1.25, 0, 0, aFast);
    setRot(leftFoot, kneeSquat * 0.45, 0, 0, aFast);
    setRot(rightFoot, kneeSquat * 0.45, 0, 0, aFast);

    // Both arms raised high overhead in joyful V-cheer!
    setRot(leftShoulder, 0, 0, -0.18, aFast);
    setRot(rightShoulder, 0, 0, 0.18, aFast);
    setRot(leftUpper, 0.16, -0.18, -0.94 + sway * 0.12, aFast);
    setRot(rightUpper, 0.16, 0.18, 0.94 + sway * 0.12, aFast);
    setRot(leftLower, 0.12, -0.34, -0.32 - Math.abs(sway) * 0.1, aFast);
    setRot(rightLower, 0.12, 0.34, 0.32 + Math.abs(sway) * 0.1, aFast);
    setRot(leftHand, 0.08, 0, -0.18 + sway * 0.16, aFast);
    setRot(rightHand, 0.08, 0, 0.18 + sway * 0.16, aFast);

    setRot(spine, 0.04, 0, -sway * 0.03, aMed);
    setRot(chest, 0.04, 0, 0, aMed);
    setRot(upperChest, 0.03, 0, 0, aMed);
    setRot(neck, 0.03, 0, 0, aMed);
    setRot(head, 0.04 + Math.sin(hopPhase) * 0.03, 0, sway * 0.065, aMed);
    return;
  }

  // Grounded graceful standing base for wave, point, and idle
  const idleSway = Math.sin(t * 0.85);
  if (hips) hips.position.y = lerpVal(hips.position.y, hipsBaseY + breathe * 0.004, aSoft);
  setRot(hips, 0, act === 'point' ? -0.1 : idleSway * 0.025, act === 'idle' ? idleSway * 0.026 : 0.015, aSoft);
  setRot(leftUpperLeg, 0.01, 0, 0.032, aSoft);
  setRot(rightUpperLeg, -0.015, 0, -0.032, aSoft);
  setRot(leftLowerLeg, -0.025, 0, 0, aSoft);
  setRot(rightLowerLeg, -0.02, 0, 0, aSoft);
  setRot(leftFoot, 0.015, 0, 0, aSoft);
  setRot(rightFoot, 0.015, 0, 0, aSoft);

  if (act === 'wave') {
    const waveOsc = Math.sin(t * 7.8);
    // Left arm relaxed naturally at side
    setRot(leftShoulder, 0, 0, 0.06, aMed);
    setRot(leftUpper, 0.06, -0.04, 1.28 + breathe * 0.02, aMed);
    setRot(leftLower, 0.08, -0.22, -0.06, aMed);
    setRot(leftHand, 0, 0, -0.08, aMed);

    // Right arm lifted cheerfully beside cheek & waving side to side
    setRot(rightShoulder, 0, 0.08, 0.16, aFast);
    setRot(rightUpper, 0.34, 0.24, 0.56 + breathe * 0.03, aFast);
    setRot(rightLower, 0.22, 0.26, 1.18 + waveOsc * 0.34, aFast);
    setRot(rightHand, 0.06, 0, 0.12 + waveOsc * 0.22, aFast);

    setRot(spine, -0.015, 0.05, -0.03, aMed);
    setRot(chest, -0.01, 0.05, -0.02, aMed);
    setRot(upperChest, 0, 0.03, 0, aMed);
    setRot(neck, 0, -0.04, 0.04, aMed);
    setRot(head, -0.02, -0.04, 0.095 + Math.sin(t * 3.2) * 0.035, aMed);
    return;
  }

  if (act === 'point') {
    const pulse = Math.sin(t * 3.2);
    // Left hand gracefully near waist
    setRot(leftShoulder, 0, 0, 0.06, aMed);
    setRot(leftUpper, 0.08, -0.08, 1.16, aMed);
    setRot(leftLower, 0.1, -0.58, -0.18, aMed);
    setRot(leftHand, 0, 0, -0.12, aMed);

    // Right arm extended gracefully forward-right guiding the way
    setRot(rightShoulder, 0, 0.16, 0.06, aFast);
    setRot(rightUpper, 0.12, 0.92 + pulse * 0.04, -0.26 + pulse * 0.03, aFast);
    setRot(rightLower, 0.06, 0.24 + pulse * 0.04, 0.08, aFast);
    setRot(rightHand, 0, 0.08, 0.06 + pulse * 0.05, aFast);

    setRot(spine, -0.025, -0.12, 0.02, aMed);
    setRot(chest, -0.02, -0.1, 0.01, aMed);
    setRot(upperChest, 0, -0.06, 0, aMed);
    setRot(neck, 0, -0.08, 0, aMed);
    setRot(head, -0.02 + pulse * 0.015, -0.14, 0.035, aMed);
    return;
  }

  // Relaxed anime idle + lively speaking-synced gestures
  setRot(leftShoulder, 0, 0, 0.06 + breathe * 0.012, aSoft);
  setRot(rightShoulder, 0, 0, -0.06 - breathe * 0.012, aSoft);

  if (props.speaking) {
    const g1 = Math.sin(t * 3.4);
    const g2 = Math.cos(t * 2.8);
    setRot(leftUpper, 0.22 + g2 * 0.07, -0.18, 1.12 + breathe * 0.02, aMed);
    setRot(rightUpper, 0.34 + g1 * 0.09, 0.24, -1.04 - breathe * 0.02, aMed);
    setRot(leftLower, 0.14, -0.56 + g2 * 0.12, -0.12, aMed);
    setRot(rightLower, 0.18, 0.68 + g1 * 0.14, 0.14, aMed);
    setRot(leftHand, 0.06, 0, -0.08 + g2 * 0.08, aMed);
    setRot(rightHand, 0.08, 0, 0.1 + g1 * 0.1, aMed);
  } else {
    setRot(leftUpper, 0.06 + breathe * 0.015, -0.04, 1.28 + breathe * 0.02, aSoft);
    setRot(rightUpper, 0.06 + breathe * 0.015, 0.04, -1.28 - breathe * 0.02, aSoft);
    setRot(leftLower, 0.08, -0.22, -0.06, aSoft);
    setRot(rightLower, 0.08, 0.22, 0.06, aSoft);
    setRot(leftHand, 0, 0, -0.08, aSoft);
    setRot(rightHand, 0, 0, 0.08, aSoft);
  }

  setRot(spine, breathe * 0.016, 0, -idleSway * 0.016, aSoft);
  setRot(chest, breathe * 0.018, 0, 0, aSoft);
  setRot(upperChest, breathe * 0.012, 0, 0, aSoft);
  setRot(neck, 0, Math.sin(t * 0.6) * 0.05, 0, aSoft);
  setRot(
    head,
    props.speaking ? Math.sin(t * 3.5) * 0.042 : Math.sin(t * 0.72) * 0.022,
    Math.sin(t * 0.55) * 0.04,
    props.speaking ? Math.sin(t * 2.7) * 0.048 : Math.sin(t * 0.9) * 0.032,
    aSoft
  );
}

function updateExpressions(vrm: VRM, t: number) {
  const em = vrm.expressionManager;
  if (!em) return;

  // Sync base mood with lively action emotion
  const mood = props.config?.expression || 'happy';
  const act = props.action || 'idle';
  const happyVal =
    act === 'cheer'
      ? 0.92
      : act === 'wave'
        ? 0.78
        : act === 'walk'
          ? 0.62
          : act === 'point'
            ? 0.52
            : mood === 'happy'
              ? 0.55
              : 0;
  em.setValue('happy', happyVal);
  em.setValue('relaxed', act === 'idle' && mood === 'relaxed' ? 0.65 : 0);
  em.setValue('surprised', act === 'idle' && mood === 'surprised' ? 0.5 : act === 'cheer' ? 0.14 : 0);

  // Natural blinking every ~3.9s
  const blinkCycle = t % 3.9;
  let blinkVal = 0;
  if (blinkCycle > 3.74) {
    blinkVal = Math.sin(((blinkCycle - 3.74) / 0.16) * Math.PI);
  }
  em.setValue('blink', blinkVal);

  // Speaking VRM lip-sync
  if (props.speaking) {
    const aa = Math.max(0, Math.sin(t * 11) * 0.55 + Math.sin(t * 17) * 0.28);
    const ih = Math.max(0, Math.cos(t * 9) * 0.32);
    const ou = Math.max(0, Math.sin(t * 7 + 1.2) * 0.35);
    em.setValue('aa', Math.min(0.85, aa));
    em.setValue('ih', Math.min(0.4, ih));
    em.setValue('ou', Math.min(0.45, ou));
  } else {
    em.setValue('aa', 0);
    em.setValue('ih', 0);
    em.setValue('ou', 0);
  }
}

function initScene() {
  const el = containerRef.value;
  if (!el) return;

  const w = props.size;
  const h = Math.round(props.size * 1.18);

  scene = new THREE.Scene();

  camera = new THREE.PerspectiveCamera(28, w / h, 0.1, 30);

  renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: true,
    preserveDrawingBuffer: true,
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(w, h);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.92;

  el.innerHTML = '';
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  el.appendChild(renderer.domElement);

  // Balanced 3-point lighting tailored for anime MToon materials (prevents washed-out face highlights)
  hemiLight = new THREE.HemisphereLight('#FFFFFF', '#CBD5E1', 0.62);
  scene.add(hemiLight);

  keyLight = new THREE.DirectionalLight('#FFFDF7', 0.92);
  keyLight.position.set(1.6, 2.5, 2.4);
  scene.add(keyLight);

  rimLight = new THREE.DirectionalLight('#93C5FD', 0.58);
  rimLight.position.set(-2.0, 1.8, -2.2);
  scene.add(rimLight);

  applyLightingTheme();

  // Frosted Glass Pedestal + Cartographic Contour Rings + Soft Contact Shadow
  if (!props.transparent) {
    const pedestal = new THREE.Mesh(
      new THREE.CylinderGeometry(0.44, 0.52, 0.045, 48),
      new THREE.MeshStandardMaterial({
        color: '#FFFFFF',
        roughness: 0.22,
        metalness: 0.06,
        transparent: true,
        opacity: 0.78,
      })
    );
    pedestal.position.set(0, -0.022, 0);
    scene.add(pedestal);

    // Soft radial contact shadow under feet so the character feels grounded
    const shadowCanvas = document.createElement('canvas');
    shadowCanvas.width = 128;
    shadowCanvas.height = 128;
    const sCtx = shadowCanvas.getContext('2d');
    if (sCtx) {
      const grad = sCtx.createRadialGradient(64, 64, 4, 64, 64, 60);
      grad.addColorStop(0, 'rgba(15, 23, 42, 0.28)');
      grad.addColorStop(0.55, 'rgba(15, 23, 42, 0.08)');
      grad.addColorStop(1, 'rgba(15, 23, 42, 0)');
      sCtx.fillStyle = grad;
      sCtx.fillRect(0, 0, 128, 128);
    }
    const shadowTex = new THREE.CanvasTexture(shadowCanvas);
    const contactShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(0.72, 0.72),
      new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false })
    );
    contactShadow.rotation.x = -Math.PI / 2;
    contactShadow.position.y = 0.003;
    scene.add(contactShadow);

    // Gently rotating concentric contour / orbit rings
    contourRingGroup = new THREE.Group();
    const innerRing = new THREE.Mesh(
      new THREE.RingGeometry(0.49, 0.51, 64),
      new THREE.MeshBasicMaterial({ color: '#3b82f6', side: THREE.DoubleSide, transparent: true, opacity: 0.34 })
    );
    innerRing.rotation.x = -Math.PI / 2;
    innerRing.position.y = 0.004;
    contourRingGroup.add(innerRing);

    const outerRing = new THREE.Mesh(
      new THREE.RingGeometry(0.6, 0.614, 72),
      new THREE.MeshBasicMaterial({ color: '#64748b', side: THREE.DoubleSide, transparent: true, opacity: 0.22 })
    );
    outerRing.rotation.x = -Math.PI / 2;
    outerRing.position.y = 0.002;
    contourRingGroup.add(outerRing);

    scene.add(contourRingGroup);
  }

  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.enablePan = false;
  controls.minDistance = 0.65;
  controls.maxDistance = 6.0;
  controls.maxPolarAngle = Math.PI * 0.62;
  controls.minPolarAngle = Math.PI * 0.25;
  controls.enabled = props.interactive;
  controls.autoRotate = props.autoRotate;
  controls.autoRotateSpeed = 1.2;

  updateCameraFraming();
  void loadVrmModel();

  const clock = new THREE.Clock();
  let elapsed = 0;

  const animate = () => {
    if (disposed) return;
    rafId = requestAnimationFrame(animate);
    const delta = Math.min(clock.getDelta(), 0.05);
    elapsed += delta;

    if (currentVrm) {
      applyNaturalPose(currentVrm, elapsed, delta);
      updateExpressions(currentVrm, elapsed);
      currentVrm.update(delta);
    }

    if (contourRingGroup) {
      contourRingGroup.rotation.y = elapsed * 0.22;
    }

    if (controls) {
      controls.autoRotate = props.autoRotate && !props.speaking;
      controls.update();
    }

    if (renderer && scene && camera) {
      renderer.render(scene, camera);
    }
  };

  animate();
}

onMounted(() => {
  disposed = false;
  initScene();
});

watch([activeModelId, () => props.customVersion], () => {
  void loadVrmModel();
});

watch(
  () => props.config?.lighting,
  () => applyLightingTheme()
);

watch(effectiveView, () => updateCameraFraming());

watch(
  () => props.size,
  (newSize) => {
    if (renderer && camera) {
      const h = Math.round(newSize * 1.18);
      camera.aspect = newSize / h;
      camera.updateProjectionMatrix();
      renderer.setSize(newSize, h);
    }
  }
);

onUnmounted(() => {
  disposed = true;
  cancelAnimationFrame(rafId);
  if (currentVrm) {
    disposeVrm(currentVrm);
    currentVrm = null;
  }
  controls?.dispose();
  renderer?.dispose();
  renderer = null;
  scene = null;
  camera = null;
});

defineExpose({
  exportPng: () => {
    if (!renderer || !scene || !camera) return;
    renderer.render(scene, camera);
    const a = document.createElement('a');
    a.download = 'citymate-vrm-3d.png';
    a.href = renderer.domElement.toDataURL('image/png');
    a.click();
  },
});
</script>

<template>
  <div
    style="position: relative; display: inline-block; user-select: none; overflow: hidden"
    :style="{
      width: `${size}px`,
      height: `${Math.round(size * 1.18)}px`,
      borderRadius: transparent ? '0' : '22px',
      background: transparent ? 'transparent' : stageBackground,
      boxShadow: transparent ? 'none' : '0 18px 42px rgba(15, 23, 42, 0.14), inset 0 1px 0 rgba(255,255,255,0.88)',
      cursor: interactive ? 'grab' : 'default',
    }"
  >
    <div ref="containerRef" style="width: 100%; height: 100%" />

    <div
      v-if="loading && !transparent"
      style="
        position: absolute;
        inset: 0;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 8px;
        background: rgba(255, 255, 255, 0.55);
        backdrop-filter: blur(10px);
        font-size: 12.5px;
        font-weight: 600;
        color: #1e293b;
      "
    >
      <span>正在唤醒你的 3D 探索分身...</span>
    </div>

    <div
      v-if="loadError"
      style="
        position: absolute;
        inset: 0;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 16px;
        text-align: center;
        color: #e11d48;
        font-size: 12.5px;
        font-weight: 600;
      "
    >
      {{ loadError }}
    </div>

    <span
      v-if="speaking && !loading && !transparent"
      style="
        position: absolute;
        top: 10px;
        right: 10px;
        background: linear-gradient(135deg, #ec4899, #2563eb);
        color: #fff;
        font-size: 11px;
        font-weight: 700;
        padding: 3px 10px;
        border-radius: 999px;
        box-shadow: 0 4px 12px rgba(37, 99, 235, 0.3);
      "
    >
      语音口型同步中...
    </span>

    <span
      v-if="interactive && !loading"
      style="
        position: absolute;
        bottom: 8px;
        left: 50%;
        transform: translateX(-50%);
        background: rgba(15, 23, 42, 0.65);
        backdrop-filter: blur(8px);
        color: #fff;
        font-size: 11px;
        padding: 3px 10px;
        border-radius: 999px;
        pointer-events: none;
        white-space: nowrap;
      "
    >
      VRM 高精 3D · 拖拽旋转 / 滚轮缩放
    </span>
  </div>
</template>
