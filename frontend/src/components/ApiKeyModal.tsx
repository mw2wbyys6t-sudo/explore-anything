import React, { useState } from 'react';
import type { RuntimeConfigInfo } from '../types';
import { CloseIcon, KeyIcon } from './Icons';

interface ApiKeyModalProps {
  open: boolean;
  config: RuntimeConfigInfo | null;
  onClose: () => void;
  onSaveConfig: (payload: {
    amapWebKey?: string;
    amapJsKey?: string;
    amapJsSecret?: string;
    llmApiKey?: string;
    llmBaseUrl?: string;
    llmModel?: string;
    resetToDemo?: boolean;
  }) => Promise<void>;
}

export const ApiKeyModal: React.FC<ApiKeyModalProps> = ({ open, config, onClose, onSaveConfig }) => {
  const [amapWebKey, setAmapWebKey] = useState('');
  const [amapJsKey, setAmapJsKey] = useState('');
  const [amapJsSecret, setAmapJsSecret] = useState('');
  const [llmApiKey, setLlmApiKey] = useState('');
  const [llmBaseUrl, setLlmBaseUrl] = useState('https://api.openai.com/v1');
  const [llmModel, setLlmModel] = useState(config?.llmModel || 'gpt-4o-mini');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    try {
      await onSaveConfig({
        amapWebKey: amapWebKey.trim() || undefined,
        amapJsKey: amapJsKey.trim() || undefined,
        amapJsSecret: amapJsSecret.trim() || undefined,
        llmApiKey: llmApiKey.trim() || undefined,
        llmBaseUrl: llmBaseUrl.trim() || undefined,
        llmModel: llmModel.trim() || undefined,
      });
      setFeedback({ type: 'ok', text: '配置已生效！高德空间服务已接入。' });
      setTimeout(onClose, 700);
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : '校验失败，请检查 Key 是否为高德 Web服务 Key。',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetDemo = async () => {
    setSubmitting(true);
    setFeedback(null);
    try {
      await onSaveConfig({ resetToDemo: true });
      setFeedback({ type: 'ok', text: '已切回内置演示空间引擎。' });
      setTimeout(onClose, 500);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="高德开放平台与空间智能配置">
      <div className="modal-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <KeyIcon size={18} />
            <h2 style={{ margin: 0, fontSize: 16 }}>高德开放平台 & AI 引擎配置</h2>
          </div>
          <button type="button" className="drawer-collapse-btn" onClick={onClose}>
            <CloseIcon size={14} />
          </button>
        </div>

        <p style={{ margin: 0, fontSize: 12.5, lineHeight: 1.55, color: 'var(--ink-secondary)' }}>
          当前运行状态：
          <strong>{config?.mode === 'live' ? '高德开放平台实时服务' : '演示空间引擎（内置多城完整数据）'}</strong>
          。你可以前往{' '}
          <a href="https://lbs.amap.com/" target="_blank" rel="noreferrer" style={{ color: 'var(--accent-explorer)' }}>
            高德开放平台控制台
          </a>{' '}
          分别申请 <strong>Web服务 Key</strong>（用于 POI 2.0 探索与商业分析）与{' '}
          <strong>Web端 JS API Key + 安全密钥</strong>（安全密钥将经由后端 <code>/_AMapService</code> 代理注入，不会暴露给前端）。
        </p>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 11 }}>
          <label className="form-field">
            高德 Web服务 API Key（必填以开启真实 POI 搜索/路径规划）
            <input
              id="input-amap-web-key"
              type="password"
              className="form-input"
              value={amapWebKey}
              onChange={(e) => setAmapWebKey(e.target.value)}
              placeholder={config?.amapWebConfigured ? '已配置（如需更换请重新粘贴）' : '输入高德 Web服务 Key'}
            />
          </label>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <label className="form-field">
              高德 Web端 JS API Key（可选）
              <input
                id="input-amap-js-key"
                type="text"
                className="form-input"
                value={amapJsKey}
                onChange={(e) => setAmapJsKey(e.target.value)}
                placeholder={config?.amapJsConfigured ? '已配置' : '输入 JS API 2.0 Key'}
              />
            </label>
            <label className="form-field">
              JS API 安全密钥 jscode（可选）
              <input
                id="input-amap-js-secret"
                type="password"
                className="form-input"
                value={amapJsSecret}
                onChange={(e) => setAmapJsSecret(e.target.value)}
                placeholder={config?.useSecurityProxy ? '已托管于后端代理' : '输入安全密钥'}
              />
            </label>
          </div>

          <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: 10 }}>
            <div style={{ fontSize: 12.5, fontWeight: 700, marginBottom: 8 }}>
              可选：接入大模型 API 增强自然语言意图解析（不填则自动使用内置空间规则引擎）
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <label className="form-field">
                LLM API Key（OpenAI 兼容）
                <input
                  id="input-llm-key"
                  type="password"
                  className="form-input"
                  value={llmApiKey}
                  onChange={(e) => setLlmApiKey(e.target.value)}
                  placeholder="sk-..."
                />
              </label>
              <label className="form-field">
                模型名称
                <input
                  id="input-llm-model"
                  type="text"
                  className="form-input"
                  value={llmModel}
                  onChange={(e) => setLlmModel(e.target.value)}
                />
              </label>
            </div>
            <label className="form-field" style={{ marginTop: 8 }}>
              Base URL
              <input
                id="input-llm-base-url"
                type="text"
                className="form-input"
                value={llmBaseUrl}
                onChange={(e) => setLlmBaseUrl(e.target.value)}
              />
            </label>
          </div>

          {feedback && (
            <div
              style={{
                padding: '8px 10px',
                borderRadius: 8,
                fontSize: 12.5,
                background: feedback.type === 'ok' ? 'var(--accent-jade-soft)' : 'var(--accent-commercial-soft)',
                color: feedback.type === 'ok' ? 'var(--accent-jade)' : 'var(--accent-commercial)',
              }}
            >
              {feedback.text}
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, marginTop: 4 }}>
            <button
              type="button"
              className="btn-ghost"
              disabled={submitting}
              onClick={handleResetDemo}
            >
              切回演示模式
            </button>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" className="btn-ghost" onClick={onClose}>
                取消
              </button>
              <button id="btn-save-api-config" type="submit" className="btn-primary" disabled={submitting}>
                {submitting ? '校验并保存中…' : '校验并生效'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
