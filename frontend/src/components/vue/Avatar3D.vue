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
    keyIntensity: 1.55,
    rimColor: '#60A5FA',
    rimIntensity: 1.15,
    bgCss: 'radial-gradient(circle at 32% 24%, #ffffff 0%, #e0f2fe 58%, #cbd5e1 100%)',
  },
  sakura: {
    hemiSky: '#FFF1F2',
    hemiGround: '#FBCFE8',
    keyColor: '#FFF5F7',
    keyIntensity: 1.5,
    rimColor: '#F472B6',
    rimIntensity: 1.15,
    bgCss: 'radial-gradient(circle at 35% 25%, #ffffff 0%, #fce7f3 58%, #fbcfe8 100%)',
  },
  sunset: {
    hemiSky: '#FEF3C7',
    hemiGround: '#FDBA74',
    keyColor: '#FFE4B5',
    keyIntensity: 1.65,
    rimColor: '#FB923C',
    rimIntensity: 1.2,
    bgCss: 'radial-gradient(circle at 35% 25%, #fffbeb 0%, #fef3c7 55%, #fed7aa 100%)',
  },
  cyber: {
    hemiSky: '#E0E7FF',
    hemiGround: '#1E1B4B',
    keyColor: '#E0F2FE',
    keyIntensity: 1.45,
    rimColor: '#38BDF8',
    rimIntensity: 1.45,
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
    const dist = (height * 0.62) / halfFovTan;
    const targetY = footY + height * 0.49;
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
    applyNaturalPose(vrm, 0);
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

function applyNaturalPose(vrm: VRM, t: number) {
  const h = vrm.humanoid;
  if (!h) return;

  const hips = h.getNormalizedBoneNode('hips');
  const leftUpper = h.getNormalizedBoneNode('leftUpperArm');
  const rightUpper = h.getNormalizedBoneNode('rightUpperArm');
  const leftLower = h.getNormalizedBoneNode('leftLowerArm');
  const rightLower = h.getNormalizedBoneNode('rightLowerArm');
  const leftUpperLeg = h.getNormalizedBoneNode('leftUpperLeg');
  const rightUpperLeg = h.getNormalizedBoneNode('rightUpperLeg');
  const leftLowerLeg = h.getNormalizedBoneNode('leftLowerLeg');
  const rightLowerLeg = h.getNormalizedBoneNode('rightLowerLeg');
  const leftFoot = h.getNormalizedBoneNode('leftFoot');
  const rightFoot = h.getNormalizedBoneNode('rightFoot');
  const spine = h.getNormalizedBoneNode('spine');
  const chest = h.getNormalizedBoneNode('chest');
  const neck = h.getNormalizedBoneNode('neck');
  const head = h.getNormalizedBoneNode('head');

  const breathe = Math.sin(t * 1.8);
  const act = props.action || 'idle';

  // Smoothly face direction relative to model's calibrated front-facing yaw
  const yawOffset = props.facing === 'right' ? 0.52 : props.facing === 'left' ? -0.52 : 0;
  vrm.scene.rotation.y = lerpVal(vrm.scene.rotation.y, vrmBaseYaw + yawOffset, 0.14);

  if (act === 'walk') {
    const stride = Math.sin(t * 6.4);
    const cosStride = Math.cos(t * 6.4);
    if (hips) hips.position.y = lerpVal(hips.position.y, hipsBaseY + Math.abs(stride) * 0.032, 0.25);
    setRot(hips, 0.02, stride * 0.07, stride * 0.028, 0.2);

    setRot(leftUpperLeg, stride * 0.44, 0, 0.02, 0.22);
    setRot(rightUpperLeg, -stride * 0.44, 0, -0.02, 0.22);
    setRot(leftLowerLeg, Math.max(0.06, -stride * 0.48), 0, 0, 0.22);
    setRot(rightLowerLeg, Math.max(0.06, stride * 0.48), 0, 0, 0.22);
    setRot(leftFoot, cosStride * 0.18, 0, 0, 0.2);
    setRot(rightFoot, -cosStride * 0.18, 0, 0, 0.2);

    setRot(leftUpper, -stride * 0.34, 0, 1.18, 0.2);
    setRot(rightUpper, stride * 0.34, 0, -1.18, 0.2);
    setRot(leftLower, -0.32, 0.24, 0.06, 0.2);
    setRot(rightLower, -0.32, -0.24, -0.06, 0.2);

    setRot(spine, 0.04, -stride * 0.05, 0, 0.18);
    setRot(chest, 0.02, -stride * 0.06, 0, 0.18);
    setRot(neck, 0, stride * 0.03, 0, 0.16);
    setRot(head, props.speaking ? Math.sin(t * 4.5) * 0.04 : 0.02, 0, Math.sin(t * 3.2) * 0.03, 0.16);
    return;
  }

  // Non-walk baseline leg/hip posture (smoothly settle)
  if (hips) hips.position.y = lerpVal(hips.position.y, hipsBaseY + (act === 'cheer' ? Math.abs(Math.sin(t * 6.8)) * 0.04 : 0), 0.18);
  setRot(hips, 0, 0, act === 'idle' ? Math.sin(t * 0.75) * 0.022 : 0, 0.12);
  setRot(leftUpperLeg, 0, 0, 0.02, 0.15);
  setRot(rightUpperLeg, 0, 0, -0.02, 0.15);
  setRot(leftLowerLeg, 0, 0, 0, 0.15);
  setRot(rightLowerLeg, 0, 0, 0, 0.15);
  setRot(leftFoot, 0, 0, 0, 0.15);
  setRot(rightFoot, 0, 0, 0, 0.15);

  if (act === 'wave') {
    setRot(leftUpper, 0.08, 0, 1.2 + breathe * 0.02, 0.16);
    setRot(leftLower, -0.18, 0.16, 0.05, 0.16);
    setRot(rightUpper, -0.26, 0, -0.34, 0.18);
    setRot(rightLower, -0.22, -0.18, -0.84 + Math.sin(t * 7.5) * 0.32, 0.22);
    setRot(spine, breathe * 0.016, 0.04, -0.03, 0.15);
    setRot(chest, breathe * 0.015, 0.04, 0, 0.15);
    setRot(neck, 0, -0.04, 0.03, 0.15);
    setRot(head, -0.03, -0.04, 0.08 + Math.sin(t * 3.0) * 0.035, 0.15);
    return;
  }

  if (act === 'point') {
    setRot(leftUpper, 0.08, 0, 1.2, 0.16);
    setRot(leftLower, -0.2, 0.18, 0.05, 0.16);
    setRot(rightUpper, -0.92 + Math.sin(t * 2.6) * 0.035, 0, -0.9, 0.18);
    setRot(rightLower, -0.14, -0.12, -0.05, 0.18);
    setRot(spine, 0.03, -0.1, 0, 0.15);
    setRot(chest, 0.02, -0.08, 0, 0.15);
    setRot(neck, 0, -0.08, 0, 0.15);
    setRot(head, 0.02, -0.12, 0.02, 0.15);
    return;
  }

  if (act === 'cheer') {
    setRot(leftUpper, -0.4, 0, 0.28 + Math.sin(t * 6.8) * 0.14, 0.2);
    setRot(rightUpper, -0.4, 0, -0.28 - Math.sin(t * 6.8) * 0.14, 0.2);
    setRot(leftLower, -0.18, 0.1, 0.24, 0.2);
    setRot(rightLower, -0.18, -0.1, -0.24, 0.2);
    setRot(spine, -0.03, 0, 0, 0.18);
    setRot(chest, -0.03, 0, 0, 0.18);
    setRot(neck, -0.02, 0, 0, 0.16);
    setRot(head, -0.05, 0, Math.sin(t * 5.6) * 0.055, 0.16);
    return;
  }

  // Relaxed idle + natural speaking-synced gestures
  setRot(leftUpper, props.speaking ? -0.08 + Math.cos(t * 3.0) * 0.05 : 0.07, 0, 1.2 + breathe * 0.02, 0.12);
  setRot(rightUpper, props.speaking ? -0.18 + Math.sin(t * 3.8) * 0.08 : 0.07, 0, -1.2 - breathe * 0.02, 0.12);
  setRot(leftLower, -0.18, 0.16, 0.05, 0.12);
  setRot(rightLower, props.speaking ? -0.28 : -0.18, props.speaking ? -0.32 + Math.sin(t * 4.2) * 0.09 : -0.16, -0.05, 0.14);
  setRot(spine, breathe * 0.014, 0, -Math.sin(t * 0.75) * 0.015, 0.12);
  setRot(chest, breathe * 0.016, 0, 0, 0.12);
  setRot(neck, 0, Math.sin(t * 0.65) * 0.045, 0, 0.12);
  setRot(
    head,
    props.speaking ? Math.sin(t * 3.4) * 0.038 : Math.sin(t * 0.7) * 0.018,
    Math.sin(t * 0.55) * 0.03,
    props.speaking ? Math.sin(t * 2.6) * 0.045 : Math.sin(t * 0.9) * 0.028,
    0.12
  );
}

function updateExpressions(vrm: VRM, t: number) {
  const em = vrm.expressionManager;
  if (!em) return;

  // Base mood expression
  const mood = props.config?.expression || 'happy';
  em.setValue('happy', mood === 'happy' ? 0.55 : 0);
  em.setValue('relaxed', mood === 'relaxed' ? 0.65 : 0);
  em.setValue('surprised', mood === 'surprised' ? 0.5 : 0);

  // Natural blinking every ~4s
  const blinkCycle = t % 4.1;
  let blinkVal = 0;
  if (blinkCycle > 3.92) {
    blinkVal = Math.sin(((blinkCycle - 3.92) / 0.18) * Math.PI);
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
  renderer.toneMappingExposure = 1.08;

  el.innerHTML = '';
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  el.appendChild(renderer.domElement);

  // Studio 3-point lighting tailored for anime MToon materials
  hemiLight = new THREE.HemisphereLight('#FFFFFF', '#CBD5E1', 1.15);
  scene.add(hemiLight);

  keyLight = new THREE.DirectionalLight('#FFFDF7', 1.45);
  keyLight.position.set(1.8, 2.6, 2.4);
  scene.add(keyLight);

  rimLight = new THREE.DirectionalLight('#93C5FD', 0.85);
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
      applyNaturalPose(currentVrm, elapsed);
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
