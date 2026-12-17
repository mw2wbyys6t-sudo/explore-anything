<script setup lang="ts">
import * as THREE from 'three';
import { onMounted, onUnmounted, ref, watch } from 'vue';
import type { AvatarConfig } from '../../types';

const props = withDefaults(
  defineProps<{
    config?: Partial<AvatarConfig> | null;
    size?: number;
    autoRotate?: boolean;
    interactive?: boolean;
    speaking?: boolean;
  }>(),
  {
    size: 260,
    autoRotate: true,
    interactive: true,
    speaking: false,
  }
);

const containerRef = ref<HTMLDivElement | null>(null);
const webglError = ref(false);

const DEFAULT_AVATAR: AvatarConfig = {
  bodyType: 'standard',
  faceShape: 'oval',
  skinTone: '#FDE2D2',
  eyes: 'sparkle',
  eyebrows: 'natural',
  mouth: 'smile',
  frontHair: 'bangs',
  backHair: 'bob',
  hairColor: '#2B2D42',
  top: 'hoodie',
  topColor: '#2563EB',
  bottom: 'jeans',
  coat: 'none',
  shoes: 'sneakers',
  hat: 'none',
  glasses: 'none',
  earrings: 'none',
  bag: 'crossbody',
  accessory: 'camera',
  bgColor: '#DBEAFE',
};

let renderer: THREE.WebGLRenderer | null = null;
let scene: THREE.Scene | null = null;
let camera: THREE.PerspectiveCamera | null = null;
let rootGroup: THREE.Group | null = null;
let characterGroup: THREE.Group | null = null;
let headGroup: THREE.Group | null = null;
let leftEyeGroup: THREE.Group | null = null;
let rightEyeGroup: THREE.Group | null = null;
let mouthMesh: THREE.Object3D | null = null;
let leftArmGroup: THREE.Group | null = null;
let rightArmGroup: THREE.Group | null = null;
let rafId = 0;

// Smooth rotation state
let targetYaw = 0.25;
let currentYaw = 0.25;
let targetPitch = 0.06;
let currentPitch = 0.06;
let isDragging = false;
let lastPointerX = 0;
let lastPointerY = 0;

function makeVinylMat(color: string | number, roughness = 0.42, metalness = 0.05) {
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color(color),
    roughness,
    metalness,
  });
}

function disposeObject(obj: THREE.Object3D) {
  obj.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      const mesh = child as THREE.Mesh;
      mesh.geometry?.dispose();
      if (Array.isArray(mesh.material)) {
        mesh.material.forEach((m) => m.dispose());
      } else {
        mesh.material?.dispose();
      }
    }
  });
}

function buildCharacter(rawCfg?: Partial<AvatarConfig> | null) {
  if (!scene || !rootGroup) return;
  if (characterGroup) {
    disposeObject(characterGroup);
    rootGroup.remove(characterGroup);
  }

  const c: AvatarConfig = { ...DEFAULT_AVATAR, ...(rawCfg || {}) };
  const char = new THREE.Group();
  characterGroup = char;
  rootGroup.add(char);

  const skinMat = makeVinylMat(c.skinTone, 0.48, 0.02);
  const hairMat = makeVinylMat(c.hairColor, 0.38, 0.08);
  const topMat = makeVinylMat(c.topColor, 0.55, 0.03);
  const whiteMat = makeVinylMat('#FFFFFF', 0.35, 0.02);
  const darkMat = makeVinylMat('#1E293B', 0.2, 0.15);
  const blushMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#FB7185'),
    roughness: 0.7,
    transparent: true,
    opacity: 0.42,
  });

  // Body proportions
  const bodyScaleX = c.bodyType === 'athletic' ? 1.1 : c.bodyType === 'slim' ? 0.88 : 1.0;

  // === 1. Legs & Shoes ===
  const legColor = c.bottom === 'cargo' ? '#475569' : c.bottom === 'jeans' ? '#1E40AF' : '#334155';
  const legMat = makeVinylMat(legColor, 0.6, 0.02);
  const shoeColor = c.shoes === 'boots' ? '#292524' : c.shoes === 'loafers' ? '#78350F' : '#F8FAFC';
  const shoeMat = makeVinylMat(shoeColor, 0.35, 0.08);

  const legGeo = new THREE.CapsuleGeometry(0.13, 0.38, 10, 16);
  for (const side of [-1, 1]) {
    const leg = new THREE.Mesh(legGeo, c.bottom === 'skirt' || c.bottom === 'shorts' ? skinMat : legMat);
    leg.position.set(side * 0.19, -0.78, 0);
    leg.castShadow = true;
    char.add(leg);

    if (c.bottom === 'shorts') {
      const shortMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.165, 0.22, 16), legMat);
      shortMesh.position.set(side * 0.19, -0.62, 0);
      char.add(shortMesh);
    }

    // Shoe
    const shoe = new THREE.Mesh(new THREE.SphereGeometry(0.155, 18, 14), shoeMat);
    shoe.scale.set(0.95, 0.65, 1.38);
    shoe.position.set(side * 0.19, -1.06, 0.05);
    shoe.castShadow = true;
    char.add(shoe);

    // Shoe sole accent
    const sole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.145, 0.04, 16), whiteMat);
    sole.scale.set(0.96, 1, 1.35);
    sole.position.set(side * 0.19, -1.13, 0.05);
    char.add(sole);
  }

  // Skirt
  if (c.bottom === 'skirt') {
    const skirt = new THREE.Mesh(new THREE.ConeGeometry(0.46, 0.44, 24, 1, false), makeVinylMat('#1E293B', 0.55));
    skirt.position.set(0, -0.58, 0);
    skirt.castShadow = true;
    char.add(skirt);
  }

  // === 2. Torso & Outfit ===
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 0.42, 14, 24), topMat);
  torso.scale.set(bodyScaleX, 1, 0.86);
  torso.position.set(0, -0.18, 0);
  torso.castShadow = true;
  char.add(torso);

  // Top details
  if (c.top === 'sailor') {
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.07, 10, 24), whiteMat);
    collar.rotation.x = Math.PI / 2;
    collar.position.set(0, 0.13, 0.02);
    char.add(collar);
    const bow = new THREE.Mesh(new THREE.SphereGeometry(0.08, 12, 12), makeVinylMat('#E11D48', 0.4));
    bow.scale.set(1.4, 0.85, 0.7);
    bow.position.set(0, 0.05, 0.28);
    char.add(bow);
  } else if (c.top === 'hoodie') {
    const hood = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.09, 12, 24), topMat);
    hood.rotation.x = Math.PI / 2 + 0.18;
    hood.position.set(0, 0.15, -0.05);
    char.add(hood);
    for (const side of [-1, 1]) {
      const string = new THREE.Mesh(new THREE.CapsuleGeometry(0.014, 0.16, 6, 8), whiteMat);
      string.position.set(side * 0.08, 0.01, 0.27);
      char.add(string);
    }
  } else if (c.top === 'shirt') {
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.045, 10, 20), whiteMat);
    collar.rotation.x = Math.PI / 2;
    collar.position.set(0, 0.14, 0.01);
    char.add(collar);
  }

  // Coat
  const coatColor = c.coat === 'trench' ? '#D6B88D' : c.coat === 'denim_jacket' ? '#1E40AF' : '#64748B';
  const coatMat = makeVinylMat(coatColor, 0.55);
  if (c.coat !== 'none') {
    for (const side of [-1, 1]) {
      const lapel = new THREE.Mesh(new THREE.CapsuleGeometry(0.13, 0.52, 10, 16), coatMat);
      lapel.position.set(side * 0.24 * bodyScaleX, -0.22, 0.06);
      lapel.scale.set(0.85, 1, 1.15);
      char.add(lapel);
    }
  }

  // Arms
  const armMat = c.coat !== 'none' ? coatMat : topMat;
  const buildArm = (side: -1 | 1) => {
    const armG = new THREE.Group();
    armG.position.set(side * 0.42 * bodyScaleX, 0.04, 0);
    const sleeve = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.34, 10, 16), armMat);
    sleeve.position.set(0, -0.18, 0);
    sleeve.rotation.z = side * 0.18;
    sleeve.castShadow = true;
    armG.add(sleeve);

    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.105, 16, 16), skinMat);
    hand.position.set(side * 0.05, -0.4, 0.02);
    armG.add(hand);
    return armG;
  };
  leftArmGroup = buildArm(-1);
  rightArmGroup = buildArm(1);
  char.add(leftArmGroup, rightArmGroup);

  // Bag
  if (c.bag === 'backpack') {
    const pack = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.52, 0.22), makeVinylMat('#334155', 0.5));
    pack.position.set(0, -0.16, -0.34);
    char.add(pack);
  } else if (c.bag === 'crossbody' || c.bag === 'camera_bag') {
    const strap = new THREE.Mesh(
      new THREE.TorusGeometry(0.38, 0.028, 8, 28),
      makeVinylMat(c.bag === 'camera_bag' ? '#78350F' : '#334155', 0.5)
    );
    strap.rotation.set(0.35, 0.2, 0.72);
    strap.position.set(0, -0.16, 0.02);
    char.add(strap);
  }

  // Neck
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.22, 16), skinMat);
  neck.position.set(0, 0.2, 0);
  char.add(neck);

  // === 3. Head Group ===
  const head = new THREE.Group();
  head.position.set(0, 0.76, 0);
  headGroup = head;
  char.add(head);

  const headGeo = new THREE.SphereGeometry(0.56, 36, 32);
  const headMesh = new THREE.Mesh(headGeo, skinMat);
  if (c.faceShape === 'round') headMesh.scale.set(1.06, 0.96, 1.0);
  else if (c.faceShape === 'sharp') headMesh.scale.set(0.94, 1.03, 0.96);
  else headMesh.scale.set(1.0, 0.98, 0.98);
  headMesh.castShadow = true;
  head.add(headMesh);

  // Ears & Earrings
  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.1, 16, 16), skinMat);
    ear.position.set(side * 0.55, -0.04, 0);
    ear.scale.set(0.7, 1.05, 0.7);
    head.add(ear);

    if (c.earrings === 'stud') {
      const stud = new THREE.Mesh(new THREE.SphereGeometry(0.032, 12, 12), makeVinylMat('#F8FAFC', 0.15, 0.8));
      stud.position.set(side * 0.56, -0.12, 0.02);
      head.add(stud);
    } else if (c.earrings === 'hoop') {
      const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.012, 8, 18), makeVinylMat('#FBBF24', 0.2, 0.85));
      hoop.rotation.y = Math.PI / 2;
      hoop.position.set(side * 0.56, -0.15, 0.02);
      head.add(hoop);
    }
  }

  // Blush
  for (const side of [-1, 1]) {
    const blush = new THREE.Mesh(new THREE.SphereGeometry(0.095, 16, 12), blushMat);
    blush.scale.set(1.2, 0.65, 0.25);
    blush.position.set(side * 0.29, -0.13, 0.48);
    head.add(blush);
  }

  // === Eyes (Glossy 3D Anime Eyes with Catchlights) ===
  const eyeColor = c.eyes === 'cat' ? '#312E81' : c.eyes === 'gentle' ? '#334155' : '#111827';
  const eyeMat = new THREE.MeshStandardMaterial({ color: eyeColor, roughness: 0.08, metalness: 0.15 });
  const buildEye = (side: -1 | 1) => {
    const eg = new THREE.Group();
    eg.position.set(side * 0.2, -0.02, 0.51);
    const iris = new THREE.Mesh(new THREE.SphereGeometry(0.095, 20, 18), eyeMat);
    iris.scale.set(0.95, c.eyes === 'calm' ? 0.78 : 1.12, 0.35);
    eg.add(iris);

    // Primary catchlight
    const hl1 = new THREE.Mesh(new THREE.SphereGeometry(0.032, 12, 12), whiteMat);
    hl1.position.set(-0.028, 0.036, 0.03);
    eg.add(hl1);

    // Secondary sparkle
    const hl2 = new THREE.Mesh(new THREE.SphereGeometry(0.016, 10, 10), whiteMat);
    hl2.position.set(0.03, -0.028, 0.032);
    eg.add(hl2);

    return eg;
  };
  leftEyeGroup = buildEye(-1);
  rightEyeGroup = buildEye(1);
  head.add(leftEyeGroup, rightEyeGroup);

  // Eyebrows
  for (const side of [-1, 1]) {
    const brow = new THREE.Mesh(new THREE.CapsuleGeometry(0.018, 0.12, 6, 10), hairMat);
    brow.rotation.z = Math.PI / 2 + (c.eyebrows === 'arch' ? side * 0.16 : 0);
    brow.position.set(side * 0.2, 0.15, 0.52);
    head.add(brow);
  }

  // Cute Nose
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.026, 12, 12), skinMat);
  nose.position.set(0, -0.09, 0.55);
  head.add(nose);

  // Mouth (animated when speaking!)
  const mouthMat = makeVinylMat('#E11D48', 0.35);
  const mouthG = new THREE.Group();
  mouthG.position.set(0, -0.2, 0.52);
  if (c.mouth === 'grin') {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.075, 16, 12), whiteMat);
    m.scale.set(1.25, 0.72, 0.35);
    mouthG.add(m);
  } else {
    const m = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.018, 10, 18, Math.PI), mouthMat);
    m.rotation.z = Math.PI;
    m.position.y = 0.03;
    mouthG.add(m);
  }
  mouthMesh = mouthG;
  head.add(mouthG);

  // === 4. Volumetric 3D Hair ===
  const crown = new THREE.Mesh(new THREE.SphereGeometry(0.61, 32, 28), hairMat);
  crown.position.set(0, 0.08, -0.05);
  crown.castShadow = true;
  head.add(crown);

  // Side locks framing face
  for (const side of [-1, 1]) {
    const sideLock = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.36, 10, 16), hairMat);
    sideLock.position.set(side * 0.46, -0.14, 0.2);
    sideLock.rotation.z = side * 0.1;
    head.add(sideLock);
  }

  // Front bangs
  const bangCount = c.frontHair === 'curtain' ? 2 : 5;
  for (let i = 0; i < bangCount; i++) {
    const t = bangCount === 2 ? (i === 0 ? -0.65 : 0.65) : (i - 2) * 0.34;
    const bang = new THREE.Mesh(new THREE.CapsuleGeometry(0.095, 0.24, 8, 14), hairMat);
    bang.position.set(t * 0.42, 0.26, 0.46 - Math.abs(t) * 0.12);
    bang.rotation.x = -0.35;
    bang.rotation.z = -t * 0.28;
    head.add(bang);
  }

  // Back hair (with cap compatibility)
  const effectiveBackHair =
    c.hat === 'cap' && (c.backHair === 'ponytail' || c.backHair === 'twin_tails') ? 'bob' : c.backHair;

  if (effectiveBackHair === 'long_straight') {
    const backHair = new THREE.Mesh(new THREE.CapsuleGeometry(0.42, 0.72, 14, 20), hairMat);
    backHair.position.set(0, -0.36, -0.26);
    backHair.scale.set(1.25, 1, 0.62);
    head.add(backHair);
  } else if (effectiveBackHair === 'bob') {
    const bob = new THREE.Mesh(new THREE.SphereGeometry(0.56, 24, 20), hairMat);
    bob.position.set(0, -0.12, -0.18);
    bob.scale.set(1.12, 0.96, 0.85);
    head.add(bob);
  } else if (effectiveBackHair === 'ponytail') {
    const pony = new THREE.Mesh(new THREE.CapsuleGeometry(0.18, 0.56, 12, 18), hairMat);
    pony.position.set(0, -0.06, -0.68);
    pony.rotation.x = 0.35;
    head.add(pony);
    const tie = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.035, 8, 16), makeVinylMat('#F43F5E', 0.35));
    tie.position.set(0, 0.18, -0.58);
    head.add(tie);
  } else if (effectiveBackHair === 'twin_tails') {
    for (const side of [-1, 1]) {
      const tail = new THREE.Mesh(new THREE.CapsuleGeometry(0.15, 0.58, 12, 18), hairMat);
      tail.position.set(side * 0.64, -0.14, -0.2);
      tail.rotation.z = side * 0.25;
      head.add(tail);
      const ribbon = new THREE.Mesh(new THREE.SphereGeometry(0.08, 12, 12), makeVinylMat('#EC4899', 0.35));
      ribbon.position.set(side * 0.56, 0.16, -0.16);
      head.add(ribbon);
    }
  }

  // === 5. Glasses ===
  if (c.glasses !== 'none') {
    const frameMat = makeVinylMat('#1E293B', 0.2, 0.65);
    const lensMat = new THREE.MeshStandardMaterial({
      color: c.glasses === 'sunglasses' ? '#0F172A' : '#E0F2FE',
      roughness: 0.1,
      metalness: 0.2,
      transparent: true,
      opacity: c.glasses === 'sunglasses' ? 0.78 : 0.22,
    });
    for (const side of [-1, 1]) {
      const gGroup = new THREE.Group();
      gGroup.position.set(side * 0.21, -0.02, 0.57);
      if (c.glasses === 'round') {
        gGroup.add(new THREE.Mesh(new THREE.TorusGeometry(0.135, 0.014, 10, 28), frameMat));
        const lens = new THREE.Mesh(new THREE.CircleGeometry(0.13, 24), lensMat);
        gGroup.add(lens);
      } else {
        // Hollow rectangular frame (4 thin bars) + translucent lens
        const topBar = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.022, 0.024), frameMat);
        topBar.position.y = 0.09;
        const botBar = topBar.clone();
        botBar.position.y = -0.09;
        const leftBar = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.19, 0.024), frameMat);
        leftBar.position.x = -0.125;
        const rightBar = leftBar.clone();
        rightBar.position.x = 0.125;
        const lens = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.17), lensMat);
        gGroup.add(topBar, botBar, leftBar, rightBar, lens);
      }
      head.add(gGroup);
    }
    const bridge = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.11, 8), frameMat);
    bridge.rotation.z = Math.PI / 2;
    bridge.position.set(0, 0.0, 0.57);
    head.add(bridge);
  }

  // === 6. Hat ===
  if (c.hat === 'beret') {
    const beret = new THREE.Mesh(new THREE.SphereGeometry(0.58, 24, 18), makeVinylMat('#BE185D', 0.6));
    beret.scale.set(1.12, 0.42, 1.08);
    beret.position.set(0.06, 0.54, -0.04);
    beret.rotation.z = -0.16;
    head.add(beret);
  } else if (c.hat === 'cap') {
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(0.62, 24, 18, 0, Math.PI * 2, 0, Math.PI * 0.52),
      makeVinylMat('#1D4ED8', 0.5)
    );
    dome.position.set(0, 0.14, -0.02);
    head.add(dome);
    const visor = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.48, 0.04, 24), makeVinylMat('#1E40AF', 0.45));
    visor.scale.set(1.0, 1, 0.85);
    visor.position.set(0, 0.24, 0.36);
    visor.rotation.x = 0.15;
    head.add(visor);
  } else if (c.hat === 'beanie') {
    const beanie = new THREE.Mesh(
      new THREE.SphereGeometry(0.62, 24, 18, 0, Math.PI * 2, 0, Math.PI * 0.56),
      makeVinylMat('#D97706', 0.72)
    );
    beanie.position.set(0, 0.14, -0.03);
    head.add(beanie);
    const pom = new THREE.Mesh(new THREE.SphereGeometry(0.14, 16, 14), makeVinylMat('#F59E0B', 0.8));
    pom.position.set(0, 0.78, -0.04);
    head.add(pom);
  }

  // === 7. Accessories ===
  if (c.accessory === 'headphones') {
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.64, 0.045, 10, 28, Math.PI), darkMat);
    band.position.set(0, 0.08, 0);
    head.add(band);
    for (const side of [-1, 1]) {
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.1, 18), darkMat);
      cup.rotation.z = Math.PI / 2;
      cup.position.set(side * 0.64, -0.02, 0);
      head.add(cup);
    }
  } else if (c.accessory === 'camera') {
    const camBody = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.19, 0.11), darkMat);
    camBody.position.set(0, -0.1, 0.33);
    char.add(camBody);
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.08, 18), makeVinylMat('#94A3B8', 0.2, 0.8));
    lens.rotation.x = Math.PI / 2;
    lens.position.set(0, -0.1, 0.4);
    char.add(lens);
  } else if (c.accessory === 'scarf') {
    const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.085, 12, 24), makeVinylMat('#E11D48', 0.75));
    scarf.rotation.x = Math.PI / 2;
    scarf.position.set(0, 0.16, 0.02);
    char.add(scarf);
    const tail = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.28, 8, 12), makeVinylMat('#BE123C', 0.75));
    tail.position.set(0.14, -0.02, 0.24);
    tail.rotation.z = -0.15;
    char.add(tail);
  }
}

function initThree() {
  const el = containerRef.value;
  if (!el) return;

  try {
    const w = props.size;
    const h = Math.round(props.size * 1.15);

    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(34, w / h, 0.1, 100);
    camera.position.set(0, 0.24, 5.25);
    camera.lookAt(0, 0.04, 0);

    renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true,
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;

    el.innerHTML = '';
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.borderRadius = '20px';
    el.appendChild(renderer.domElement);

    // Soft Studio 3-Point Lighting
    const hemi = new THREE.HemisphereLight('#FFFFFF', '#CBD5E1', 1.15);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight('#FFFBEB', 1.25);
    keyLight.position.set(3.2, 4.5, 4.2);
    keyLight.castShadow = true;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight('#93C5FD', 0.75);
    rimLight.position.set(-3.5, 2.2, -3.0);
    scene.add(rimLight);

    // Root + Glass Turntable Pedestal
    rootGroup = new THREE.Group();
    scene.add(rootGroup);

    const pedestal = new THREE.Mesh(
      new THREE.CylinderGeometry(0.76, 0.84, 0.12, 36),
      new THREE.MeshPhysicalMaterial({
        color: '#FFFFFF',
        roughness: 0.18,
        metalness: 0.05,
        transmission: 0.45,
        transparent: true,
        opacity: 0.85,
      })
    );
    pedestal.position.set(0, -1.24, 0);
    pedestal.receiveShadow = true;
    rootGroup.add(pedestal);

    buildCharacter(props.config);

    let t = 0;
    let blinkTimer = 0;

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      t += 0.032;
      blinkTimer += 0.032;

      if (props.autoRotate && !isDragging) {
        targetYaw += 0.008;
      }
      currentYaw += (targetYaw - currentYaw) * 0.1;
      currentPitch += (targetPitch - currentPitch) * 0.1;

      if (rootGroup) {
        rootGroup.rotation.y = currentYaw;
        rootGroup.rotation.x = currentPitch;
      }

      if (characterGroup) {
        // Gentle breathing float
        characterGroup.position.y = Math.sin(t) * 0.035;
      }

      // Natural blinking every ~3.8s
      const blinkCycle = blinkTimer % 3.8;
      const eyeScaleY = blinkCycle > 3.65 ? Math.max(0.12, Math.abs(Math.cos((blinkCycle - 3.65) * 20))) : 1;
      if (leftEyeGroup && rightEyeGroup) {
        leftEyeGroup.scale.y = eyeScaleY;
        rightEyeGroup.scale.y = eyeScaleY;
      }

      // Speaking lip-sync & lively gesture!
      if (props.speaking) {
        if (mouthMesh) {
          mouthMesh.scale.y = 1 + Math.abs(Math.sin(t * 7.5)) * 1.15;
          mouthMesh.scale.x = 1 + Math.sin(t * 5) * 0.15;
        }
        if (headGroup) {
          headGroup.rotation.z = Math.sin(t * 3.2) * 0.08;
        }
        if (rightArmGroup) {
          rightArmGroup.rotation.z = 0.25 + Math.sin(t * 4.5) * 0.22;
        }
      } else {
        if (mouthMesh) {
          mouthMesh.scale.set(1, 1, 1);
        }
        if (headGroup) {
          headGroup.rotation.z = Math.sin(t * 0.7) * 0.03;
        }
        if (rightArmGroup && leftArmGroup) {
          rightArmGroup.rotation.z = Math.sin(t) * 0.04;
          leftArmGroup.rotation.z = -Math.sin(t) * 0.04;
        }
      }

      if (renderer && scene && camera) {
        renderer.render(scene, camera);
      }
    };

    animate();
  } catch {
    webglError.value = true;
  }
}

onMounted(initThree);

watch(
  () => props.config,
  (val) => buildCharacter(val),
  { deep: true }
);

watch(
  () => props.size,
  (newSize) => {
    if (renderer && camera) {
      const h = Math.round(newSize * 1.15);
      camera.aspect = newSize / h;
      camera.updateProjectionMatrix();
      renderer.setSize(newSize, h);
    }
  }
);

onUnmounted(() => {
  cancelAnimationFrame(rafId);
  if (rootGroup) disposeObject(rootGroup);
  renderer?.dispose();
  renderer = null;
  scene = null;
  camera = null;
});

defineExpose({
  exportPng: () => {
    if (!renderer) return;
    const a = document.createElement('a');
    a.download = 'citymate-3d-ip.png';
    a.href = renderer.domElement.toDataURL('image/png');
    a.click();
  },
});
</script>

<template>
  <div
    style="position: relative; display: inline-block; user-select: none; border-radius: 20px; overflow: hidden"
    :style="{
      width: `${size}px`,
      height: `${Math.round(size * 1.15)}px`,
      background: `radial-gradient(circle at 35% 28%, #ffffff 0%, ${config?.bgColor || '#DBEAFE'} 68%, #cbd5e1 100%)`,
      boxShadow: '0 16px 36px rgba(15, 23, 42, 0.14), inset 0 1px 0 rgba(255,255,255,0.85)',
      cursor: interactive ? 'grab' : 'default',
    }"
    @pointerdown="
      (e) => {
        if (!interactive) return;
        isDragging = true;
        lastPointerX = e.clientX;
        lastPointerY = e.clientY;
      }
    "
    @pointermove="
      (e) => {
        if (!interactive || !isDragging) return;
        targetYaw += (e.clientX - lastPointerX) * 0.016;
        targetPitch = Math.max(-0.42, Math.min(0.42, targetPitch + (e.clientY - lastPointerY) * 0.01));
        lastPointerX = e.clientX;
        lastPointerY = e.clientY;
      }
    "
    @pointerup="isDragging = false"
    @pointerleave="isDragging = false"
  >
    <div ref="containerRef" style="width: 100%; height: 100%" />

    <span
      v-if="speaking"
      style="
        position: absolute;
        top: 10px;
        right: 10px;
        background: linear-gradient(135deg, #ec4899, #2563eb);
        color: #fff;
        font-size: 11px;
        font-weight: 700;
        padding: 3px 9px;
        border-radius: 999px;
        box-shadow: 0 4px 12px rgba(37, 99, 235, 0.3);
      "
    >
      语音播报中...
    </span>

    <span
      v-if="interactive"
      style="
        position: absolute;
        bottom: 8px;
        left: 50%;
        transform: translateX(-50%);
        background: rgba(15, 23, 42, 0.68);
        backdrop-filter: blur(8px);
        color: #fff;
        font-size: 11px;
        padding: 3px 10px;
        border-radius: 999px;
        pointer-events: none;
        white-space: nowrap;
      "
    >
      Three.js 真 3D 潮玩 · 拖拽 360° 旋转
    </span>
  </div>
</template>
