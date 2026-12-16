<script setup lang="ts">
import { computed } from 'vue';
import type { AvatarConfig } from '../../types';

const props = withDefaults(
  defineProps<{
    config?: Partial<AvatarConfig> | null;
    size?: number;
  }>(),
  { size: 48 }
);

const c = computed<AvatarConfig>(() => ({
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
  ...(props.config || {}),
}));
</script>

<template>
  <svg
    :width="size"
    :height="size"
    viewBox="0 0 160 160"
    xmlns="http://www.w3.org/2000/svg"
    style="border-radius: 50%; display: block; flex-shrink: 0"
  >
    <rect width="160" height="160" :fill="c.bgColor" />
    <circle cx="80" cy="82" r="64" fill="#FFFFFF" fill-opacity="0.35" />
    <ellipse cx="80" cy="64" rx="35" ry="32" :fill="c.hairColor" />
    <path d="M55 118 C55 106, 105 106, 105 118 L109 160 L51 160 Z" :fill="c.topColor" />
    <rect x="73" y="96" width="14" height="18" rx="6" :fill="c.skinTone" />
    <path d="M53 68 C53 42, 107 42, 107 68 C107 90, 96 104, 80 104 C64 104, 53 90, 53 68 Z" :fill="c.skinTone" />
    <ellipse cx="62" cy="84" rx="5" ry="2.5" fill="#FB7185" fill-opacity="0.35" />
    <ellipse cx="98" cy="84" rx="5" ry="2.5" fill="#FB7185" fill-opacity="0.35" />
    <ellipse cx="67" cy="75" rx="5" ry="6" fill="#1E293B" />
    <ellipse cx="93" cy="75" rx="5" ry="6" fill="#1E293B" />
    <circle cx="65.5" cy="73" r="1.8" fill="#FFFFFF" />
    <circle cx="91.5" cy="73" r="1.8" fill="#FFFFFF" />
    <path d="M74 90 Q80 95 86 90" stroke="#9F1239" stroke-width="2" fill="none" stroke-linecap="round" />
    <path d="M46 65 C46 34, 114 34, 114 65 C106 54, 96 50, 80 50 C64 50, 54 54, 46 65 Z" :fill="c.hairColor" />
  </svg>
</template>
