import { ref } from 'vue';

/** 全局轻提示：任何组件 import { toast } 即可调用，App.vue 负责渲染 */
export const toastState = ref<{ msg: string; tone: 'ok' | 'warn' } | null>(null);
let timer: ReturnType<typeof setTimeout> | undefined;
export function toast(msg: string, tone: 'ok' | 'warn' = 'ok') {
  toastState.value = { msg, tone };
  clearTimeout(timer);
  timer = setTimeout(() => (toastState.value = null), 2600);
}

/** 像人说话的相对时间：刚刚 / 12 分钟前 / 昨天傍晚 / 3 天前 */
export function relativeTime(iso: string | undefined | null): string {
  if (!iso) return '';
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return '';
  const diff = Math.max(0, Date.now() - t) / 60000;
  if (diff < 2) return '刚刚';
  if (diff < 60) return `${Math.round(diff)} 分钟前`;
  if (diff < 60 * 24) {
    const d = new Date(t);
    const sameDay = d.toDateString() === new Date().toDateString();
    if (sameDay) return `${Math.round(diff / 60)} 小时前`;
  }
  const d = new Date(t);
  const yesterday = new Date(Date.now() - 86400000).toDateString() === d.toDateString();
  const h = d.getHours();
  const part = h < 6 ? '凌晨' : h < 11 ? '上午' : h < 14 ? '中午' : h < 18 ? '下午' : h < 20 ? '傍晚' : '晚上';
  if (yesterday) return `昨天${part}`;
  const days = Math.round(diff / 1440);
  if (days < 7) return `${days} 天前`;
  return `${d.getMonth() + 1}月${d.getDate()}日`;
}

/** 根据当前时间给一句不端着的问候 */
export function greeting(city: string): string {
  const h = new Date().getHours();
  if (h < 6) return `这么晚还没睡？${city}的夜宵摊这会儿还亮着几盏。`;
  if (h < 10) return `早。${city}今天的早饭，想好去哪吃了吗？`;
  if (h < 14) return `中午好，${city}的写字楼正在往外涌人，避开饭点再出门会舒服些。`;
  if (h < 17) return `下午的光最适合散步，${city}这会儿很多巷子都安静。`;
  if (h < 20) return `快到傍晚了，${city}的日落大概还有一会儿，找个地方坐下吧。`;
  return `晚上好，${city}的夜生活才刚开始。`;
}

export function shortName(name: string | undefined | null): string {
  return String(name || '').split('·')[0].trim();
}

export function lsGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
export function lsSet(key: string, v: string) {
  try {
    localStorage.setItem(key, v);
  } catch {
    // 隐私模式下忽略
  }
}

export interface UserIntentProfile {
  identity: 'explorer' | 'opc' | 'merchant' | 'student';
  goal: 'places' | 'partners' | 'trips' | 'intel';
  pace: 'relaxed' | 'deep';
  budget: 'light' | 'comfort' | 'open';
  city: string;
}

const INTENT_KEY = 'citymate.intent_profile.v1';

export const IDENTITY_LABELS: Record<UserIntentProfile['identity'], string> = {
  explorer: '城市探索者 / 微旅行',
  opc: '独立开发者 / OPC',
  merchant: '本地主理人 / 商家',
  student: '高校学生 / 社团',
};

export const GOAL_LABELS: Record<UserIntentProfile['goal'], string> = {
  places: '发现好去处与探店',
  partners: '找同频搭子一起组局',
  trips: '用高德规划省心路线',
  intel: '蹲 AI 赛事与跨界机会',
};

function loadInitialIntent(): UserIntentProfile | null {
  try {
    const raw = lsGet(INTENT_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as UserIntentProfile;
  } catch {
    return null;
  }
}

export const userIntent = ref<UserIntentProfile | null>(loadInitialIntent());
export const intentModalOpen = ref(false);

export function saveUserIntent(profile: UserIntentProfile) {
  userIntent.value = profile;
  lsSet(INTENT_KEY, JSON.stringify(profile));
}
