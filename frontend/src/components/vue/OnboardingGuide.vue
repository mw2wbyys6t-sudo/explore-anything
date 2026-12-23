<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import {
  intentModalOpen,
  lsGet,
  lsSet,
  saveUserIntent,
  toast,
  userIntent,
  type UserIntentProfile,
} from '../../utils/human';
import type { CityMateRoute } from './CityMateHeader.vue';

const emit = defineEmits<{
  (e: 'navigate', r: CityMateRoute): void;
  (e: 'cityChange', city: string): void;
}>();

const KEY = 'citymate.onboarded.v3';
const open = ref(lsGet(KEY) !== '1');
const step = ref(0);

const form = ref<UserIntentProfile>({
  identity: userIntent.value?.identity ?? 'explorer',
  goal: userIntent.value?.goal ?? 'places',
  pace: userIntent.value?.pace ?? 'relaxed',
  budget: userIntent.value?.budget ?? 'comfort',
  city: userIntent.value?.city ?? '杭州',
});

watch(intentModalOpen, (v) => {
  if (v) {
    step.value = 0;
    open.value = true;
  }
});

const IDENTITIES: Array<{ id: UserIntentProfile['identity']; title: string; desc: string }> = [
  { id: 'explorer', title: '城市探索者 / 微旅行', desc: '周末爱在城里散步、找冷门小店或咖啡馆' },
  { id: 'opc', title: '独立开发者 / OPC', desc: '一人公司或独立做产品，想找同频交流与新机会' },
  { id: 'merchant', title: '本地主理人 / 商家', desc: '有线下门店或活动空间，希望曝光并吸引客流' },
  { id: 'student', title: '高校学生 / 社团', desc: '预算友好，爱摄影、看展、桌游或城市打卡' },
];

const GOALS: Array<{ id: UserIntentProfile['goal']; title: string; desc: string; route: CityMateRoute }> = [
  { id: 'places', title: '发现身边好去处', desc: '用高德地图找周边 15 分钟能走到的好店', route: 'explore' },
  { id: 'partners', title: '找同频搭子组局', desc: '认识一起吃饭、拍照、看展或聊项目的同行人', route: 'partners' },
  { id: 'trips', title: '规划省心路线', desc: '按预算和节奏自动排出不绕路的一日/两日行程', route: 'trips' },
  { id: 'intel', title: '打破信息差', desc: '每日自动追踪 AI 赛事、免费 API 与各行业商机', route: 'intel' },
];

const CITIES = ['杭州', '上海', '成都', '北京', '广州', '深圳'];

const targetRoute = computed<CityMateRoute>(() => {
  return GOALS.find((g) => g.id === form.value.goal)?.route ?? 'explore';
});

function dismiss() {
  open.value = false;
  intentModalOpen.value = false;
  lsSet(KEY, '1');
}

function finishAndApply(shouldNavigate: boolean) {
  saveUserIntent({ ...form.value });
  emit('cityChange', form.value.city);
  dismiss();
  toast('已记住你的偏好，首页与路线推荐已同步调整');
  if (shouldNavigate) emit('navigate', targetRoute.value);
}
</script>

<template>
  <div v-if="open" class="cm-onboard-mask" role="dialog" aria-modal="true" aria-label="了解你的需求与身份">
    <div class="cm-onboard glass-panel-strong" style="max-width: 520px">
      <div class="cm-onboard-dots">
        <span v-for="i in 4" :key="i" :class="{ on: i - 1 === step }" />
      </div>

      <template v-if="step === 0">
        <h3>先认识一下，你平时是什么身份？</h3>
        <p style="margin-bottom: 12px">不同身份关心的东西不一样，告诉我后我会把更对胃口的内容往前放。</p>
        <div style="display: grid; gap: 8px; margin-bottom: 16px">
          <button
            v-for="item in IDENTITIES"
            :key="item.id"
            type="button"
            class="glass-panel"
            style="padding: 11px 14px; text-align: left; cursor: pointer; display: flex; flex-direction: column; gap: 2px"
            :style="form.identity === item.id ? { outline: '2px solid #2563eb', background: 'rgba(239,246,255,0.92)' } : {}"
            @click="form.identity = item.id"
          >
            <strong style="font-size: 13.5px">{{ item.title }}</strong>
            <span style="font-size: 12px; color: var(--ink-muted)">{{ item.desc }}</span>
          </button>
        </div>
      </template>

      <template v-else-if="step === 1">
        <h3>这次打开栖境，最想解决什么？</h3>
        <p style="margin-bottom: 12px">选一个你最常做的事，等会儿直接带你过去。</p>
        <div style="display: grid; gap: 8px; margin-bottom: 16px">
          <button
            v-for="g in GOALS"
            :key="g.id"
            type="button"
            class="glass-panel"
            style="padding: 11px 14px; text-align: left; cursor: pointer; display: flex; flex-direction: column; gap: 2px"
            :style="form.goal === g.id ? { outline: '2px solid #2563eb', background: 'rgba(239,246,255,0.92)' } : {}"
            @click="form.goal = g.id"
          >
            <strong style="font-size: 13.5px">{{ g.title }}</strong>
            <span style="font-size: 12px; color: var(--ink-muted)">{{ g.desc }}</span>
          </button>
        </div>
      </template>

      <template v-else-if="step === 2">
        <h3>出门的节奏和预算偏好？</h3>
        <p style="margin-bottom: 12px">这会直接用在「循迹·规划」和「同频·搭子」的推荐里。</p>
        <div style="display: flex; flex-direction: column; gap: 12px; margin-bottom: 18px">
          <div>
            <div style="font-size: 12px; font-weight: 700; color: var(--ink-muted); margin-bottom: 6px">出行节奏</div>
            <div style="display: flex; gap: 8px; flex-wrap: wrap">
              <button type="button" :class="form.pace === 'relaxed' ? 'glass-btn-primary' : 'glass-btn-secondary'" @click="form.pace = 'relaxed'">
                慢慢逛 · 随性松弛
              </button>
              <button type="button" :class="form.pace === 'deep' ? 'glass-btn-primary' : 'glass-btn-secondary'" @click="form.pace = 'deep'">
                高效打卡 · 深度体验
              </button>
            </div>
          </div>
          <div>
            <div style="font-size: 12px; font-weight: 700; color: var(--ink-muted); margin-bottom: 6px">单次活动 / 出行预算</div>
            <div style="display: flex; gap: 8px; flex-wrap: wrap">
              <button type="button" :class="form.budget === 'light' ? 'glass-btn-primary' : 'glass-btn-secondary'" @click="form.budget = 'light'">
                轻预算 ¥100 内
              </button>
              <button type="button" :class="form.budget === 'comfort' ? 'glass-btn-primary' : 'glass-btn-secondary'" @click="form.budget = 'comfort'">
                舒适 ¥300-800
              </button>
              <button type="button" :class="form.budget === 'open' ? 'glass-btn-primary' : 'glass-btn-secondary'" @click="form.budget = 'open'">
                体验优先不设限
              </button>
            </div>
          </div>
        </div>
      </template>

      <template v-else>
        <h3>现在在哪个城市，或最想去哪逛？</h3>
        <p style="margin-bottom: 12px">选好后高德地图、天气实况与附近搭子会立刻切过去。</p>
        <div style="display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 18px">
          <button
            v-for="c in CITIES"
            :key="c"
            type="button"
            :class="form.city === c ? 'glass-btn-primary' : 'glass-btn-secondary'"
            @click="form.city = c"
          >
            {{ c }}
          </button>
        </div>
      </template>

      <div class="cm-onboard-actions">
        <button type="button" class="glass-pill" @click="dismiss">先跳过，我自己逛</button>
        <div style="display: flex; gap: 8px">
          <button v-if="step > 0" type="button" class="glass-btn-secondary" @click="step--">上一步</button>
          <button v-if="step < 3" type="button" class="glass-btn-primary" @click="step++">下一步</button>
          <template v-else>
            <button type="button" class="glass-btn-secondary" @click="finishAndApply(false)">保存偏好</button>
            <button type="button" class="glass-btn-primary" @click="finishAndApply(true)">保存并带我去</button>
          </template>
        </div>
      </div>
    </div>
  </div>
</template>
