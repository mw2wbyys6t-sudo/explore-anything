<script setup lang="ts">
import { onMounted, onUnmounted, ref, watch } from 'vue';
import type { AvatarConfig } from '../../types';

const props = withDefaults(
  defineProps<{
    config?: Partial<AvatarConfig> | null;
    size?: number;
    autoRotate?: boolean;
    interactive?: boolean;
  }>(),
  {
    size: 240,
    autoRotate: true,
    interactive: true,
  }
);

const canvasRef = ref<HTMLCanvasElement | null>(null);
const yaw = ref(0.25);
const pitch = ref(0.06);
const dragging = ref({ active: false, lastX: 0, lastY: 0 });
let rafId = 0;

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

function shadeHex(hex: string, percent: number): string {
  const clean = hex.replace('#', '');
  const num = parseInt(clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean, 16);
  const r = Math.min(255, Math.max(0, ((num >> 16) & 0xff) + Math.round(2.55 * percent)));
  const g = Math.min(255, Math.max(0, ((num >> 8) & 0xff) + Math.round(2.55 * percent)));
  const b = Math.min(255, Math.max(0, (num & 0xff) + Math.round(2.55 * percent)));
  return `rgb(${r}, ${g}, ${b})`;
}

function startRender() {
  cancelAnimationFrame(rafId);
  let currentYaw = yaw.value;
  let t = 0;

  const render = () => {
    const canvas = canvasRef.value;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const w = props.size;
    const h = Math.round(props.size * 1.15);
    if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
      canvas.width = w * dpr;
      canvas.height = h * dpr;
    }

    ctx.save();
    ctx.scale(dpr, dpr);
    const cx = w / 2;
    const cy = h * 0.48;
    const s = w / 240;
    const c: AvatarConfig = { ...DEFAULT_AVATAR, ...(props.config || {}) };

    if (props.autoRotate && !dragging.value.active) {
      currentYaw += 0.012;
    } else {
      currentYaw = yaw.value;
    }
    t += 0.04;
    const floatY = Math.sin(t) * 3 * s;

    // 3D Stage Background
    const bgGrad = ctx.createRadialGradient(cx, cy - 20 * s, 10, cx, cy, w * 0.78);
    bgGrad.addColorStop(0, '#ffffff');
    bgGrad.addColorStop(0.55, c.bgColor);
    bgGrad.addColorStop(1, shadeHex(c.bgColor, -15));
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    // 3D Turntable Pedestal Shadow
    const pedY = cy + 98 * s;
    ctx.beginPath();
    ctx.ellipse(cx, pedY, 56 * s, 14 * s, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.14)';
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(cx, pedY - 4 * s, 46 * s, 10 * s, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
    ctx.fill();

    const sinY = Math.sin(currentYaw);
    const cosY = Math.cos(currentYaw);
    const faceTurn = sinY * 18 * s;
    const isBackView = cosY < -0.15;

    const draw3DSphere = (x: number, y: number, rx: number, ry: number, baseColor: string, hl = -0.3) => {
      const g = ctx.createRadialGradient(x + rx * hl, y - ry * 0.35, rx * 0.12, x, y, Math.max(rx, ry) * 1.15);
      g.addColorStop(0, shadeHex(baseColor, 20));
      g.addColorStop(0.65, baseColor);
      g.addColorStop(1, shadeHex(baseColor, -24));
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
      ctx.fillStyle = g;
      ctx.fill();
    };

    const draw3DCapsule = (x: number, y: number, wRect: number, hRect: number, r: number, color: string) => {
      const g = ctx.createLinearGradient(x - wRect / 2, y, x + wRect / 2, y);
      g.addColorStop(0, shadeHex(color, -18));
      g.addColorStop(0.38, shadeHex(color, 15));
      g.addColorStop(1, shadeHex(color, -22));
      ctx.beginPath();
      ctx.roundRect(x - wRect / 2, y, wRect, hRect, r);
      ctx.fillStyle = g;
      ctx.fill();
    };

    const bodyY = cy + floatY;
    const shoulderW = (c.bodyType === 'athletic' ? 54 : c.bodyType === 'slim' ? 42 : 48) * s;
    const legOffset = 11 * s * Math.max(0.4, Math.abs(cosY));
    const legColor = c.bottom === 'cargo' ? '#475569' : '#1E40AF';
    draw3DCapsule(cx - legOffset, bodyY + 48 * s, 13 * s, 38 * s, 6 * s, legColor);
    draw3DCapsule(cx + legOffset, bodyY + 48 * s, 13 * s, 38 * s, 6 * s, legColor);

    const shoeColor = c.shoes === 'boots' ? '#292524' : c.shoes === 'loafers' ? '#78350F' : '#F8FAFC';
    draw3DSphere(cx - legOffset, bodyY + 86 * s, 10 * s, 6 * s, shoeColor);
    draw3DSphere(cx + legOffset, bodyY + 86 * s, 10 * s, 6 * s, shoeColor);

    if (c.bottom === 'skirt') {
      ctx.beginPath();
      ctx.moveTo(cx - 22 * s, bodyY + 44 * s);
      ctx.lineTo(cx + 22 * s, bodyY + 44 * s);
      ctx.lineTo(cx + 28 * s, bodyY + 64 * s);
      ctx.lineTo(cx - 28 * s, bodyY + 64 * s);
      ctx.closePath();
      ctx.fillStyle = '#1E293B';
      ctx.fill();
    }

    // 3D Torso
    draw3DCapsule(cx, bodyY + 10 * s, shoulderW, 44 * s, 14 * s, c.topColor);

    // Top details
    if (!isBackView) {
      if (c.top === 'sailor') {
        ctx.beginPath();
        ctx.moveTo(cx + faceTurn * 0.4 - 14 * s, bodyY + 12 * s);
        ctx.lineTo(cx + faceTurn * 0.4, bodyY + 26 * s);
        ctx.lineTo(cx + faceTurn * 0.4 + 14 * s, bodyY + 12 * s);
        ctx.closePath();
        ctx.fillStyle = '#FFFFFF';
        ctx.fill();
      } else if (c.top === 'hoodie') {
        ctx.strokeStyle = 'rgba(255,255,255,0.75)';
        ctx.lineWidth = 2 * s;
        ctx.beginPath();
        ctx.moveTo(cx + faceTurn * 0.4 - 6 * s, bodyY + 14 * s);
        ctx.lineTo(cx + faceTurn * 0.4 - 6 * s, bodyY + 25 * s);
        ctx.moveTo(cx + faceTurn * 0.4 + 6 * s, bodyY + 14 * s);
        ctx.lineTo(cx + faceTurn * 0.4 + 6 * s, bodyY + 25 * s);
        ctx.stroke();
      } else if (c.top === 'shirt') {
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 2 * s;
        ctx.beginPath();
        ctx.moveTo(cx + faceTurn * 0.4 - 9 * s, bodyY + 11 * s);
        ctx.lineTo(cx + faceTurn * 0.4, bodyY + 20 * s);
        ctx.lineTo(cx + faceTurn * 0.4 + 9 * s, bodyY + 11 * s);
        ctx.stroke();
      }
    }

    // Coat
    const coatColor = c.coat === 'trench' ? '#D6B88D' : c.coat === 'denim_jacket' ? '#1E40AF' : '#64748B';
    if (c.coat !== 'none') {
      draw3DCapsule(cx - shoulderW * 0.36, bodyY + 12 * s, 12 * s, 44 * s, 5 * s, coatColor);
      draw3DCapsule(cx + shoulderW * 0.36, bodyY + 12 * s, 12 * s, 44 * s, 5 * s, coatColor);
    }

    // Arms
    const armX = (shoulderW / 2 + 5 * s) * (0.65 + 0.35 * Math.abs(cosY));
    const armColor = c.coat !== 'none' ? coatColor : c.topColor;
    draw3DCapsule(cx - armX, bodyY + 14 * s, 11 * s, 32 * s, 5 * s, armColor);
    draw3DCapsule(cx + armX, bodyY + 14 * s, 11 * s, 32 * s, 5 * s, armColor);
    draw3DSphere(cx - armX, bodyY + 47 * s, 5.5 * s, 5.5 * s, c.skinTone);
    draw3DSphere(cx + armX, bodyY + 47 * s, 5.5 * s, 5.5 * s, c.skinTone);
    draw3DCapsule(cx, bodyY - 2 * s, 13 * s, 16 * s, 6 * s, c.skinTone);

    // Bag strap
    if (c.bag === 'crossbody' || c.bag === 'camera_bag') {
      ctx.strokeStyle = c.bag === 'camera_bag' ? '#78350F' : '#334155';
      ctx.lineWidth = 3.5 * s;
      ctx.beginPath();
      ctx.moveTo(cx - 14 * s, bodyY + 11 * s);
      ctx.lineTo(cx + 16 * s, bodyY + 46 * s);
      ctx.stroke();
    }

    const headY = bodyY - 32 * s + pitch.value * 14 * s;
    const headRx = (c.faceShape === 'round' ? 35 : c.faceShape === 'sharp' ? 30 : 32) * s;
    const headRy = 33 * s;
    const effectiveBackHair =
      c.hat === 'cap' && (c.backHair === 'ponytail' || c.backHair === 'twin_tails') ? 'bob' : c.backHair;

    // Back Hair
    if (effectiveBackHair === 'long_straight' || effectiveBackHair === 'bob') {
      draw3DSphere(
        cx - faceTurn * 0.25,
        headY + (effectiveBackHair === 'long_straight' ? 22 : 10) * s,
        headRx + 5 * s,
        effectiveBackHair === 'long_straight' ? 46 * s : 32 * s,
        c.hairColor
      );
    } else if (effectiveBackHair === 'twin_tails') {
      draw3DSphere(cx - headRx - 6 * s, headY + 14 * s, 11 * s, 26 * s, c.hairColor);
      draw3DSphere(cx + headRx + 6 * s, headY + 14 * s, 11 * s, 26 * s, c.hairColor);
    } else if (effectiveBackHair === 'ponytail') {
      draw3DSphere(cx - faceTurn * 1.1, headY + 8 * s, 14 * s, 26 * s, c.hairColor);
    }

    // 3D Head
    draw3DSphere(cx, headY, headRx, headRy, c.skinTone, -0.35 + sinY * 0.2);
    draw3DSphere(cx - headRx * 0.96, headY + 4 * s, 5.5 * s, 6.5 * s, c.skinTone);
    draw3DSphere(cx + headRx * 0.96, headY + 4 * s, 5.5 * s, 6.5 * s, c.skinTone);

    // Earrings
    if (c.earrings !== 'none') {
      ctx.fillStyle = c.earrings === 'hoop' ? '#FBBF24' : '#E2E8F0';
      ctx.beginPath();
      ctx.arc(cx - headRx * 0.98, headY + 10 * s, 2.5 * s, 0, Math.PI * 2);
      ctx.arc(cx + headRx * 0.98, headY + 10 * s, 2.5 * s, 0, Math.PI * 2);
      ctx.fill();
    }

    // Hair Crown
    draw3DSphere(cx, headY - 12 * s, headRx + 2 * s, 25 * s, c.hairColor, -0.3);

    // Front Face Features
    if (!isBackView) {
      const fx = cx + faceTurn;
      const eyeSpread = 12 * s * Math.max(0.35, cosY);

      // Blush
      ctx.fillStyle = 'rgba(251, 113, 133, 0.32)';
      ctx.beginPath();
      ctx.ellipse(fx - eyeSpread - 3 * s, headY + 10 * s, 5 * s, 2.5 * s, 0, 0, Math.PI * 2);
      ctx.ellipse(fx + eyeSpread + 3 * s, headY + 10 * s, 5 * s, 2.5 * s, 0, 0, Math.PI * 2);
      ctx.fill();

      // Eyes
      for (const ex of [fx - eyeSpread, fx + eyeSpread]) {
        const ew = 4.8 * s * Math.max(0.45, cosY);
        const eh = c.eyes === 'calm' ? 4.2 * s : 6 * s;
        ctx.beginPath();
        ctx.ellipse(ex, headY + 2 * s, ew, eh, 0, 0, Math.PI * 2);
        ctx.fillStyle = c.eyes === 'cat' ? '#312E81' : '#1E293B';
        ctx.fill();
        ctx.beginPath();
        ctx.arc(ex - 1.3 * s, headY, 1.8 * s, 0, Math.PI * 2);
        ctx.fillStyle = '#FFFFFF';
        ctx.fill();
      }

      // Eyebrows
      ctx.strokeStyle = c.hairColor;
      ctx.lineWidth = 1.8 * s;
      ctx.beginPath();
      ctx.moveTo(fx - eyeSpread - 5 * s, headY - 8 * s);
      ctx.lineTo(fx - eyeSpread + 5 * s, headY - (c.eyebrows === 'arch' ? 10 : 8) * s);
      ctx.moveTo(fx + eyeSpread - 5 * s, headY - (c.eyebrows === 'arch' ? 10 : 8) * s);
      ctx.lineTo(fx + eyeSpread + 5 * s, headY - 8 * s);
      ctx.stroke();

      // Mouth
      ctx.strokeStyle = '#9F1239';
      ctx.lineWidth = 2 * s;
      ctx.lineCap = 'round';
      ctx.beginPath();
      if (c.mouth === 'cat_mouth') {
        ctx.moveTo(fx - 5 * s, headY + 15 * s);
        ctx.quadraticCurveTo(fx - 2.5 * s, headY + 18 * s, fx, headY + 15 * s);
        ctx.quadraticCurveTo(fx + 2.5 * s, headY + 18 * s, fx + 5 * s, headY + 15 * s);
      } else if (c.mouth === 'cool') {
        ctx.moveTo(fx - 4 * s, headY + 16 * s);
        ctx.lineTo(fx + 4 * s, headY + 15 * s);
      } else {
        ctx.moveTo(fx - 5 * s, headY + 15 * s);
        ctx.quadraticCurveTo(fx, headY + 19 * s, fx + 5 * s, headY + 15 * s);
      }
      ctx.stroke();

      // Front Hair Bangs
      if (c.frontHair === 'curtain') {
        draw3DSphere(fx - 16 * s, headY - 8 * s, 10 * s, 16 * s, c.hairColor);
        draw3DSphere(fx + 16 * s, headY - 8 * s, 10 * s, 16 * s, c.hairColor);
      } else if (c.frontHair === 'side_part') {
        draw3DSphere(fx - 8 * s, headY - 14 * s, 20 * s, 10 * s, c.hairColor);
      } else {
        draw3DSphere(fx, headY - 15 * s, 24 * s, 9 * s, c.hairColor);
      }

      // Glasses
      if (c.glasses === 'round' || c.glasses === 'square') {
        ctx.strokeStyle = '#0F172A';
        ctx.lineWidth = 1.8 * s;
        ctx.beginPath();
        if (c.glasses === 'round') {
          ctx.arc(fx - eyeSpread, headY + 2 * s, 7.5 * s, 0, Math.PI * 2);
          ctx.moveTo(fx - eyeSpread + 7.5 * s, headY + 2 * s);
          ctx.lineTo(fx + eyeSpread - 7.5 * s, headY + 2 * s);
          ctx.moveTo(fx + eyeSpread + 7.5 * s, headY + 2 * s);
          ctx.arc(fx + eyeSpread, headY + 2 * s, 7.5 * s, 0, Math.PI * 2);
        } else {
          ctx.rect(fx - eyeSpread - 7 * s, headY - 4 * s, 14 * s, 11 * s);
          ctx.rect(fx + eyeSpread - 7 * s, headY - 4 * s, 14 * s, 11 * s);
          ctx.moveTo(fx - eyeSpread + 7 * s, headY + 1 * s);
          ctx.lineTo(fx + eyeSpread - 7 * s, headY + 1 * s);
        }
        ctx.stroke();
      } else if (c.glasses === 'sunglasses') {
        ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
        ctx.fillRect(fx - eyeSpread - 8 * s, headY - 4 * s, 16 * s, 11 * s);
        ctx.fillRect(fx + eyeSpread - 8 * s, headY - 4 * s, 16 * s, 11 * s);
      }
    }

    // Hat
    if (c.hat === 'beret') draw3DSphere(cx + faceTurn * 0.3, headY - 26 * s, 32 * s, 12 * s, '#BE185D');
    else if (c.hat === 'cap') draw3DSphere(cx, headY - 23 * s, 31 * s, 14 * s, '#1D4ED8');
    else if (c.hat === 'beanie') draw3DSphere(cx, headY - 24 * s, 30 * s, 15 * s, '#D97706');

    // Accessories
    if (c.accessory === 'headphones') {
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 4 * s;
      ctx.beginPath();
      ctx.arc(cx, headY - 4 * s, headRx + 4 * s, Math.PI, 0);
      ctx.stroke();
      draw3DSphere(cx - headRx - 3 * s, headY + 2 * s, 5 * s, 9 * s, '#0F172A');
      draw3DSphere(cx + headRx + 3 * s, headY + 2 * s, 5 * s, 9 * s, '#0F172A');
    } else if (c.accessory === 'camera' && !isBackView) {
      draw3DCapsule(cx + faceTurn * 0.4, bodyY + 26 * s, 18 * s, 12 * s, 3 * s, '#1E293B');
      draw3DSphere(cx + faceTurn * 0.4, bodyY + 32 * s, 4 * s, 4 * s, '#94A3B8');
    } else if (c.accessory === 'scarf') {
      draw3DCapsule(cx, bodyY + 7 * s, 30 * s, 10 * s, 5 * s, '#E11D48');
    }

    ctx.restore();
    rafId = requestAnimationFrame(render);
  };

  rafId = requestAnimationFrame(render);
}

onMounted(startRender);
watch(() => [props.config, props.size, props.autoRotate], startRender, { deep: true });
onUnmounted(() => cancelAnimationFrame(rafId));

defineExpose({
  exportPng: () => {
    if (!canvasRef.value) return;
    const a = document.createElement('a');
    a.download = 'citymate-avatar-3d.png';
    a.href = canvasRef.value.toDataURL('image/png');
    a.click();
  },
});
</script>

<template>
  <div style="position: relative; display: inline-block; user-select: none">
    <canvas
      ref="canvasRef"
      :style="{
        width: `${size}px`,
        height: `${Math.round(size * 1.15)}px`,
        borderRadius: '20px',
        cursor: interactive ? 'grab' : 'default',
        display: 'block',
        boxShadow: '0 14px 32px rgba(15, 23, 42, 0.12)',
      }"
      @pointerdown="(e) => interactive && (dragging = { active: true, lastX: e.clientX, lastY: e.clientY })"
      @pointermove="
        (e) => {
          if (!interactive || !dragging.active) return;
          yaw += (e.clientX - dragging.lastX) * 0.015;
          pitch = Math.max(-0.5, Math.min(0.5, pitch + (e.clientY - dragging.lastY) * 0.01));
          dragging.lastX = e.clientX;
          dragging.lastY = e.clientY;
        }
      "
      @pointerup="dragging.active = false"
      @pointerleave="dragging.active = false"
    />
    <span
      v-if="interactive"
      style="
        position: absolute;
        bottom: 8px;
        left: 50%;
        transform: translateX(-50%);
        background: rgba(15, 23, 42, 0.68);
        color: #fff;
        font-size: 11px;
        padding: 3px 10px;
        border-radius: 999px;
        pointer-events: none;
        white-space: nowrap;
      "
    >
      3D 立体潮玩 · 拖拽 360° 旋转
    </span>
  </div>
</template>
