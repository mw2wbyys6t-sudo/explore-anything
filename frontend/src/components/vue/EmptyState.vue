<script setup lang="ts">
defineProps<{ title: string; hint?: string; actionText?: string }>();
const emit = defineEmits<{ (e: 'action'): void }>();
</script>

<template>
  <div class="cm-empty glass-panel">
    <div class="cm-empty-mark" aria-hidden="true">· · ·</div>
    <strong>{{ title }}</strong>
    <p v-if="hint">{{ hint }}</p>
    <button v-if="actionText" type="button" class="glass-btn-primary" @click="emit('action')">{{ actionText }}</button>
  </div>
</template>
