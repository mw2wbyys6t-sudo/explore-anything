<script setup lang="ts">
import { computed, ref } from 'vue';
import { lsGet, lsSet } from '../../utils/human';
import type { CityMateRoute } from './CityMateHeader.vue';

const emit = defineEmits<{ (e: 'navigate', r: CityMateRoute): void }>();
const KEY = 'citymate.onboarded.v2';
const open = ref(lsGet(KEY) !== '1');
const step = ref(0);

const STEPS: Array<{ title: string; body: string; go?: CityMateRoute; goText?: string }> = [
  {
    title: '先说声你好',
    body: '我是栖境的主理人阿栖。这里没有什么高深的东西——就是一群在城里住久了的人，把自己常去的店、常走的路、常约的局写下来，留给刚来的你。',
  },
  {
    title: '想出门，先看地图',
    body: '「漫游·地图」会先问你在哪（不想说也没关系）。然后告诉你：今天天气怎样、步行十五分钟能走到哪、附近有什么值得拐进去看看。',
    go: 'explore',
    goText: '打开地图看看',
  },
  {
    title: '一个人逛不动？找个搭子',
    body: '「同频·搭子」里都是真实发过动态、参加过活动的人。约之前先看看对方写过的东西，聊得来再说。',
    go: 'partners',
    goText: '去认识几个人',
  },
  {
    title: '逛完了，留一句话',
    body: '在「风物·动态」写下你去过的地方：几点去人少、哪道菜别点、老板是不是很健谈。下一个人会感谢你。',
    go: 'moments',
    goText: '看看大家写了什么',
  },
];
const cur = computed(() => STEPS[step.value]);

function close() {
  open.value = false;
  lsSet(KEY, '1');
}
function go(r?: CityMateRoute) {
  close();
  if (r) emit('navigate', r);
}
</script>

<template>
  <div v-if="open" class="cm-onboard-mask" role="dialog" aria-modal="true" aria-label="新手引导">
    <div class="cm-onboard glass-panel-strong">
      <div class="cm-onboard-dots">
        <span v-for="(_, i) in STEPS" :key="i" :class="{ on: i === step }" />
      </div>
      <h3>{{ cur.title }}</h3>
      <p>{{ cur.body }}</p>
      <div class="cm-onboard-actions">
        <button type="button" class="glass-pill" @click="close">我自己逛逛</button>
        <div style="display: flex; gap: 8px">
          <button v-if="cur.go" type="button" class="glass-btn-secondary" @click="go(cur.go)">{{ cur.goText }}</button>
          <button v-if="step < STEPS.length - 1" type="button" class="glass-btn-primary" @click="step++">下一步</button>
          <button v-else type="button" class="glass-btn-primary" @click="close">好，开始吧</button>
        </div>
      </div>
    </div>
  </div>
</template>
