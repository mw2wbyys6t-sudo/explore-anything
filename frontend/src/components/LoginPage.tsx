import React, { useState } from 'react';
import { api, setStoredToken } from '../api/client';
import type { CityPreset, RuntimeConfigInfo, UserProfile } from '../types';
import {
  ArrowRightIcon,
  BriefcaseIcon,
  CompassIcon,
  EyeIcon,
  EyeOffIcon,
  LockIcon,
  MailIcon,
  RadarIcon,
  UserIcon,
} from './Icons';

interface LoginPageProps {
  config: RuntimeConfigInfo | null;
  cities: CityPreset[];
  onAuthenticated: (user: UserProfile, message: string) => void;
  onContinueAsGuest: () => void;
}

export const LoginPage: React.FC<LoginPageProps> = ({
  config,
  cities,
  onAuthenticated,
  onContinueAsGuest,
}) => {
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [showcaseLens, setShowcaseLens] = useState<'explorer' | 'commercial'>('explorer');

  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<'explorer' | 'commercial'>('explorer');
  const [defaultCity, setDefaultCity] = useState('杭州');
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);

    try {
      if (authMode === 'login') {
        const res = await api.authLogin({
          email: email.trim(),
          password,
          rememberMe,
        });
        setStoredToken(res.token);
        onAuthenticated(res.user, res.message);
      } else {
        const res = await api.authRegister({
          displayName: displayName.trim(),
          email: email.trim(),
          password,
          role,
          defaultCity,
        });
        setStoredToken(res.token);
        onAuthenticated(res.user, res.message);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '认证请求失败，请稍后重试');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDemoLogin = async (persona: 'explorer' | 'commercial') => {
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const res = await api.authDemo(persona);
      setStoredToken(res.token);
      onAuthenticated(res.user, res.message);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '演示账号登录失败');
    } finally {
      setSubmitting(false);
    }
  };

  const cityOptions = cities.length > 0 ? cities.map((c) => c.name) : ['杭州', '上海', '北京', '成都'];

  return (
    <div className="login-shell">
      {/* Left Editorial Cartographic Showcase */}
      <section className="login-showcase" aria-label="空间图谱能力导览">
        <div className="login-atlas-frame">
          <img
            src="/cartographic-atlas.jpg"
            alt="千舆觅境城市空间等高线与水系探索插画"
            className="login-atlas-img"
          />
          <div className="login-atlas-wash" />

          <div className="login-showcase-top">
            <div className="login-brand">
              <div className="login-brand-mark" aria-hidden="true">
                <CompassIcon size={20} />
              </div>
              <div>
                <div className="login-brand-name">CityMate · 城市同频</div>
                <div className="login-brand-sub">高德开放平台 · 空间探索与商业选址引擎</div>
              </div>
            </div>

            <div className="login-service-tag">
              <span className={`status-indicator ${config?.mode === 'live' ? 'live' : ''}`} />
              {config?.mode === 'live' ? '高德实时服务已连接' : '空间引擎已就绪'}
            </div>
          </div>

          <div className="login-field-note">
            <div className="field-note-tabs">
              <div className="field-note-switch" role="tablist" aria-label="双引擎场景预览">
                <button
                  id="btn-lens-explorer"
                  type="button"
                  role="tab"
                  aria-selected={showcaseLens === 'explorer'}
                  className={`field-lens-btn ${showcaseLens === 'explorer' ? 'active-explorer' : ''}`}
                  onClick={() => setShowcaseLens('explorer')}
                >
                  <RadarIcon size={13} /> 01 · 探索未知盲区
                </button>
                <button
                  id="btn-lens-commercial"
                  type="button"
                  role="tab"
                  aria-selected={showcaseLens === 'commercial'}
                  className={`field-lens-btn ${showcaseLens === 'commercial' ? 'active-commercial' : ''}`}
                  onClick={() => setShowcaseLens('commercial')}
                >
                  <BriefcaseIcon size={13} /> 02 · 商圈选址洞察
                </button>
              </div>
              <span className="field-coords">30°15&apos;53&quot;N · 120°09&apos;41&quot;E</span>
            </div>

            {showcaseLens === 'explorer' ? (
              <div>
                <h2 className="field-note-title">从模糊念头出发，点亮尚未涉足的城市领域</h2>
                <p className="field-note-desc">
                  输入“周末安静看书写代码的独立角落”或开启随机探索盲盒，系统自动比对你的历史足迹，优先从高德真实地理空间中浮现高口碑冷门去处与步行漫游路线。
                </p>
              </div>
            ) : (
              <div>
                <h2 className="field-note-title">把真实地理供给转化为分钟级商业选址决策</h2>
                <p className="field-note-desc">
                  围绕任意商圈或手绘多边形区域，实时测算同类竞品密度、连锁品牌占比、空白客单价区间与办公社区活力指数，一键存档并导出选址洞察简报。
                </p>
              </div>
            )}

            <div className="field-metrics-strip">
              <span className="field-metric-item">
                <strong>8</strong>大探索领域雷达
              </span>
              <span className="field-metric-item">
                <strong>GCJ-02</strong>精准路径与天气
              </span>
              <span className="field-metric-item">
                <strong>0–100</strong>商业机会量化分
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Right Authentication Form Stage */}
      <main className="login-stage" aria-label="用户登录与注册">
        <div className="login-form-box">
          <header>
            <div className="login-eyebrow">SPATIAL PASSPORT · 空间通行证</div>
            <h1 className="login-headline">
              {authMode === 'login' ? '登录 CityMate' : '创建你的 CityMate 通行证'}
            </h1>
            <p className="login-lead">
              {authMode === 'login'
                ? '同步你的个人探索足迹、未知领域盲区雷达与商圈选址报告。'
                : '定制专属空间角色，让未知领域推荐与商业洞察随每次探索持续进化。'}
            </p>
          </header>

          <div className="auth-mode-tabs" role="tablist" aria-label="登录或注册切换">
            <button
              id="tab-auth-login"
              type="button"
              role="tab"
              aria-selected={authMode === 'login'}
              className={`auth-mode-tab ${authMode === 'login' ? 'active' : ''}`}
              onClick={() => {
                setAuthMode('login');
                setErrorMsg(null);
              }}
            >
              账号登录
            </button>
            <button
              id="tab-auth-register"
              type="button"
              role="tab"
              aria-selected={authMode === 'register'}
              className={`auth-mode-tab ${authMode === 'register' ? 'active' : ''}`}
              onClick={() => {
                setAuthMode('register');
                setErrorMsg(null);
              }}
            >
              注册新账号
            </button>
          </div>

          <form className="auth-form" onSubmit={handleSubmit}>
            {authMode === 'register' && (
              <div style={{ display: 'grid', gridTemplateColumns: '1.45fr 0.85fr', gap: 10 }}>
                <div className="auth-field">
                  <label className="auth-label" htmlFor="input-auth-name">
                    <span>昵称 / 团队名称</span>
                  </label>
                  <div className="auth-input-wrap">
                    <span className="auth-input-icon">
                      <UserIcon size={15} />
                    </span>
                    <input
                      id="input-auth-name"
                      type="text"
                      className="auth-input"
                      required
                      minLength={2}
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="林栖 / 拓店组"
                    />
                  </div>
                </div>

                <div className="auth-field">
                  <label className="auth-label" htmlFor="select-auth-city">
                    <span>首发城市</span>
                  </label>
                  <select
                    id="select-auth-city"
                    className="form-input"
                    style={{ height: 40, borderRadius: 9 }}
                    value={defaultCity}
                    onChange={(e) => setDefaultCity(e.target.value)}
                  >
                    {cityOptions.map((cityName) => (
                      <option key={cityName} value={cityName}>
                        {cityName}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            <div className="auth-field">
              <label className="auth-label" htmlFor="input-auth-email">
                <span>电子邮箱</span>
              </label>
              <div className="auth-input-wrap">
                <span className="auth-input-icon">
                  <MailIcon size={15} />
                </span>
                <input
                  id="input-auth-email"
                  type="email"
                  className="auth-input"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                />
              </div>
            </div>

            <div className="auth-field">
              <label className="auth-label" htmlFor="input-auth-password">
                <span>登录密码</span>
                {authMode === 'register' && (
                  <span style={{ fontSize: 11, fontWeight: 400, color: 'var(--ink-tertiary)' }}>
                    至少 6 位字符
                  </span>
                )}
              </label>
              <div className="auth-input-wrap">
                <span className="auth-input-icon">
                  <LockIcon size={15} />
                </span>
                <input
                  id="input-auth-password"
                  type={showPassword ? 'text' : 'password'}
                  className="auth-input"
                  required
                  minLength={6}
                  autoComplete={authMode === 'login' ? 'current-password' : 'new-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={authMode === 'login' ? '输入登录密码' : '设置至少 6 位登录密码'}
                />
                <button
                  id="btn-toggle-password"
                  type="button"
                  className="auth-pwd-toggle"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? '隐藏密码' : '显示密码'}
                  title={showPassword ? '隐藏密码' : '显示密码'}
                >
                  {showPassword ? <EyeOffIcon size={15} /> : <EyeIcon size={15} />}
                </button>
              </div>
            </div>

            {authMode === 'register' && (
              <div className="auth-field">
                <span className="auth-label">默认工作台视角</span>
                <div className="persona-grid">
                  <button
                    id="role-option-explorer"
                    type="button"
                    className={`persona-option ${role === 'explorer' ? 'selected-explorer' : ''}`}
                    onClick={() => {
                      setRole('explorer');
                      setShowcaseLens('explorer');
                    }}
                  >
                    <span className="persona-option-title">
                      <RadarIcon size={13} /> 城市探索者
                    </span>
                    <span className="persona-option-desc">挖掘冷门空间、盲区雷达与漫游路线</span>
                  </button>
                  <button
                    id="role-option-commercial"
                    type="button"
                    className={`persona-option ${role === 'commercial' ? 'selected-commercial' : ''}`}
                    onClick={() => {
                      setRole('commercial');
                      setShowcaseLens('commercial');
                    }}
                  >
                    <span className="persona-option-title">
                      <BriefcaseIcon size={13} /> 商业选址顾问
                    </span>
                    <span className="persona-option-desc">评估商圈饱和度、价格带与推荐落位</span>
                  </button>
                </div>
              </div>
            )}

            {authMode === 'login' && (
              <div className="auth-row-between">
                <label className="auth-checkbox-label" htmlFor="checkbox-remember-me">
                  <input
                    id="checkbox-remember-me"
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                  />
                  <span>30 天内保持登录</span>
                </label>
                <button
                  type="button"
                  style={{
                    border: 'none',
                    background: 'transparent',
                    color: 'var(--accent-explorer)',
                    fontSize: 12,
                    fontWeight: 600,
                    padding: 0,
                  }}
                  onClick={() => {
                    setEmail('explorer@qianyu.map');
                    setPassword('Explore2026!');
                    setErrorMsg(null);
                  }}
                >
                  填入演示凭证
                </button>
              </div>
            )}

            {errorMsg && (
              <div id="auth-error-banner" className="auth-error-alert" role="alert">
                {errorMsg}
              </div>
            )}

            <button
              id="btn-auth-submit"
              type="submit"
              className="auth-submit-btn"
              disabled={submitting}
            >
              <span>
                {submitting
                  ? '正在验证通行证…'
                  : authMode === 'login'
                    ? '登录并进入地图工作台'
                    : '完成注册并开启探索'}
              </span>
              <ArrowRightIcon size={15} />
            </button>
          </form>

          <div className="auth-divider">或使用预置身份一键体验</div>

          <div className="demo-accounts-grid">
            <button
              id="btn-demo-explorer"
              type="button"
              className="demo-account-btn"
              disabled={submitting}
              onClick={() => handleDemoLogin('explorer')}
            >
              <span className="demo-account-title">
                <RadarIcon size={13} /> 探索家演示账号
              </span>
              <span className="demo-account-sub">林栖 · 已含杭州足迹样本</span>
            </button>

            <button
              id="btn-demo-commercial"
              type="button"
              className="demo-account-btn"
              disabled={submitting}
              onClick={() => handleDemoLogin('commercial')}
            >
              <span className="demo-account-title">
                <BriefcaseIcon size={13} /> 商业选址演示号
              </span>
              <span className="demo-account-sub">周策 · 直达选址机会评估</span>
            </button>
          </div>

          <button
            id="btn-guest-enter"
            type="button"
            className="guest-enter-btn"
            onClick={onContinueAsGuest}
          >
            <span>暂不登录，以访客身份浏览地图</span>
            <ArrowRightIcon size={13} />
          </button>
        </div>
      </main>
    </div>
  );
};
