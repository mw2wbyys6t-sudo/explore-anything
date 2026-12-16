<script setup lang="ts">
import { onMounted, ref, watch } from 'vue';
import { v1Api } from '../../api/v1';
import type { ActivityRecord, MomentPostRecord, PartnerRecommendation } from '../../types';
import AnimeAvatar from './AnimeAvatar.vue';
import type { CityMateRoute } from './CityMateHeader.vue';

const props = defineProps<{ city: string }>();
const emit = defineEmits<{
  (e: 'cityChange', city: string): void;
  (e: 'navigate', r: CityMateRoute): void;
  (e: 'launchAgent', prompt: string, targetCity: string): void;
  (e: 'openActivity', id: number): void;
}>();

const aiQuery = ref(`我准备周末去${props.city}玩两天，预算800元，喜欢美食、动漫和摄影，希望行程不要太赶。`);
const activities = ref<ActivityRecord[]>([]);
const partners = ref<PartnerRecommendation[]>([]);
const posts = ref<MomentPostRecord[]>([]);
const coupons = ref<Array<{ id: number; title: string; discount_text: string; store_name: string; city: string }>>([]);

const HOT_CITIES = [
  { name: '杭州', tag: '湖山烟雨 · 独立咖啡', desc: '胶片机位、手冲空间与西湖日落高密度聚集' },
  { name: '上海', tag: '西岸看展 · 梧桐漫步', desc: '当代艺术展、老洋房与周末青年沙龙' },
  { name: '成都', tag: '玉林寻味 · 次元巡礼', desc: '松弛感慢生活、谷子店与地道街头风味' },
  { name: '北京', tag: '胡同秋色 · 书店拾光', desc: '历史街区、独立书店与城市文化漫游' },
];

async function loadData() {
  try {
    const [actRes, patRes, postRes, merRes] = await Promise.all([
      v1Api.listActivities({ city: props.city }),
      v1Api.getMatchingRecommendations({ city: props.city }),
      v1Api.listPosts(),
      v1Api.getPublicMerchants(),
    ]);
    activities.value = actRes.activities.slice(0, 6);
    partners.value = patRes.recommendations.slice(0, 3);
    posts.value = postRes.posts.slice(0, 3);
    coupons.value = merRes.coupons.slice(0, 3);
  } catch {
    // ignore
  }
}

onMounted(loadData);
watch(
  () => props.city,
  (c) => {
    aiQuery.value = `我准备周末去${c}玩两天，预算800元，喜欢美食、动漫和摄影，希望行程不要太赶。`;
    void loadData();
  }
);
</script>

<template>
  <div class="glass-container">
    <!-- Hero -->
    <section
      class="glass-panel-strong"
      style="padding: 32px; display: grid; grid-template-columns: 1.3fr 0.9fr; gap: 26px; align-items: center; margin-bottom: 24px"
    >
      <div>
        <span class="glass-tag blue">琉璃空间 × 高德实时数据 × 3D 潮玩 IP</span>
        <h1 style="font-size: 30px; line-height: 1.25; font-weight: 800; margin: 12px 0">
          山海同频，在每一座城遇见有趣的人
        </h1>
        <p style="font-size: 14px; color: var(--ink-secondary); line-height: 1.7; margin-bottom: 18px">
          以高德开放平台为地理底座，融合 3D 立体数字形象、同频搭子匹配与防幻觉 AI 旅行规划，将城市探索与真实社交融为一体。
        </p>

        <form
          style="display: flex; gap: 8px; padding: 6px; border-radius: 16px; background: rgba(255, 255, 255, 0.72); border: 1px solid rgba(255, 255, 255, 0.9)"
          @submit.prevent="aiQuery.trim() && emit('launchAgent', aiQuery.trim(), city)"
        >
          <input
            v-model="aiQuery"
            style="flex: 1; border: none; background: transparent; padding: 8px 10px; font-size: 13.5px; outline: none"
            placeholder="告诉 AI 助手：目的地、天数、预算和兴趣..."
          />
          <button type="submit" class="glass-btn-primary">AI 智能规划</button>
        </form>

        <div style="display: flex; gap: 10px; margin-top: 14px; flex-wrap: wrap">
          <button type="button" class="glass-btn-primary" @click="emit('navigate', 'explore')">
            进入 {{ city }} 漫游地图
          </button>
          <button type="button" class="glass-btn-secondary" @click="emit('navigate', 'partners')">
            寻找同频搭子
          </button>
          <button type="button" class="glass-btn-secondary" @click="emit('navigate', 'avatar')">
            定制 3D 立体形象
          </button>
        </div>
      </div>

      <div class="glass-panel" style="padding: 20px; display: flex; flex-direction: column; gap: 10px">
        <div style="display: flex; justify-content: space-between; align-items: center">
          <strong style="font-size: 15px">栖境专用旅行 Agent</strong>
          <span class="glass-tag green">真实 POI + 活动库</span>
        </div>
        <p style="font-size: 13px; color: var(--ink-secondary); margin: 0; line-height: 1.6">
          自动调用高德 POI 搜索、路线规划、实时天气，并匹配 CityMate 招募中的线下活动与同频伙伴。
        </p>
        <button
          type="button"
          class="glass-btn-secondary"
          style="justify-content: flex-start"
          @click="emit('launchAgent', '我准备在成都玩两天，预算800元，喜欢美食、动漫和摄影，希望行程不要太赶。', '成都')"
        >
          示例：成都2日 · 预算800 · 动漫美食摄影
        </button>
        <button
          type="button"
          class="glass-btn-secondary"
          style="justify-content: flex-start"
          @click="emit('launchAgent', '我准备周末去杭州玩1天，喜欢咖啡社交和日落摄影，想认识志同道合的朋友。', '杭州')"
        >
          示例：杭州周末 · 咖啡与西湖日落摄影
        </button>
      </div>
    </section>

    <!-- Hot Cities -->
    <div style="display: flex; justify-content: space-between; align-items: center; margin: 22px 0 12px">
      <h2 style="margin: 0; font-size: 19px; font-weight: 800">热门漫游城市</h2>
      <button type="button" class="glass-btn-secondary" @click="emit('navigate', 'explore')">打开全景地图</button>
    </div>
    <div class="glass-grid-4">
      <div
        v-for="c in HOT_CITIES"
        :key="c.name"
        class="glass-panel"
        style="padding: 16px; cursor: pointer; display: flex; flex-direction: column; gap: 8px"
        :style="city === c.name ? { borderColor: '#2563eb', background: 'rgba(239, 246, 255, 0.78)' } : {}"
        @click="
          emit('cityChange', c.name);
          emit('navigate', 'explore');
        "
      >
        <div style="display: flex; justify-content: space-between; align-items: center">
          <strong style="font-size: 16px">{{ c.name }}</strong>
          <span class="glass-tag blue">{{ c.tag }}</span>
        </div>
        <p style="margin: 0; font-size: 12.5px; color: var(--ink-secondary); line-height: 1.5">{{ c.desc }}</p>
      </div>
    </div>

    <!-- Hot Activities -->
    <div style="display: flex; justify-content: space-between; align-items: center; margin: 26px 0 12px">
      <h2 style="margin: 0; font-size: 19px; font-weight: 800">{{ city }} 热门活动组局</h2>
      <button type="button" class="glass-btn-secondary" @click="emit('navigate', 'explore')">在地图中查看</button>
    </div>
    <div class="glass-grid-3">
      <div v-for="act in activities" :key="act.id" class="glass-panel" style="padding: 18px; display: flex; flex-direction: column; gap: 10px">
        <div style="display: flex; justify-content: space-between; align-items: center">
          <span class="glass-tag blue">{{ act.category }}</span>
          <span v-if="act.isAd" class="glass-tag amber">商家合作</span>
          <span v-else class="glass-tag green">{{ act.memberCount }}/{{ act.capacity }} 人</span>
        </div>
        <strong style="font-size: 15.5px">{{ act.title }}</strong>
        <p style="margin: 0; font-size: 13px; color: var(--ink-secondary); line-height: 1.55">{{ act.description }}</p>
        <div style="font-size: 12px; color: var(--ink-muted)">
          {{ act.placeName }} · {{ act.startTime }} · 人均约 ¥{{ act.budgetPerPerson }}
        </div>
        <div style="display: flex; justify-content: space-between; align-items: center; margin-top: auto; padding-top: 6px">
          <div style="display: flex; align-items: center; gap: 8px">
            <AnimeAvatar :config="act.creatorAvatar" :size="28" />
            <span style="font-size: 12.5px; font-weight: 600">{{ act.creatorName.split('·')[0] }}</span>
          </div>
          <button
            type="button"
            :class="act.joinedByMe ? 'glass-btn-secondary' : 'glass-btn-primary'"
            @click="emit('openActivity', act.id)"
          >
            {{ act.joinedByMe ? '已报名' : '查看报名' }}
          </button>
        </div>
      </div>
    </div>

    <!-- Partners -->
    <div style="display: flex; justify-content: space-between; align-items: center; margin: 26px 0 12px">
      <h2 style="margin: 0; font-size: 19px; font-weight: 800">{{ city }} 推荐同频搭子</h2>
      <button type="button" class="glass-btn-secondary" @click="emit('navigate', 'partners')">查看更多匹配</button>
    </div>
    <div class="glass-grid-3">
      <div v-for="p in partners" :key="p.user.id" class="glass-panel" style="padding: 18px; display: flex; flex-direction: column; gap: 10px">
        <div style="display: flex; align-items: center; gap: 12px">
          <AnimeAvatar :config="p.user.avatarConfig" :size="50" />
          <div style="flex: 1">
            <div style="display: flex; justify-content: space-between; align-items: center">
              <strong style="font-size: 15px">{{ p.user.displayName }}</strong>
              <span class="glass-tag rose">同频 {{ p.score }}%</span>
            </div>
            <div style="font-size: 12px; color: var(--ink-muted); margin-top: 2px">
              常驻 {{ p.user.residentCity }} · {{ p.user.budgetPref }}
            </div>
          </div>
        </div>
        <p style="margin: 0; font-size: 13px; color: var(--ink-secondary)">{{ p.user.bio }}</p>
        <div style="display: flex; gap: 6px; flex-wrap: wrap">
          <span v-for="tag in p.user.interests" :key="tag" class="glass-tag">{{ tag }}</span>
        </div>
      </div>
    </div>

    <!-- Moments & Coupons -->
    <div class="glass-grid-2" style="margin-top: 26px">
      <div class="glass-panel" style="padding: 18px; display: flex; flex-direction: column; gap: 12px">
        <div style="display: flex; justify-content: space-between; align-items: center">
          <strong style="font-size: 16px">城市风物动态</strong>
          <button type="button" class="glass-btn-secondary" @click="emit('navigate', 'moments')">去广场</button>
        </div>
        <div v-for="post in posts" :key="post.id" style="padding: 10px; border-radius: 14px; background: rgba(255,255,255,0.5)">
          <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 6px">
            <AnimeAvatar :config="post.avatarConfig" :size="30" />
            <strong style="font-size: 13px">{{ post.nickname }}</strong>
            <span style="font-size: 11.5px; color: var(--ink-muted)">{{ post.city }} · {{ post.placeName }}</span>
          </div>
          <p style="margin: 0; font-size: 13px; line-height: 1.55">{{ post.content }}</p>
        </div>
      </div>

      <div class="glass-panel" style="padding: 18px; display: flex; flex-direction: column; gap: 12px">
        <div style="display: flex; justify-content: space-between; align-items: center">
          <strong style="font-size: 16px">合作空间与礼遇</strong>
          <span class="glass-tag amber">商家合作</span>
        </div>
        <div v-for="c in coupons" :key="c.id" style="padding: 12px; border-radius: 14px; background: rgba(255,255,255,0.5)">
          <div style="font-weight: 700; font-size: 14px">{{ c.store_name }}</div>
          <div style="font-size: 13px; color: var(--accent-sapphire); font-weight: 600; margin-top: 2px">
            {{ c.title }} · {{ c.discount_text }}
          </div>
          <div style="font-size: 11.5px; color: var(--ink-muted); margin-top: 2px">城市：{{ c.city }}</div>
        </div>
      </div>
    </div>
  </div>
</template>
