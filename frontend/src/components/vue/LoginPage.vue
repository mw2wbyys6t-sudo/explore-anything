<script setup lang="ts">
import { ref } from 'vue';
import { api, setStoredToken } from '../../api/client';
import type { UserProfile } from '../../types';

const emit = defineEmits<{
  (e: 'authenticated', user: UserProfile, message: string): void;
  (e: 'guest'): void;
}>();

const authMode = ref<'login' | 'register'>('login');
const email = ref('');
const password = ref('');
const displayName = ref('');
const defaultCity = ref('杭州');
const loading = ref(false);
const errorMsg = ref('');

async function handleSubmit() {
  errorMsg.value = '';
  loading.value = true;
  try {
    const res =
      authMode.value === 'login'
        ? await api.authLogin({ email: email.value, password: password.value })
        : await api.authRegister({
            email: email.value,
            password: password.value,
            displayName: displayName.value || '城市漫游者',
            role: 'explorer',
            defaultCity: defaultCity.value,
          });
    setStoredToken(res.token);
    emit('authenticated', res.user, res.message);
  } catch (err) {
    errorMsg.value = err instanceof Error ? err.message : '认证失败';
  } finally {
    loading.value = false;
  }
}

async function handleDemo(role: 'explorer' | 'commercial') {
  errorMsg.value = '';
  loading.value = true;
  try {
    const res = await api.authDemo(role);
    setStoredToken(res.token);
    emit('authenticated', res.user, res.message);
  } catch (err) {
    errorMsg.value = err instanceof Error ? err.message : '演示登录失败';
  } finally {
    loading.value = false;
  }
}
</script>

<template>
  <div
    class="glass-app"
    style="min-height: 100vh; display: flex; align-items: center; justify-content: center; padding: 24px"
  >
    <div
      class="glass-panel-strong"
      style="max-width: 960px; width: 100%; display: grid; grid-template-columns: 1.05fr 1fr; overflow: hidden"
    >
      <!-- Left Artistic Showcase -->
      <div
        style="
          padding: 38px;
          background: linear-gradient(145deg, rgba(255, 255, 255, 0.55) 0%, rgba(219, 234, 254, 0.45) 100%);
          border-right: 1px solid rgba(255, 255, 255, 0.7);
          display: flex;
          flex-direction: column;
          justify-content: space-between;
          gap: 24px;
        "
      >
        <div style="display: flex; align-items: center; gap: 12px">
          <img src="/citymate-emblem.jpg" alt="栖境徽章" class="glass-emblem" style="width: 46px; height: 46px" />
          <div>
            <div style="font-size: 18px; font-weight: 800">栖境 · CityMate</div>
            <div style="font-size: 12px; color: var(--ink-muted)">山海同频 · 遇城亦遇人</div>
          </div>
        </div>

        <div>
          <span class="glass-tag blue">高德实时空间 × 3D 潮玩 IP × AI 旅行助手</span>
          <h1 style="font-size: 28px; line-height: 1.3; margin: 14px 0 12px; font-weight: 800">
            以地图为诗笺，在陌生的街角遇见同频的灵魂
          </h1>
          <p style="font-size: 13.5px; color: var(--ink-secondary); line-height: 1.7; margin: 0">
            融汇高德开放平台实时地理洞察、可定制 3D 立体数字形象与防幻觉 AI 行程编排，让每一次城市漫游都充满温度与秩序。
          </p>
        </div>

        <div style="display: flex; flex-direction: column; gap: 8px">
          <div style="font-size: 12px; color: var(--ink-muted); font-weight: 600">一键体验演示通行证</div>
          <div style="display: flex; gap: 10px; flex-wrap: wrap">
            <button type="button" class="glass-btn-secondary" :disabled="loading" @click="handleDemo('explorer')">
              探索家 · 林栖（杭州）
            </button>
            <button type="button" class="glass-btn-secondary" :disabled="loading" @click="handleDemo('commercial')">
              策略师 · 周策（商家台）
            </button>
          </div>
        </div>
      </div>

      <!-- Right Auth Form -->
      <div style="padding: 38px; display: flex; flex-direction: column; justify-content: center; gap: 16px">
        <div style="display: flex; gap: 8px">
          <button
            type="button"
            :class="authMode === 'login' ? 'glass-btn-primary' : 'glass-btn-secondary'"
            @click="authMode = 'login'"
          >
            登录通行证
          </button>
          <button
            type="button"
            :class="authMode === 'register' ? 'glass-btn-primary' : 'glass-btn-secondary'"
            @click="authMode = 'register'"
          >
            初遇注册
          </button>
        </div>

        <form style="display: flex; flex-direction: column; gap: 12px" @submit.prevent="handleSubmit">
          <input v-model="email" class="glass-input" type="email" required placeholder="邮箱地址" />
          <input v-model="password" class="glass-input" type="password" required placeholder="密码（至少 6 位）" />
          <template v-if="authMode === 'register'">
            <input v-model="displayName" class="glass-input" required placeholder="你的昵称（如：云栖）" />
            <select v-model="defaultCity" class="glass-select">
              <option value="杭州">杭州</option>
              <option value="上海">上海</option>
              <option value="成都">成都</option>
              <option value="北京">北京</option>
            </select>
          </template>
          <div v-if="errorMsg" style="color: var(--accent-rose); font-size: 12.5px; font-weight: 600">
            {{ errorMsg }}
          </div>
          <button type="submit" class="glass-btn-primary" :disabled="loading">
            {{ loading ? '验证中...' : authMode === 'login' ? '进入栖境' : '创建并启程' }}
          </button>
        </form>

        <button type="button" class="glass-btn-secondary" @click="emit('guest')">
          以访客身份先逛逛
        </button>
      </div>
    </div>
  </div>
</template>
