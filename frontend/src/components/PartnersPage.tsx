import React, { useEffect, useState } from 'react';
import { v1Api } from '../api/v1';
import type { PartnerRecommendation } from '../types';
import { AnimeAvatar } from './AnimeAvatar';

interface PartnersPageProps {
  city: string;
  onOpenChat: (conversationId?: number) => void;
  requireLogin: () => boolean;
}

const INTEREST_FILTERS = ['全部', '摄影', '动漫', '美食', '咖啡社交', '看展', '运动', '旅游'];

export const PartnersPage: React.FC<PartnersPageProps> = ({ city, onOpenChat, requireLogin }) => {
  const [filterCity, setFilterCity] = useState(city);
  const [interest, setInterest] = useState('全部');
  const [items, setItems] = useState<PartnerRecommendation[]>([]);
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const res = await v1Api.getMatchingRecommendations({
        city: filterCity === '全部' ? undefined : filterCity,
        interest: interest === '全部' ? undefined : interest,
      });
      setItems(res.recommendations);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setFilterCity(city);
  }, [city]);

  useEffect(() => {
    void load();
  }, [filterCity, interest]);

  const handleApply = async (targetUserId: number, name: string) => {
    if (!requireLogin()) return;
    try {
      const res = await v1Api.sendPartnerRequest(
        targetUserId,
        `你好 ${name.split('·')[0].trim()}，看到我们在 CityMate 的兴趣很同频，想约一起城市探索！`
      );
      setToast(`已向 ${name.split('·')[0].trim()} 发送同行申请，并开启私信会话`);
      await load();
      onOpenChat(res.conversationId);
    } catch (err) {
      setToast(err instanceof Error ? err.message : '申请失败');
    }
  };

  return (
    <div className="cm-page-container">
      <div className="cm-section-head" style={{ marginTop: 0 }}>
        <div>
          <h2 style={{ fontSize: 22 }}>找搭子 · 智能同频匹配</h2>
          <p style={{ margin: '4px 0 0', fontSize: 13, color: '#64748b' }}>
            匹配公式：Score = 0.35×兴趣 + 0.30×时间 + 0.20×目的地 + 0.15×预算
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <select className="cm-select" style={{ width: 120 }} value={filterCity} onChange={(e) => setFilterCity(e.target.value)}>
            <option value="全部">全部城市</option>
            <option value="杭州">杭州</option>
            <option value="上海">上海</option>
            <option value="成都">成都</option>
            <option value="北京">北京</option>
          </select>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 18 }}>
        {INTEREST_FILTERS.map((tag) => (
          <button
            key={tag}
            type="button"
            className={interest === tag ? 'cm-btn-primary' : 'cm-btn-secondary'}
            style={{ padding: '5px 12px', fontSize: 12.5 }}
            onClick={() => setInterest(tag)}
          >
            {tag}
          </button>
        ))}
      </div>

      {toast && (
        <div className="cm-card" style={{ background: '#eff6ff', borderColor: '#bfdbfe', marginBottom: 16 }}>
          <strong style={{ color: '#1d4ed8', fontSize: 13 }}>{toast}</strong>
        </div>
      )}

      {loading ? (
        <p style={{ color: '#64748b' }}>正在计算同频匹配度...</p>
      ) : items.length === 0 ? (
        <div className="cm-card">暂无符合当前筛选条件的旅行搭子，试试切换城市或兴趣标签。</div>
      ) : (
        <div className="cm-grid-3">
          {items.map((p) => (
            <div key={p.user.id} className="cm-card">
              <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                <AnimeAvatar config={p.user.avatarConfig} size={58} />
                <div style={{ flex: 1 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong style={{ fontSize: 15.5 }}>{p.user.displayName}</strong>
                    <span className="cm-tag pink">同频 {p.score}%</span>
                  </div>
                  <div style={{ fontSize: 12, color: '#64748b', marginTop: 2 }}>
                    {p.user.showCity ? `常驻 ${p.user.residentCity}` : '城市保密'} · {p.user.ageRange}岁 · {p.user.budgetPref}
                  </div>
                </div>
              </div>

              <p style={{ margin: 0, fontSize: 13, color: '#334155', lineHeight: 1.55 }}>{p.user.bio}</p>

              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {p.user.interests.map((tag) => (
                  <span key={tag} className={`cm-tag ${p.commonInterests.includes(tag) ? 'blue' : ''}`}>
                    {tag}
                  </span>
                ))}
              </div>

              <div style={{ fontSize: 11.5, color: '#64748b', background: '#f8fafc', padding: '8px 10px', borderRadius: 10 }}>
                兴趣 {p.breakdown.interest} · 时间 {p.breakdown.time} · 目的地 {p.breakdown.destination} · 预算 {p.breakdown.budget}
              </div>

              <div style={{ display: 'flex', gap: 8, marginTop: 'auto' }}>
                <button
                  type="button"
                  className={p.relationStatus === 'requested' || p.relationStatus === 'connected' ? 'cm-btn-secondary' : 'cm-btn-primary'}
                  style={{ flex: 1, justifyContent: 'center' }}
                  onClick={() => handleApply(p.user.id, p.user.displayName)}
                >
                  {p.relationStatus === 'connected' ? '已是搭子 · 发消息' : p.relationStatus === 'requested' ? '已申请 · 发消息' : '申请同行'}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
