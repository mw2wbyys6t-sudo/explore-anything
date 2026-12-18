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

const AVATAR_POOL = [
  '/avatars/avatar-1.jpg',
  '/avatars/avatar-2.jpg',
  '/avatars/avatar-3.jpg',
  '/avatars/avatar-4.jpg',
  '/avatars/avatar-5.jpg',
  '/avatars/avatar-6.jpg',
];

const avatarSrc = computed(() => {
  const cfg = props.config;
  if (!cfg) return AVATAR_POOL[0];
  if (cfg.vrmModel === 'vroid_c') return AVATAR_POOL[1];
  if (cfg.vrmModel === 'vroid_b') return AVATAR_POOL[2];
  const seed = `${cfg.hairColor || ''}|${cfg.topColor || ''}|${cfg.bgColor || ''}|${cfg.frontHair || ''}|${cfg.glasses || ''}`;
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return AVATAR_POOL[hash % AVATAR_POOL.length];
});
</script>

<template>
  <img
    :src="avatarSrc"
    alt="用户头像"
    :width="size"
    :height="size"
    style="
      border-radius: 50%;
      display: block;
      flex-shrink: 0;
      object-fit: cover;
      object-position: center 20%;
      border: 1.5px solid rgba(255, 255, 255, 0.92);
      box-shadow: 0 3px 10px rgba(15, 23, 42, 0.12);
      background: #e2e8f0;
    "
    :style="{ width: `${size}px`, height: `${size}px` }"
  />
</template>
