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
  <div class="login-shell">
    <!-- Left: Classic Cartographic Artwork + Glassmorphic Brand Overlay -->
    <section class="login-visual-pane" aria-label="栖境空间视觉">
      <img
        src="/cartographic-atlas.jpg"
        alt="城市空间等高线与水系探索插画"
        class="login-atlas-img"
      />
      <div class="login-visual-overlay">
        <div
          class="glass-panel"
          style="padding: 12px 16px; display: inline-flex; align-items: center; gap: 12px; align-self: flex-start"
        >
          <img src="/citymate-emblem.jpg" alt="栖境徽章" class="glass-emblem" style="width: 40px; height: 40px" />
          <div>
            <div style="font-size: 16px; font-weight: 800; color: #0f172a">栖境 · CityMate</div>
            <div style="font-size: 11.5px; color: #475569">山海同频 · 遇城亦遇人</div>
          </div>
        </div>

        <div class="glass-panel-strong" style="padding: 24px; margin-top: auto">
          <span class="glass-tag blue">高德实时空间 × 3D 潮玩 IP × AI 旅行助手</span>
          <h2 style="font-size: 24px; line-height: 1.35; margin: 12px 0 10px; font-weight: 800; color: #0f172a">
            以地图为诗笺，在陌生的街角遇见同频的灵魂
          </h2>
          <p style="font-size: 13px; color: #475569; line-height: 1.65; margin: 0">
            融合老版空间等高线美学与全新琉璃玻璃质感：实时高德 POI 洞察、3D 立体数字形象、同频搭子与破界 AI 情报局。
          </p>
        </div>
      </div>
    </section>

    <!-- Right: Glassmorphic Auth Form -->
    <section class="login-form-pane" style="background: rgba(255, 255, 255, 0.78); backdrop-filter: blur(22px)">
      <div class="login-form-box">
        <header>
          <div class="login-eyebrow">SPATIAL PASSPORT · 空间通行证</div>
          <h1 class="login-headline">
            {{ authMode === 'login' ? '登录栖境' : '创建你的栖境通行证' }}
          </h1>
          <p class="login-lead">
            {{
              authMode === 'login'
                ? '登录后即可同步专属 3D 形象、足迹行程与同频搭子。'
                : '注册即开启城市探索、AI 行程规划与 OPC 情报库。'
            }}
          </p>
        </header>

        <div style="display: flex; gap: 8px; padding: 4px; border-radius: 14px; background: rgba(15, 23, 42, 0.06)">
          <button
            type="button"
            :class="authMode === 'login' ? 'glass-btn-primary' : 'glass-btn-secondary'"
            style="flex: 1"
            @click="authMode = 'login'"
          >
            登录账号
          </button>
          <button
            type="button"
            :class="authMode === 'register' ? 'glass-btn-primary' : 'glass-btn-secondary'"
            style="flex: 1"
            @click="authMode = 'register'"
          >
            注册通行证
          </button>
        </div>

        <form class="login-form" @submit.prevent="handleSubmit">
          <label class="login-field">
            <span>邮箱地址</span>
            <input v-model="email" class="glass-input" type="email" required placeholder="name@example.com" />
          </label>

          <label class="login-field">
            <span>登录密码</span>
            <input v-model="password" class="glass-input" type="password" required placeholder="至少 6 位字符" />
          </label>

          <template v-if="authMode === 'register'">
            <div style="display: grid; grid-template-columns: 1fr 120px; gap: 10px">
              <label class="login-field">
                <span>探索昵称</span>
                <input v-model="displayName" class="glass-input" required placeholder="如：云栖" />
              </label>
              <label class="login-field">
                <span>常驻城市</span>
                <select v-model="defaultCity" class="glass-select">
                  <option value="杭州">杭州</option>
                  <option value="上海">上海</option>
                  <option value="成都">成都</option>
                  <option value="北京">北京</option>
                </select>
              </label>
            </div>
          </template>

          <div v-if="errorMsg" class="login-error">{{ errorMsg }}</div>

          <button type="submit" class="glass-btn-primary" style="width: 100%; padding: 11px" :disabled="loading">
            {{ loading ? '正在验证...' : authMode === 'login' ? '进入栖境空间' : '完成注册并进入' }}
          </button>
        </form>

        <div class="login-divider">
          <span>一键体验演示账号</span>
        </div>

        <div class="demo-accounts-grid">
          <button type="button" class="glass-btn-secondary" style="flex-direction: column; align-items: flex-start; padding: 10px 12px" :disabled="loading" @click="handleDemo('explorer')">
            <span style="font-weight: 700; font-size: 13px">探索家 · 林栖</span>
            <span style="font-size: 11.5px; color: var(--ink-muted)">杭州足迹与 3D 形象</span>
          </button>
          <button type="button" class="glass-btn-secondary" style="flex-direction: column; align-items: flex-start; padding: 10px 12px" :disabled="loading" @click="handleDemo('commercial')">
            <span style="font-weight: 700; font-size: 13px">策略师 · 周策</span>
            <span style="font-size: 11.5px; color: var(--ink-muted)">商家台与选址洞察</span>
          </button>
        </div>

        <button type="button" class="glass-btn-secondary" style="width: 100%" @click="emit('guest')">
          暂不登录，以访客身份先逛逛
        </button>
      </div>
    </section>
  </div>
</template>
