<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { v1Api } from '../../api/v1';
import type { ActivityRecord, TripRecord, UserFullProfile } from '../../types';
import AnimeAvatar from './AnimeAvatar.vue';
import type { CityMateRoute } from './CityMateHeader.vue';

const props = defineProps<{
  tab: 'profile' | 'merchant' | 'admin';
  user: UserFullProfile;
}>();

const emit = defineEmits<{
  (e: 'userUpdated', u: UserFullProfile): void;
  (e: 'navigate', r: CityMateRoute): void;
  (e: 'openActivity', id: number): void;
  (e: 'openReport', keyword?: string): void;
}>();

const ALL_INTERESTS = ['摄影', '动漫', '美食', '咖啡社交', '看展', '运动', '旅游', '桌游', 'Citywalk'];
const CITIES = ['杭州', '上海', '成都', '北京', '广州', '深圳'];
const BASE_BUDGETS = ['200元以内', '500-1200元', '500-1500元', '1500元以上'];

// Profile form state
const bio = ref(props.user.bio);
const residentCity = ref(props.user.residentCity || '杭州');
const budgetPref = ref(props.user.budgetPref || '500-1500元');
const budgetOptions = computed(() =>
  budgetPref.value && !BASE_BUDGETS.includes(budgetPref.value)
    ? [budgetPref.value, ...BASE_BUDGETS]
    : BASE_BUDGETS
);
const showOnMap = ref(props.user.showOnMap !== false);
const interests = ref<string[]>([...(props.user.interests || [])]);

const activities = ref<ActivityRecord[]>([]);
const trips = ref<TripRecord[]>([]);
const vaultCount = ref(0);
const msg = ref('');
const msgTone = ref<'ok' | 'err'>('ok');
const loading = ref(false);
const saving = ref(false);

// Merchant state
const merchantInfo = ref<Record<string, unknown> | null>(null);
const merchantCoupons = ref<Array<{ id: number; title: string; discount_text: string; valid_until: string; claimed_count: number; total_count: number }>>([]);
const merchantActivities = ref<ActivityRecord[]>([]);
const merchantStats = ref<{ publishedActivities: number; totalSignups: number; couponClaims?: number; estimatedExposure: number } | null>(null);
const applyForm = ref({ merchantName: '', storeName: '', city: '杭州', address: '', category: '咖啡社交', contact: '' });
const couponForm = ref({ title: '', discountText: '满50减15', totalCount: 100 });

// Admin state
const adminStats = ref<Record<string, number> | null>(null);
const adminUsers = ref<Array<{ id: number; email: string; display_name: string; role: string; default_city: string; status: string }>>([]);
const adminMerchants = ref<Array<{ id: number; merchant_name: string; store_name: string; city: string; status: string }>>([]);
const adminReports = ref<Array<{ id: number; target_type: string; target_id: number; reason: string; status: string }>>([]);

function setFeedback(text: string, tone: 'ok' | 'err' = 'ok') {
  msg.value = text;
  msgTone.value = tone;
}

function toggleInterest(tag: string) {
  if (interests.value.includes(tag)) {
    interests.value = interests.value.filter((t) => t !== tag);
  } else {
    interests.value.push(tag);
  }
}

async function loadTabData() {
  loading.value = true;
  msg.value = '';
  try {
    if (props.tab === 'profile') {
      const [a, t, v] = await Promise.all([
        v1Api.listActivities(),
        v1Api.listTrips(),
        v1Api.listIntelVault().catch(() => ({ ids: [] as number[] })),
      ]);
      activities.value = a.activities.filter((x) => x.creatorId === props.user.id || x.joinedByMe);
      trips.value = t.trips;
      vaultCount.value = v.ids.length;
    } else if (props.tab === 'merchant') {
      const [me, s] = await Promise.all([
        v1Api.getMerchantMe(),
        v1Api.getMerchantStats().catch(() => ({ stats: { publishedActivities: 0, totalSignups: 0, estimatedExposure: 0 } })),
      ]);
      merchantInfo.value = me.merchant;
      merchantCoupons.value = me.coupons || [];
      merchantActivities.value = me.activities || [];
      merchantStats.value = s.stats;
    } else if (props.tab === 'admin') {
      const [o, u, m, r] = await Promise.all([
        v1Api.getAdminOverview(),
        v1Api.getAdminUsers(),
        v1Api.getAdminMerchants(),
        v1Api.getAdminReports(),
      ]);
      adminStats.value = o.stats;
      adminUsers.value = u.users;
      adminMerchants.value = m.merchants;
      adminReports.value = r.reports;
    }
  } catch (err) {
    setFeedback(err instanceof Error ? err.message : '页面数据加载失败', 'err');
  } finally {
    loading.value = false;
  }
}

watch(() => [props.tab, props.user.id], loadTabData, { immediate: true });
watch(() => props.user, (u) => {
  bio.value = u.bio;
  residentCity.value = u.residentCity || '杭州';
  budgetPref.value = u.budgetPref || '500-1500元';
  showOnMap.value = u.showOnMap !== false;
  interests.value = [...(u.interests || [])];
});

async function saveProfile() {
  if (saving.value) return;
  saving.value = true;
  try {
    const res = await v1Api.updateMe({
      bio: bio.value,
      residentCity: residentCity.value,
      budgetPref: budgetPref.value,
      interests: interests.value,
      showOnMap: showOnMap.value,
    });
    emit('userUpdated', res.user);
    setFeedback('个人资料与隐私设置已同步保存');
  } catch (err) {
    setFeedback(err instanceof Error ? err.message : '个人资料保存失败', 'err');
  } finally {
    saving.value = false;
  }
}

async function submitMerchantApply() {
  if (!applyForm.value.merchantName.trim() || !applyForm.value.storeName.trim()) {
    setFeedback('请填写商家名称和门店名称', 'err');
    return;
  }
  try {
    await v1Api.applyMerchant({ ...applyForm.value });
    setFeedback('入驻申请已提交，等待管理员审核');
    await loadTabData();
  } catch (err) {
    setFeedback(err instanceof Error ? err.message : '入驻申请失败', 'err');
  }
}

async function createCoupon() {
  if (!couponForm.value.title.trim()) {
    setFeedback('请填写优惠券标题', 'err');
    return;
  }
  try {
    await v1Api.createMerchantCoupon({ ...couponForm.value });
    couponForm.value = { title: '', discountText: '满50减15', totalCount: 100 };
    setFeedback('优惠券已发布，已同步至首页推广位');
    await loadTabData();
  } catch (err) {
    setFeedback(err instanceof Error ? err.message : '发布优惠券失败', 'err');
  }
}

async function reviewMerchant(id: number, status: 'approved' | 'rejected') {
  try {
    await v1Api.reviewMerchant(id, status);
    setFeedback(status === 'approved' ? '已审核通过该商家' : '已驳回该商家申请');
    await loadTabData();
  } catch (err) {
    setFeedback(err instanceof Error ? err.message : '审核操作失败', 'err');
  }
}

async function resolveReport(id: number) {
  try {
    await v1Api.resolveReport(id, 'resolved');
    setFeedback('举报已标记为已处理');
    await loadTabData();
  } catch (err) {
    setFeedback(err instanceof Error ? err.message : '处理失败', 'err');
  }
}
</script>

<template>
  <div class="glass-container">
    <p v-if="loading" role="status" class="cm-note-meta">正在加载页面数据…</p>
    <div
      v-if="msg"
      role="status"
      class="glass-panel"
      :style="{ color: msgTone === 'err' ? '#be123c' : '#047857' }"
      style="padding: 10px 14px; margin-bottom: 14px; font-weight: 600; font-size: 13px"
    >
      {{ msg }}
    </div>

    <!-- Personal Center -->
    <template v-if="tab === 'profile'">
      <div class="glass-panel-strong" style="padding: 22px; display: flex; align-items: center; gap: 20px; flex-wrap: wrap; margin-bottom: 20px">
        <div style="border-radius: 50%; padding: 4px; background: rgba(255,255,255,0.9); box-shadow: 0 12px 30px rgba(37,99,235,0.16)">
          <AnimeAvatar :config="user.avatarConfig" :size="96" />
        </div>
        <div style="flex: 1; min-width: 220px">
          <h2 style="margin: 0; font-size: 22px">{{ user.displayName }}</h2>
          <div style="font-size: 13px; color: var(--ink-muted); margin-top: 4px">
            {{ user.email }} · 常驻 {{ user.residentCity }} · 预算 {{ user.budgetPref }}
          </div>
          <div style="display: flex; gap: 6px; flex-wrap: wrap; margin-top: 8px">
            <span v-for="tag in interests" :key="tag" class="glass-tag blue">{{ tag }}</span>
            <span class="glass-tag" :class="showOnMap ? 'green' : 'amber'">{{ showOnMap ? '已在雷达/地图公开' : '位置已隐身' }}</span>
          </div>
        </div>
        <div style="display: flex; gap: 8px; flex-wrap: wrap">
          <button type="button" class="glass-btn-primary" @click="emit('navigate', 'avatar')">3D 形象工作室</button>
          <button type="button" class="glass-btn-secondary" @click="emit('navigate', 'intel')">我的收容箱 ({{ vaultCount }})</button>
          <button type="button" class="glass-btn-secondary" @click="emit('navigate', 'merchant')">商家工作台</button>
        </div>
      </div>

      <div class="glass-grid-2">
        <div class="glass-panel" style="padding: 18px; display: flex; flex-direction: column; gap: 12px">
          <strong style="font-size: 15px">资料、兴趣与隐私设置</strong>
          <textarea v-model="bio" class="glass-textarea" rows="3" aria-label="个人简介" placeholder="介绍一下你自己、平时的玩法或常逛的地方..." />
          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px">
            <label style="display: flex; flex-direction: column; gap: 4px; font-size: 12px; color: var(--ink-muted)">
              常驻城市
              <select v-model="residentCity" class="glass-select">
                <option v-for="c in CITIES" :key="c" :value="c">{{ c }}</option>
              </select>
            </label>
            <label style="display: flex; flex-direction: column; gap: 4px; font-size: 12px; color: var(--ink-muted)">
              预算偏好
              <select v-model="budgetPref" class="glass-select">
                <option v-for="b in budgetOptions" :key="b" :value="b">{{ b }}</option>
              </select>
            </label>
          </div>
          <div>
            <div style="font-size: 12px; color: var(--ink-muted); margin-bottom: 6px">兴趣标签（用于搭子匹配与推荐排序）</div>
            <div style="display: flex; gap: 6px; flex-wrap: wrap">
              <button
                v-for="tag in ALL_INTERESTS"
                :key="tag"
                type="button"
                class="glass-pill"
                :style="interests.includes(tag) ? { background: 'var(--accent-sapphire)', color: '#fff', borderColor: 'transparent' } : {}"
                style="font-size: 12px; padding: 4px 10px"
                @click="toggleInterest(tag)"
              >
                {{ tag }}
              </button>
            </div>
          </div>
          <label style="display: flex; align-items: center; gap: 8px; font-size: 13px; cursor: pointer">
            <input v-model="showOnMap" type="checkbox" />
            允许在地图与附近雷达上展示模糊位置（不泄露精确坐标）
          </label>
          <button type="button" class="glass-btn-primary" :disabled="saving" @click="saveProfile">
            {{ saving ? '保存中…' : '保存全部设置' }}
          </button>
        </div>

        <div class="glass-panel" style="padding: 18px; display: flex; flex-direction: column; gap: 10px">
          <div style="display: flex; justify-content: space-between; align-items: center">
            <strong style="font-size: 15px">我的活动与行程（{{ activities.length }} 场活动 · {{ trips.length }} 个行程）</strong>
            <button type="button" class="glass-pill" style="font-size: 11.5px" @click="emit('navigate', 'trips')">管理行程</button>
          </div>
          <div v-if="!activities.length && !trips.length" class="cm-note-meta">还没有报名活动或保存行程，去地图或规划页看看吧。</div>
          <button
            v-for="a in activities"
            :key="'a-' + a.id"
            type="button"
            class="glass-panel"
            style="padding: 9px 12px; text-align: left; cursor: pointer; display: flex; justify-content: space-between; align-items: center"
            @click="emit('openActivity', a.id)"
          >
            <span style="font-size: 13px; font-weight: 600">{{ a.title }}</span>
            <span class="glass-tag blue">{{ a.city }}</span>
          </button>
          <button
            v-for="t in trips"
            :key="'t-' + t.id"
            type="button"
            style="padding: 9px 12px; border-radius: 10px; border: none; background: rgba(219,234,254,0.65); text-align: left; cursor: pointer; display: flex; justify-content: space-between; align-items: center"
            @click="emit('navigate', 'trips')"
          >
            <span style="font-size: 13px; font-weight: 600">{{ t.title }}</span>
            <span class="cm-note-meta">{{ t.stops.length }} 个站点</span>
          </button>
        </div>
      </div>
    </template>

    <!-- Merchant Workbench -->
    <template v-else-if="tab === 'merchant'">
      <div style="display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap; margin-bottom: 14px">
        <div style="display: flex; align-items: center; gap: 10px">
          <h2 style="margin: 0">商家工作台</h2>
          <button type="button" class="glass-btn-secondary" style="font-size: 12px; padding: 5px 10px" @click="emit('navigate', 'profile')">返回个人中心</button>
        </div>
        <button type="button" class="glass-btn-primary" @click="emit('openReport', '咖啡')">
          打开商业分析与 ROI 测算报告
        </button>
      </div>

      <div v-if="merchantStats" class="glass-grid-4" style="margin-bottom: 18px">
        <div class="glass-panel" style="padding: 18px"><span class="cm-note-meta">已发布活动</span><strong style="display:block;font-size:26px">{{ merchantStats.publishedActivities }}</strong></div>
        <div class="glass-panel" style="padding: 18px"><span class="cm-note-meta">累计报名人次</span><strong style="display:block;font-size:26px">{{ merchantStats.totalSignups }}</strong></div>
        <div class="glass-panel" style="padding: 18px"><span class="cm-note-meta">优惠券领取数</span><strong style="display:block;font-size:26px;color:#059669">{{ merchantStats.couponClaims ?? 0 }}</strong></div>
        <div class="glass-panel" style="padding: 18px"><span class="cm-note-meta">地图预估曝光</span><strong style="display:block;font-size:26px">{{ merchantStats.estimatedExposure }}</strong></div>
      </div>

      <div v-if="!merchantInfo" class="glass-panel" style="padding: 20px; max-width: 680px; display: flex; flex-direction: column; gap: 12px">
        <strong style="font-size: 16px">提交门店入驻申请</strong>
        <p style="margin: 0; font-size: 13px; color: var(--ink-secondary)">入驻后可在地图上展示认证门店、发布主题活动并发放优惠券吸引附近探索者。</p>
        <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 10px">
          <input v-model="applyForm.merchantName" class="glass-input" placeholder="商家主体名称" />
          <input v-model="applyForm.storeName" class="glass-input" placeholder="门店名称" />
          <select v-model="applyForm.city" class="glass-select">
            <option v-for="c in CITIES" :key="c" :value="c">{{ c }}</option>
          </select>
          <input v-model="applyForm.address" class="glass-input" placeholder="门店详细地址" />
          <input v-model="applyForm.category" class="glass-input" placeholder="经营类目（如咖啡社交）" />
          <input v-model="applyForm.contact" class="glass-input" placeholder="联系方式" />
        </div>
        <button type="button" class="glass-btn-primary" style="align-self: flex-start" @click="submitMerchantApply">提交入驻申请</button>
      </div>

      <div v-else class="glass-grid-2">
        <div class="glass-panel" style="padding: 18px; display: flex; flex-direction: column; gap: 10px">
          <div style="display: flex; justify-content: space-between; align-items: center">
            <strong style="font-size: 15px">{{ merchantInfo.store_name }}</strong>
            <span class="glass-tag" :class="merchantInfo.status === 'approved' ? 'green' : 'amber'">{{ merchantInfo.status === 'approved' ? '已认证' : merchantInfo.status }}</span>
          </div>
          <div class="cm-note-meta">{{ merchantInfo.city }} · {{ merchantInfo.address }} · {{ merchantInfo.category }}</div>
          <div style="font-size: 13px; font-weight: 700; margin-top: 8px">发布新优惠券</div>
          <form style="display: grid; gap: 8px" @submit.prevent="createCoupon">
            <input v-model="couponForm.title" class="glass-input" placeholder="券名称，如：周末手冲第二杯半价" />
            <div style="display: flex; gap: 8px">
              <input v-model="couponForm.discountText" class="glass-input" placeholder="满50减15" />
              <input v-model.number="couponForm.totalCount" class="glass-input" type="number" min="1" placeholder="发行数量" style="width: 110px" />
            </div>
            <button type="submit" class="glass-btn-primary" style="align-self: flex-start">立即发布优惠券</button>
          </form>
        </div>

        <div class="glass-panel" style="padding: 18px; display: flex; flex-direction: column; gap: 8px">
          <strong style="font-size: 15px">已发布优惠券 ({{ merchantCoupons.length }})</strong>
          <div v-if="!merchantCoupons.length" class="cm-note-meta">暂未发布优惠券。</div>
          <div v-for="c in merchantCoupons" :key="c.id" style="padding: 9px 12px; border-radius: 10px; background: rgba(255,255,255,0.62); font-size: 13px">
            <strong>{{ c.title }}</strong> · {{ c.discount_text }}
            <div class="cm-note-meta">已领 {{ c.claimed_count }}/{{ c.total_count }} · 有效至 {{ c.valid_until }}</div>
          </div>
          <strong style="font-size: 15px; margin-top: 8px">商家活动 ({{ merchantActivities.length }})</strong>
          <div v-for="a in merchantActivities" :key="a.id" style="padding: 8px 10px; border-radius: 10px; background: rgba(239,246,255,0.7); font-size: 12.5px">
            {{ a.title }} · {{ a.memberCount }}/{{ a.capacity }} 人
          </div>
        </div>
      </div>
    </template>

    <!-- Admin Dashboard -->
    <template v-else>
      <h2 style="margin: 0 0 14px">平台管理后台</h2>
      <div v-if="adminStats" class="glass-grid-4" style="margin-bottom: 18px">
        <div class="glass-panel" style="padding: 18px"><span class="cm-note-meta">注册用户</span><strong style="display:block;font-size:24px">{{ adminStats.userCount }}</strong></div>
        <div class="glass-panel" style="padding: 18px"><span class="cm-note-meta">活动总数</span><strong style="display:block;font-size:24px">{{ adminStats.actCount }}</strong></div>
        <div class="glass-panel" style="padding: 18px"><span class="cm-note-meta">旅行计划</span><strong style="display:block;font-size:24px">{{ adminStats.tripCount }}</strong></div>
        <div class="glass-panel" style="padding: 18px"><span class="cm-note-meta">待处理举报</span><strong style="display:block;font-size:24px">{{ adminStats.pendingReports }}</strong></div>
      </div>

      <div class="glass-grid-2">
        <div class="glass-panel" style="padding: 16px; display: flex; flex-direction: column; gap: 8px">
          <strong>商家入驻审核 ({{ adminMerchants.length }})</strong>
          <div v-if="!adminMerchants.length" class="cm-note-meta">暂无商家申请。</div>
          <div v-for="m in adminMerchants" :key="m.id" style="padding: 9px 10px; border-radius: 10px; background: rgba(255,255,255,0.62); display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap">
            <div style="font-size: 12.5px">
              <strong>{{ m.store_name }}</strong>（{{ m.city }}）
              <span class="glass-tag" style="margin-left: 6px">{{ m.status }}</span>
            </div>
            <div v-if="m.status === 'pending'" style="display: flex; gap: 6px">
              <button type="button" class="glass-btn-primary" style="padding: 4px 9px; font-size: 11.5px" @click="reviewMerchant(m.id, 'approved')">通过</button>
              <button type="button" class="glass-btn-secondary" style="padding: 4px 9px; font-size: 11.5px" @click="reviewMerchant(m.id, 'rejected')">驳回</button>
            </div>
          </div>
        </div>

        <div class="glass-panel" style="padding: 16px; display: flex; flex-direction: column; gap: 8px">
          <strong>举报处理 ({{ adminReports.length }})</strong>
          <div v-if="!adminReports.length" class="cm-note-meta">暂无举报记录。</div>
          <div v-for="r in adminReports" :key="r.id" style="padding: 9px 10px; border-radius: 10px; background: rgba(255,255,255,0.62); display: flex; justify-content: space-between; align-items: center; gap: 8px">
            <div style="font-size: 12.5px">
              <strong>{{ r.target_type }} #{{ r.target_id }}</strong>：{{ r.reason }}
              <span class="glass-tag" style="margin-left: 6px">{{ r.status }}</span>
            </div>
            <button v-if="r.status === 'pending'" type="button" class="glass-btn-secondary" style="padding: 4px 9px; font-size: 11.5px" @click="resolveReport(r.id)">标记已处理</button>
          </div>
        </div>
      </div>

      <div class="glass-panel" style="padding: 16px; margin-top: 16px">
        <strong>用户列表 ({{ adminUsers.length }})</strong>
        <div style="display: grid; gap: 6px; margin-top: 8px; max-height: 220px; overflow-y: auto">
          <div v-for="u in adminUsers" :key="u.id" style="padding: 6px 10px; border-radius: 8px; background: rgba(255,255,255,0.58); font-size: 12.5px; display: flex; justify-content: space-between; gap: 8px">
            <span><strong>{{ u.display_name }}</strong> · {{ u.email }}</span>
            <span class="glass-tag blue">{{ u.role }} · {{ u.default_city }}</span>
          </div>
        </div>
      </div>
    </template>
  </div>
</template>
