<script setup lang="ts">
import { Motion } from 'motion-v';
import type { UserFullProfile } from '../../types';
import AnimeAvatar from './AnimeAvatar.vue';

export type CityMateRoute =
  | 'discover'
  | 'explore'
  | 'hub'
  | 'reasoning'
  | 'partners'
  | 'trips'
  | 'moments'
  | 'intel'
  | 'profile'
  | 'avatar'
  | 'merchant'
  | 'admin';

const props = defineProps<{
  route: CityMateRoute;
  city: string;
  user: UserFullProfile | null;
  unreadNotifs: number;
}>();

const emit = defineEmits<{
  (e: 'navigate', r: CityMateRoute): void;
  (e: 'cityChange', city: string): void;
  (e: 'openMessages'): void;
  (e: 'openNotifications'): void;
  (e: 'openLogin'): void;
  (e: 'logout'): void;
}>();

const CITIES = ['杭州', '上海', '成都', '北京', '广州', '深圳'];
const NAV_ITEMS: Array<{ id: CityMateRoute; label: string }> = [
  { id: 'discover', label: '拾光 · 首页' },
  { id: 'explore', label: '漫游 · 地图' },
  { id: 'hub', label: '灵枢 · 智汇' },
  { id: 'partners', label: '同频 · 搭子' },
  { id: 'moments', label: '风物 · 动态' },
];

function isNavActive(itemId: CityMateRoute): boolean {
  if (itemId === 'hub') {
    return props.route === 'hub' || props.route === 'reasoning' || props.route === 'trips' || props.route === 'intel';
  }
  return props.route === itemId;
}
</script>

<template>
  <header class="glass-header">
    <div class="glass-brand" @click="emit('navigate', 'discover')">
      <img src="/citymate-emblem.jpg" alt="栖境 CityMate 徽章" class="glass-emblem" />
      <div style="display: flex; flex-direction: column; line-height: 1.15">
        <span class="glass-brand-title">栖境 · CityMate</span>
        <span class="glass-brand-sub">山海同频 · 遇城亦遇人</span>
      </div>
    </div>

    <nav class="glass-nav" aria-label="主导航">
      <button
        v-for="item in NAV_ITEMS"
        :key="item.id"
        type="button"
        class="glass-nav-btn cm-motion-tab-btn"
        :class="{ active: isNavActive(item.id) }"
        @click="emit('navigate', item.id)"
      >
        <Motion
          v-if="isNavActive(item.id)"
          as="span"
          layout-id="header-active-pill"
          class="cm-motion-tab-bg-soft"
          :transition="{ type: 'spring', stiffness: 420, damping: 32 }"
        />
        <span style="position: relative; z-index: 1">{{ item.label }}</span>
      </button>
    </nav>

    <div class="glass-header-actions">
      <select
        class="glass-pill"
        :value="city"
        aria-label="切换城市"
        @change="emit('cityChange', ($event.target as HTMLSelectElement).value)"
      >
        <option v-for="c in CITIES" :key="c" :value="c">{{ c }}</option>
      </select>

      <template v-if="user">
        <button type="button" class="glass-pill" @click="emit('openMessages')">消息</button>
        <button type="button" class="glass-pill" @click="emit('openNotifications')">
          通知
          <span
            v-if="unreadNotifs > 0"
            style="width: 7px; height: 7px; border-radius: 50%; background: #e11d48"
          />
        </button>
        <button type="button" class="glass-pill" @click="emit('navigate', 'avatar')">
          3D 形象
        </button>
        <button
          v-if="user.role === 'commercial' || user.role === 'admin'"
          type="button"
          class="glass-pill"
          @click="emit('navigate', 'merchant')"
        >
          商家台
        </button>
        <button
          v-if="user.role === 'admin'"
          type="button"
          class="glass-pill"
          @click="emit('navigate', 'admin')"
        >
          后台
        </button>
        <button
          type="button"
          class="glass-pill"
          style="padding: 3px 10px 3px 4px"
          @click="emit('navigate', 'profile')"
        >
          <AnimeAvatar :config="user.avatarConfig" :size="26" />
          <span>{{ user.displayName.split('·')[0].trim() }}</span>
        </button>
        <button type="button" class="glass-btn-secondary" @click="emit('logout')">退出</button>
      </template>

      <button v-else type="button" class="glass-btn-primary" @click="emit('openLogin')">
        启程 · 登录
      </button>
    </div>
  </header>

  <nav class="cm-mobile-tabbar" aria-label="移动端底部导航">
    <button
      v-for="item in NAV_ITEMS"
      :key="'m-' + item.id"
      type="button"
      class="cm-mobile-tab-btn"
      :class="{ active: isNavActive(item.id) }"
      @click="emit('navigate', item.id)"
    >
      <span style="font-size: 11.5px; line-height: 1.1; white-space: nowrap">{{ item.label.split('·')[0].trim() }}</span>
      <span style="font-size: 9.5px; opacity: 0.78; white-space: nowrap">{{ item.label.split('·')[1]?.trim() }}</span>
    </button>
  </nav>
</template>
