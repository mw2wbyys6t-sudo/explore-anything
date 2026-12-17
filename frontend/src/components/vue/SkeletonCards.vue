<script setup lang="ts">
withDefaults(defineProps<{ rows?: number; cards?: number }>(), { rows: 3, cards: 3 });
</script>

<template>
  <div class="glass-grid-3" aria-busy="true" aria-label="加载中">
    <div v-for="c in cards" :key="c" class="glass-panel cm-skel-card">
      <div class="cm-skel" style="width: 40%; height: 14px" />
      <div v-for="r in rows" :key="r" class="cm-skel" :style="{ width: `${92 - r * 12}%` }" />
    </div>
  </div>
</template>
