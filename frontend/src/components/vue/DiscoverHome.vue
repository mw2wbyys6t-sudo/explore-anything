<script setup lang="ts">
import { Motion } from 'motion-v';
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { v1Api } from '../../api/v1';
import type { ActivityRecord, MomentPostRecord, PartnerRecommendation } from '../../types';
import {
  GOAL_LABELS,
  IDENTITY_LABELS,
  greeting,
  intentModalOpen,
  relativeTime,
  shortName,
  userIntent,
} from '../../utils/human';
import AnimeAvatar from './AnimeAvatar.vue';
import type { CityMateRoute } from './CityMateHeader.vue';
import EmptyState from './EmptyState.vue';
import SkeletonCards from './SkeletonCards.vue';

const props = defineProps<{ city: string }>();
const emit = defineEmits<{
  (e: 'cityChange', city: string): void;
  (e: 'navigate', r: CityMateRoute): void;
  (e: 'launchAgent', prompt: string, targetCity: string): void;
  (e: 'openActivity', id: number): void;
  (e: 'openVr', sceneId: string, title: string): void;
  (e: 'openReport', keyword?: string): void;
  (e: 'requireLogin'): void;
  (e: 'openOnMap', loc: { city: string; placeName?: string; lng?: number; lat?: number }): void;
}>();

const claimedCodes = ref<Record<number, string>>({});
const claimingId = ref<number | null>(null);
const couponMsg = ref('');

async function handleClaimCoupon(couponId: number) {
  claimingId.value = couponId;
  couponMsg.value = '';
  try {
    const res = await v1Api.claimCoupon(couponId);
    claimedCodes.value = { ...claimedCodes.value, [couponId]: res.code };
    couponMsg.value = res.alreadyClaimed
      ? `你已领过该券，到店出示核销码：${res.code}`
      : `领券成功！核销码：${res.code}（已同步至商家后台）`;
  } catch (err) {
    couponMsg.value = err instanceof Error ? err.message : '请先登录后领取优惠券';
  } finally {
    claimingId.value = null;
  }
}

const CITY_VR_MAP: Record<string, string> = {
  杭州: 'hangzhou-westlake',
  成都: 'chengdu-yulin',
  上海: 'shanghai-westbund',
  北京: 'beijing-798',
  广州: 'chengdu-yulin',
  深圳: 'shanghai-westbund',
};

const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
const todayLabel = WEEKDAYS[new Date().getDay()];

const aiQuery = ref('');
const activities = ref<ActivityRecord[]>([]);
const partners = ref<PartnerRecommendation[]>([]);
const posts = ref<MomentPostRecord[]>([]);
const coupons = ref<Array<{ id: number; title: string; discount_text: string; store_name: string; city: string }>>([]);
const loading = ref(true);
const pulse = ref<{ nearbyActive: number; events: Array<{ kind: string; nickname: string; place: string; at: string }> } | null>(null);
const tick = ref(0);
let tickTimer: ReturnType<typeof setInterval> | undefined;

const HOT_CITIES = [
  { name: '杭州', tag: '雨天也好逛', desc: '北山街的梧桐、满觉陇的桂花，和断桥以外那些没什么人的湖边长椅。' },
  { name: '上海', tag: '周末看展', desc: '西岸一下午能看两个展，看完沿龙腾大道吹江风走回地铁站。' },
  { name: '成都', tag: '慢慢吃', desc: '玉林的串串、人民公园的盖碗茶，没人催你，坐多久都行。' },
  { name: '北京', tag: '胡同里拐个弯', desc: '五道营、方家胡同，傍晚的灰墙被晒成暖色，书店开到很晚。' },
];

/** 主理人手记：按城市写的、带具体时间地点的小建议 */
const KEEPER_NOTES: Record<string, { weather: string; text: string }> = {
  杭州: { weather: '微风 · 适合漫步', text: '这周别赶西湖的人潮。下午三点后去杨公堤，光线刚好柔和下来，去茅家埠码头那儿坐一会儿，风吹水面很解压。' },
  上海: { weather: '多云 · 适宜看展', text: '西岸美术馆周二闭馆，别白跑。想看展又怕人多，上午最清静。看完往南走十分钟沿滨江吹吹风很舒服。' },
  成都: { weather: '舒适 · 适合慢逛', text: '玉林路那几家晚上八点后才热闹，想安静就傍晚前去。喝完手冲别急着走，顺便去街角黑胶店坐会儿。' },
  北京: { weather: '晴朗 · 光影极佳', text: '下午四点的斜阳打在 798 红砖厂房上特别出片，避开主街往侧巷里走，还能碰到安静的独立书店。' },
  广州: { weather: '暖风 · 洋房扫街', text: '东山口红砖老洋房树荫很密，三点以后去逛买手店和独立咖啡馆最舒服，记得带相机拍街角光影。' },
  深圳: { weather: '清朗 · 城更新地标', text: '南头古城傍晚亮灯很有氛围，老城墙与现代设计店穿插着逛，一路走到底刚好顺路吃饭。' },
};
const keeperNote = computed(() => {
  const n = KEEPER_NOTES[props.city] ?? KEEPER_NOTES['杭州'];
  return { date: `本${todayLabel} · ${n.weather}`, text: n.text };
});
const hello = computed(() => greeting(props.city));
const promptExample = computed(() => `这周末想在${props.city}待两天，预算八百左右，爱吃、爱拍照，别安排太满`);

const tickerText = computed(() => {
  const evs = pulse.value?.events ?? [];
  if (!evs.length) return `${props.city}今天还很安静，要不你来写第一条？`;
  const e = evs[tick.value % evs.length];
  const verb = e.kind === 'checkin' ? '在' : e.kind === 'comment' ? '评论了' : '赞了';
  const tail = e.kind === 'checkin' ? '打了卡' : '的笔记';
  return `${e.nickname} ${relativeTime(e.at)}${verb}「${e.place || props.city}」${tail}`;
});

const personalizedRecs = ref<Awaited<ReturnType<typeof v1Api.personalizedRecommendations>> | null>(null);
let loadSeq = 0;

async function loadData() {
  const seq = ++loadSeq;
  const targetCity = props.city;
  loading.value = true;
  try {
    const [actRes, patRes, postRes, merRes, recRes] = await Promise.all([
      v1Api.listActivities({ city: targetCity }).catch(() => ({ activities: [] as ActivityRecord[] })),
      v1Api.getMatchingRecommendations({ city: targetCity }).catch(() => ({ recommendations: [] as PartnerRecommendation[] })),
      v1Api.listPosts().catch(() => ({ posts: [] as MomentPostRecord[] })),
      v1Api.getPublicMerchants().catch(() => ({ coupons: [] as typeof coupons.value })),
      v1Api
        .personalizedRecommendations({
          city: targetCity,
          identity: userIntent.value?.identity,
          goal: userIntent.value?.goal,
          pace: userIntent.value?.pace,
          budget: userIntent.value?.budget,
        })
        .catch(() => null),
    ]);
    if (seq !== loadSeq) return;
    activities.value = actRes.activities.slice(0, 6);
    partners.value = patRes.recommendations.slice(0, 3);
    const all = postRes.posts;
    posts.value = [...all.filter((p) => p.city === targetCity), ...all.filter((p) => p.city !== targetCity)].slice(0, 4);
    coupons.value = (merRes.coupons ?? []).slice(0, 2);
    personalizedRecs.value = recRes;
  } finally {
    if (seq === loadSeq) loading.value = false;
  }
  const nextPulse = await v1Api.getPulse(targetCity).catch(() => null);
  if (seq === loadSeq) pulse.value = nextPulse;
}

onMounted(() => {
  aiQuery.value = promptExample.value;
  void loadData();
  tickTimer = setInterval(() => tick.value++, 3800);
});
onUnmounted(() => clearInterval(tickTimer));
watch(
  [() => props.city, userIntent],
  () => {
    aiQuery.value = promptExample.value;
    tick.value = 0;
    void loadData();
  }
);
</script>

<template>
  <div class="glass-container">
    <!-- Hero -->
    <Motion
      as="section"
      :initial="{ opacity: 0, y: 14 }"
      :animate="{ opacity: 1, y: 0 }"
      :transition="{ duration: 0.36, ease: 'easeOut' }"
      class="glass-panel-strong cm-hero"
    >
      <div>
        <div style="display: flex; gap: 8px; flex-wrap: wrap; align-items: center">
          <span class="glass-tag blue">{{ city }} · 探索与决策</span>
          <span class="glass-tag green" style="display: inline-flex; align-items: center; gap: 5px">
            <span style="width: 6px; height: 6px; border-radius: 50%; background: #10b981; display: inline-block" />
            高德开放平台 × 千舆实时驱动
          </span>
        </div>
        <h1 style="font-size: clamp(25px, 3vw, 31px); line-height: 1.3; font-weight: 800; margin: 12px 0">
          看清一座城的蓝海机会，<br />用真实数据做出更少踩坑的决定。
        </h1>
        <p style="font-size: 14px; color: var(--ink-secondary); line-height: 1.75; margin-bottom: 16px">
          {{ hello }} 看看哪片街区值得去、哪里有新机会，顺手把实景、路线和收益都算清楚。
        </p>

        <form
          style="display: flex; gap: 8px; padding: 6px; border-radius: 16px; background: rgba(255, 255, 255, 0.78); border: 1px solid rgba(37, 99, 235, 0.22)"
          @submit.prevent="aiQuery.trim() && emit('launchAgent', aiQuery.trim(), city)"
        >
          <input
            v-model="aiQuery"
            aria-label="描述你的探索或决策目标"
            style="flex: 1; min-width: 0; border: none; background: transparent; padding: 8px 10px; font-size: 13.5px; outline: none"
            placeholder="输入想探索的业态、街区或行程目标……"
          />
          <button type="submit" class="glass-btn-primary">立即规划</button>
        </form>

        <div style="display: flex; gap: 8px; margin-top: 14px; flex-wrap: wrap; align-items: center">
          <button type="button" class="glass-btn-primary" style="padding: 9px 14px" @click="emit('navigate', 'reasoning')">
            开始探索
          </button>
          <button type="button" class="glass-btn-secondary" style="border-color: rgba(5, 150, 105, 0.45); color: #047857; font-weight: 700; padding: 9px 14px" @click="emit('openReport', '咖啡')">
            选址评估
          </button>
          <button type="button" class="glass-btn-secondary" style="padding: 9px 14px" @click="emit('navigate', 'explore')">看地图</button>
          <button type="button" class="glass-btn-secondary" style="padding: 9px 14px" @click="emit('openVr', CITY_VR_MAP[city] || 'hangzhou-westlake', `${city}实景全景`)">实景先看</button>
          <button type="button" class="glass-btn-secondary" style="padding: 9px 14px" @click="emit('navigate', 'partners')">找搭子</button>
          <button type="button" class="glass-btn-secondary" style="padding: 9px 14px" @click="intentModalOpen = true">
            {{ userIntent ? `${IDENTITY_LABELS[userIntent.identity]} · 调整` : '偏好设置' }}
          </button>
        </div>

        <div style="margin-top: 12px; display: flex; gap: 6px; flex-wrap: wrap; align-items: center; font-size: 11.5px; color: var(--ink-muted)">
          <span>试试看：</span>
          <button type="button" class="glass-pill" style="padding: 3px 10px; font-size: 11.5px" @click="emit('openReport', '咖啡')">
            {{ city }}咖啡选址参考
          </button>
          <button type="button" class="glass-pill" style="padding: 3px 10px; font-size: 11.5px" @click="emit('openReport', '书店')">
            书店收益测算
          </button>
          <button type="button" class="glass-pill" style="padding: 3px 10px; font-size: 11.5px" @click="emit('navigate', 'intel')">
            今日新鲜动态
          </button>
        </div>
        <div
          v-if="userIntent"
          style="margin-top: 8px; font-size: 12px; color: var(--ink-muted); display: flex; gap: 8px; flex-wrap: wrap; align-items: center"
        >
          <span>当前为你优先服务：{{ GOAL_LABELS[userIntent.goal] }}</span>
        </div>
      </div>

      <!-- 主理人手记 -->
      <div class="glass-panel" style="padding: 20px; display: flex; flex-direction: column; gap: 10px">
        <div style="display: flex; justify-content: space-between; align-items: center">
          <strong style="font-size: 15px">主理人手记</strong>
          <span style="font-size: 12px; color: var(--ink-muted)">{{ keeperNote.date }}</span>
        </div>
        <p class="cm-handwrite" style="margin: 0">{{ keeperNote.text }}</p>
        <div style="display: flex; justify-content: space-between; align-items: center; font-size: 12px; color: var(--ink-muted)">
          <span>—— 阿栖，在{{ city }}住了第六年</span>
          <button
            type="button"
            class="glass-pill"
            style="font-size: 12px"
            @click="emit('launchAgent', `按主理人手记的思路，帮我在${city}安排一个下午`, city)"
          >
            照这个走一趟
          </button>
        </div>
      </div>
    </Motion>

    <!-- 实时脉搏 -->
    <div class="glass-panel cm-ticker" aria-live="polite">
      <span class="cm-ticker-dot" />
      <strong style="flex: none">附近有 {{ pulse?.nearbyActive ?? '…' }} 人刚出门</strong>
      <div class="cm-ticker-track">
        <span :key="tick">{{ tickerText }}</span>
      </div>
      <button type="button" class="glass-pill" style="flex: none; font-size: 12px" @click="emit('navigate', 'moments')">我也写一条</button>
    </div>

    <!-- 按你的偏好挑出来的好东西 -->
    <template v-if="personalizedRecs?.places?.length">
      <div style="display: flex; justify-content: space-between; align-items: center; margin: 22px 0 12px; flex-wrap: wrap; gap: 8px">
        <h2 style="margin: 0; font-size: 19px; font-weight: 800">
          按你的偏好挑出来的好东西
        </h2>
        <button type="button" class="glass-btn-secondary" @click="intentModalOpen = true">调整偏好</button>
      </div>
      <div class="glass-grid-3" style="margin-bottom: 10px">
        <div
          v-for="rec in personalizedRecs.places.slice(0, 3)"
          :key="rec.poi.id"
          class="glass-panel"
          style="padding: 16px; display: flex; flex-direction: column; gap: 8px; cursor: pointer"
          @click="emit('openOnMap', { city: rec.poi.city || city, placeName: rec.poi.name, lng: rec.poi.lng, lat: rec.poi.lat })"
        >
          <div style="display: flex; justify-content: space-between; align-items: center; gap: 6px">
            <span class="glass-tag blue">{{ rec.poi.domainLabel }}</span>
            <span class="glass-tag green">契合 {{ rec.score }}%</span>
          </div>
          <strong style="font-size: 14.5px">{{ rec.poi.name }}</strong>
          <div class="cm-note-meta">{{ rec.poi.adname }} · {{ rec.poi.address }}</div>
          <div style="display: flex; gap: 5px; flex-wrap: wrap; margin-top: auto">
            <span
              v-for="rs in rec.reasons"
              :key="rs"
              style="font-size: 11px; padding: 2px 7px; border-radius: 999px; background: rgba(37, 99, 235, 0.08); color: #1d4ed8"
            >
              {{ rs }}
            </span>
          </div>
        </div>
      </div>
    </template>

    <!-- 探店笔记 -->
    <div style="display: flex; justify-content: space-between; align-items: center; margin: 22px 0 12px">
      <h2 style="margin: 0; font-size: 19px; font-weight: 800">大家最近去了哪</h2>
      <button type="button" class="glass-btn-secondary" @click="emit('navigate', 'moments')">看全部笔记</button>
    </div>
    <SkeletonCards v-if="loading" :cards="3" />
    <EmptyState
      v-else-if="!posts.length"
      title="这里还空着"
      hint="还没人写过这座城。你去过的那家小店，可能正是别人在找的。"
      action-text="写第一篇"
      @action="emit('navigate', 'moments')"
    />
    <div v-else class="glass-grid-2">
      <article v-for="post in posts" :key="post.id" class="glass-panel cm-note">
        <div style="display: flex; align-items: center; gap: 10px">
          <AnimeAvatar :config="post.avatarConfig" :size="34" />
          <div style="flex: 1; min-width: 0">
            <strong style="font-size: 13.5px">{{ shortName(post.nickname) }}</strong>
            <div class="cm-note-meta">{{ relativeTime(post.createdAt) }} · {{ post.city }}{{ post.placeName ? ` · ${post.placeName}` : '' }}</div>
          </div>
        </div>
        <p style="margin: 0; font-size: 13.5px; line-height: 1.7">{{ post.content }}</p>
        <div class="cm-note-meta" style="display: flex; align-items: center; gap: 10px">
          <span>♡ {{ post.likesCount }}</span>
          <span style="display: inline-flex; align-items: center; gap: 4px">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
            </svg>
            {{ post.commentsCount }}
          </span>
        </div>
      </article>
    </div>

    <!-- Hot Cities -->
    <div style="display: flex; justify-content: space-between; align-items: center; margin: 26px 0 12px">
      <h2 style="margin: 0; font-size: 19px; font-weight: 800">换个城市待几天</h2>
    </div>
    <div class="glass-grid-4">
      <div
        v-for="c in HOT_CITIES"
        :key="c.name"
        class="glass-panel"
        role="button"
        tabindex="0"
        style="padding: 16px; cursor: pointer; display: flex; flex-direction: column; gap: 8px"
        :style="city === c.name ? { borderColor: '#2563eb', background: 'rgba(239, 246, 255, 0.78)' } : {}"
        @click="emit('cityChange', c.name)"
        @keydown.enter="emit('cityChange', c.name)"
      >
        <div style="display: flex; justify-content: space-between; align-items: center">
          <strong style="font-size: 16px">{{ c.name }}</strong>
          <span class="glass-tag blue">{{ c.tag }}</span>
        </div>
        <p style="margin: 0; font-size: 12.5px; color: var(--ink-secondary); line-height: 1.6">{{ c.desc }}</p>
      </div>
    </div>

    <!-- Hot Activities -->
    <div style="display: flex; justify-content: space-between; align-items: center; margin: 26px 0 12px">
      <h2 style="margin: 0; font-size: 19px; font-weight: 800">{{ city }}这几天有人在组局</h2>
      <button type="button" class="glass-btn-secondary" @click="emit('navigate', 'explore')">在地图上看</button>
    </div>
    <SkeletonCards v-if="loading" :cards="3" />
    <EmptyState
      v-else-if="!activities.length"
      :title="`${city}这几天还没人组局`"
      hint="不如你来起个头？哪怕只是“周六下午一起去喝杯咖啡”。"
      action-text="去地图上发起"
      @action="emit('navigate', 'explore')"
    />
    <div v-else class="glass-grid-3">
      <div v-for="act in activities" :key="act.id" class="glass-panel" style="padding: 18px; display: flex; flex-direction: column; gap: 10px">
        <div style="display: flex; justify-content: space-between; align-items: center">
          <span class="glass-tag blue">{{ act.category }}</span>
          <span v-if="act.isAd" class="cm-ad-label">推广</span>
          <span v-else class="glass-tag green">还差 {{ Math.max(0, act.capacity - act.memberCount) }} 人</span>
        </div>
        <strong style="font-size: 15.5px">{{ act.title }}</strong>
        <p style="margin: 0; font-size: 13px; color: var(--ink-secondary); line-height: 1.6">{{ act.description }}</p>
        <div style="font-size: 12px; color: var(--ink-muted)">
          {{ act.placeName }} · {{ act.startTime }} · 人均 ¥{{ act.budgetPerPerson }} 左右
        </div>
        <div style="display: flex; justify-content: space-between; align-items: center; margin-top: auto; padding-top: 6px">
          <div style="display: flex; align-items: center; gap: 8px">
            <AnimeAvatar :config="act.creatorAvatar" :size="28" />
            <span style="font-size: 12.5px; font-weight: 600">{{ shortName(act.creatorName) }} 发起</span>
          </div>
          <button type="button" :class="act.joinedByMe ? 'glass-btn-secondary' : 'glass-btn-primary'" @click="emit('openActivity', act.id)">
            {{ act.joinedByMe ? '我已报名' : '看看详情' }}
          </button>
        </div>
      </div>
    </div>

    <!-- Partners & 推广位 -->
    <div style="display: flex; justify-content: space-between; align-items: center; margin: 26px 0 12px">
      <h2 style="margin: 0; font-size: 19px; font-weight: 800">也许聊得来的人</h2>
      <button type="button" class="glass-btn-secondary" @click="emit('navigate', 'partners')">多看几个</button>
    </div>
    <SkeletonCards v-if="loading" :cards="3" />
    <div v-else class="glass-grid-3">
      <div
        v-for="p in partners"
        :key="p.user.id"
        class="glass-panel"
        role="button"
        tabindex="0"
        style="padding: 18px; display: flex; flex-direction: column; gap: 10px; cursor: pointer"
        @click="emit('navigate', 'partners')"
        @keydown.enter="emit('navigate', 'partners')"
      >
        <div style="display: flex; align-items: center; gap: 12px">
          <AnimeAvatar :config="p.user.avatarConfig" :size="50" />
          <div style="flex: 1">
            <div style="display: flex; justify-content: space-between; align-items: center">
              <strong style="font-size: 15px">{{ shortName(p.user.displayName) }}</strong>
              <span class="glass-tag rose">合拍度 {{ p.score }}</span>
            </div>
            <div style="font-size: 12px; color: var(--ink-muted); margin-top: 2px">住在{{ p.user.residentCity }} · {{ p.user.budgetPref }}</div>
          </div>
        </div>
        <p style="margin: 0; font-size: 13px; color: var(--ink-secondary)">“{{ p.user.bio }}”</p>
        <div style="display: flex; gap: 6px; flex-wrap: wrap">
          <span v-for="tag in p.user.interests" :key="tag" class="glass-tag">{{ tag }}</span>
        </div>
      </div>
      <div v-for="c in coupons.slice(0, 1)" :key="c.id" class="glass-panel" style="padding: 18px; display: flex; flex-direction: column; gap: 8px">
        <div style="display: flex; justify-content: space-between; align-items: center">
          <strong style="font-size: 14.5px">{{ c.store_name }}</strong>
          <span class="cm-ad-label">推广</span>
        </div>
        <div style="font-size: 13px; color: var(--accent-sapphire); font-weight: 600">{{ c.title }} · {{ c.discount_text }}</div>
        <p style="margin: 0; font-size: 12px; color: var(--ink-muted); line-height: 1.6">
          {{ c.city }}认证门店专属合作券，点击领取生成核销码，领取量实时回流商家工作台。
        </p>
        <div style="display: flex; gap: 8px; align-items: center; margin-top: auto; flex-wrap: wrap">
          <button
            type="button"
            class="glass-btn-primary"
            style="padding: 6px 12px; font-size: 12px"
            :disabled="claimingId === c.id"
            @click="handleClaimCoupon(c.id)"
          >
            {{ claimedCodes[c.id] ? `已领 · ${claimedCodes[c.id]}` : claimingId === c.id ? '领取中…' : '一键领券' }}
          </button>
          <span v-if="couponMsg" style="font-size: 11.5px; color: #047857; font-weight: 600">{{ couponMsg }}</span>
        </div>
      </div>
    </div>
  </div>
</template>
