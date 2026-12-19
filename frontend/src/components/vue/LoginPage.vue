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
const showPassword = ref(false);
const displayName = ref('');
const defaultCity = ref('杭州');
const loading = ref(false);
const errorMsg = ref('');
const privacyAccepted = ref(false);

async function handleSubmit() {
  errorMsg.value = '';
  if (authMode.value === 'register' && !privacyAccepted.value) {
    errorMsg.value = '请先阅读并确认隐私说明';
    return;
  }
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
  <div class="cm-login-shell">
    <!-- Left: Cartographic Artwork + Glassmorphic Brand Overlay -->
    <section class="cm-login-visual" aria-label="栖境空间视觉">
      <img
        src="/cartographic-atlas.jpg"
        alt="城市空间等高线与水系探索插画"
        class="cm-login-bg-img"
      />
      <div class="cm-login-scrim" />

      <div class="cm-login-visual-content">
        <div class="glass-panel cm-login-brand-pill">
          <img src="/citymate-emblem.jpg" alt="栖境徽章" class="glass-emblem" style="width: 42px; height: 42px" />
          <div>
            <div style="font-size: 16.5px; font-weight: 800; color: #0f172a; letter-spacing: -0.01em">
              栖境 · CityMate
            </div>
            <div style="font-size: 11.5px; color: #475569">山海同频 · 遇城亦遇人</div>
          </div>
        </div>

        <div class="glass-panel-strong cm-login-hero-card">
          <span class="glass-tag blue">高德实时空间 × 3D 潮玩 IP × AI 旅行助手</span>
          <h2 style="font-size: 25px; line-height: 1.35; margin: 12px 0 10px; font-weight: 800; color: #0f172a">
            以地图为诗笺，在陌生的街角遇见同频的灵魂
          </h2>
          <p style="font-size: 13.5px; color: #475569; line-height: 1.65; margin: 0 0 14px">
            融合空间等高线美学与琉璃玻璃质感：实时高德 POI 洞察、3D 立体数字形象、同频搭子与破界全行业情报。
          </p>
          <div style="display: flex; gap: 8px; flex-wrap: wrap">
            <span class="glass-tag">3D 潮玩形象</span>
            <span class="glass-tag">AI 智能规划</span>
            <span class="glass-tag">破界全行业情报</span>
          </div>
        </div>
      </div>
    </section>

    <!-- Right: Centered Glassmorphic Auth Card -->
    <section class="cm-login-form-pane">
      <div class="glass-panel-strong cm-login-card">
        <header style="margin-bottom: 18px">
          <div style="font-size: 11px; font-weight: 700; letter-spacing: 0.1em; color: #2563eb; margin-bottom: 6px">
            SPATIAL PASSPORT · 空间通行证
          </div>
          <h1 style="font-size: 26px; font-weight: 800; margin: 0 0 6px; color: #0f172a">
            {{ authMode === 'login' ? '登录栖境' : '创建你的栖境通行证' }}
          </h1>
          <p style="font-size: 13px; color: #64748b; margin: 0; line-height: 1.5">
            {{
              authMode === 'login'
                ? '登录后即可同步专属 3D 形象、足迹行程与同频搭子。'
                : '注册即开启城市探索、AI 行程规划与破界情报库。'
            }}
          </p>
        </header>

        <div class="cm-login-tabs" role="tablist">
          <button
            type="button"
            class="cm-login-tab"
            :class="{ active: authMode === 'login' }"
            @click="authMode = 'login'"
          >
            登录账号
          </button>
          <button
            type="button"
            class="cm-login-tab"
            :class="{ active: authMode === 'register' }"
            @click="authMode = 'register'"
          >
            注册通行证
          </button>
        </div>

        <form style="display: flex; flex-direction: column; gap: 13px" @submit.prevent="handleSubmit">
          <label class="cm-field">
            <span>邮箱地址</span>
            <input v-model="email" class="glass-input" type="email" required placeholder="name@example.com" />
          </label>

          <label class="cm-field">
            <span>登录密码</span>
            <div style="position: relative; display: flex; align-items: center">
              <input
                v-model="password"
                class="glass-input"
                :type="showPassword ? 'text' : 'password'"
                required
                placeholder="至少 6 位字符"
                style="padding-right: 54px"
              />
              <button
                type="button"
                class="cm-pwd-toggle"
                @click="showPassword = !showPassword"
              >
                {{ showPassword ? '隐藏' : '显示' }}
              </button>
            </div>
          </label>

          <template v-if="authMode === 'register'">
            <div style="display: grid; grid-template-columns: 1fr 116px; gap: 10px">
              <label class="cm-field">
                <span>探索昵称</span>
                <input v-model="displayName" class="glass-input" required placeholder="如：云栖" />
              </label>
              <label class="cm-field">
                <span>常驻城市</span>
                <select v-model="defaultCity" class="glass-select">
                  <option value="杭州">杭州</option>
                  <option value="上海">上海</option>
                  <option value="成都">成都</option>
                  <option value="北京">北京</option>
                </select>
              </label>
            </div>
            <label style="display: flex; align-items: flex-start; gap: 8px; font-size: 12px; line-height: 1.5; color: #475569">
              <input v-model="privacyAccepted" type="checkbox" required style="margin-top: 2px" />
              <span>我已阅读并理解隐私说明，了解注册信息将用于账号、城市探索与行程服务。<a href="/privacy.html" target="_blank" rel="noopener noreferrer">查看隐私说明</a></span>
            </label>
          </template>

          <div v-if="errorMsg" style="color: #e11d48; font-size: 12.5px; font-weight: 600">
            {{ errorMsg }}
          </div>

          <button type="submit" class="glass-btn-primary" style="width: 100%; padding: 11px; font-size: 14px" :disabled="loading">
            {{ loading ? '正在验证...' : authMode === 'login' ? '进入栖境空间' : '完成注册并进入' }}
          </button>
        </form>

        <p style="font-size: 12px; line-height: 1.6; color: #475569">演示账号由体验者共用，请勿提交私人信息。访客问答不保存对话。<a href="/privacy.html" target="_blank" rel="noopener noreferrer">隐私与数据使用说明</a></p>
        <div class="cm-divider">
          <span>一键体验演示账号</span>
        </div>

        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 12px">
          <button type="button" class="cm-demo-btn" :disabled="loading" @click="handleDemo('explorer')">
            <span style="font-weight: 700; font-size: 13px; color: #0f172a">探索家 · 林栖</span>
            <span style="font-size: 11.5px; color: #64748b">杭州足迹与 3D 形象</span>
          </button>
          <button type="button" class="cm-demo-btn" :disabled="loading" @click="handleDemo('commercial')">
            <span style="font-weight: 700; font-size: 13px; color: #0f172a">策略师 · 周策</span>
            <span style="font-size: 11.5px; color: #64748b">商家台与选址洞察</span>
          </button>
        </div>

        <button type="button" class="glass-btn-secondary" style="width: 100%" @click="emit('guest')">
          暂不登录，以访客身份先逛逛
        </button>
      </div>
    </section>
  </div>
</template>

<style scoped>
.cm-login-shell {
  min-height: 100vh;
  display: grid;
  grid-template-columns: 1.15fr 0.85fr;
  background:
    radial-gradient(circle at 12% 14%, rgba(147, 197, 253, 0.38) 0%, transparent 42%),
    radial-gradient(circle at 86% 18%, rgba(253, 230, 138, 0.32) 0%, transparent 40%),
    linear-gradient(135deg, #eef4fb 0%, #f7f4ee 52%, #edf3f8 100%);
}

.cm-login-visual {
  position: relative;
  overflow: hidden;
  min-height: 100vh;
}

.cm-login-bg-img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.cm-login-scrim {
  position: absolute;
  inset: 0;
  background: linear-gradient(
    180deg,
    rgba(255, 255, 255, 0.16) 0%,
    rgba(15, 23, 42, 0.08) 55%,
    rgba(15, 23, 42, 0.24) 100%
  );
}

.cm-login-visual-content {
  position: relative;
  z-index: 2;
  height: 100%;
  padding: 32px;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
}

.cm-login-brand-pill {
  padding: 10px 16px;
  display: inline-flex;
  align-items: center;
  gap: 12px;
  align-self: flex-start;
  border-radius: 18px;
}

.cm-login-hero-card {
  padding: 24px 26px;
  max-width: 520px;
}

.cm-login-form-pane {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 32px 24px;
}

.cm-login-card {
  width: 100%;
  max-width: 430px;
  padding: 30px 32px;
}

.cm-login-tabs {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px;
  padding: 4px;
  border-radius: 14px;
  background: rgba(15, 23, 42, 0.06);
  margin-bottom: 18px;
}

.cm-login-tab {
  border: none;
  background: transparent;
  padding: 8px 12px;
  border-radius: 10px;
  font-size: 13px;
  font-weight: 600;
  color: #475569;
  cursor: pointer;
  transition: all 0.18s ease;
}

.cm-login-tab.active {
  background: #ffffff;
  color: #2563eb;
  box-shadow: 0 4px 12px rgba(15, 23, 42, 0.08);
}

.cm-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: 12.5px;
  font-weight: 600;
  color: #334155;
}

.cm-pwd-toggle {
  position: absolute;
  right: 10px;
  border: none;
  background: transparent;
  font-size: 12px;
  font-weight: 600;
  color: #2563eb;
  cursor: pointer;
}

.cm-divider {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 18px 0 12px;
  font-size: 12px;
  color: #64748b;
}

.cm-divider::before,
.cm-divider::after {
  content: '';
  flex: 1;
  height: 1px;
  background: rgba(15, 23, 42, 0.1);
}

.cm-demo-btn {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 3px;
  padding: 10px 12px;
  border-radius: 12px;
  border: 1px solid rgba(255, 255, 255, 0.85);
  background: rgba(255, 255, 255, 0.62);
  cursor: pointer;
  text-align: left;
  transition: all 0.16s ease;
}

.cm-demo-btn:hover {
  background: rgba(255, 255, 255, 0.92);
  border-color: rgba(37, 99, 235, 0.35);
}

@media (max-width: 900px) {
  .cm-login-shell {
    grid-template-columns: 1fr;
  }
  .cm-login-visual {
    display: none;
  }
}
</style>
