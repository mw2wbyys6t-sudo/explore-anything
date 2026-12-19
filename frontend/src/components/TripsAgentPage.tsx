import React, { useEffect, useState } from 'react';
import { v1Api } from '../api/v1';
import type { AgentChatResponse, TripRecord, TripStopRecord } from '../types';
import { AnimeAvatar } from './AnimeAvatar';

interface TripsAgentPageProps {
  city: string;
  initialPrompt?: string;
  onConsumePrompt?: () => void;
  requireLogin: () => boolean;
  onJoinActivity: (id: number) => void;
}

export const TripsAgentPage: React.FC<TripsAgentPageProps> = ({
  city,
  initialPrompt,
  onConsumePrompt,
  requireLogin,
  onJoinActivity,
}) => {
  const [prompt, setPrompt] = useState(
    initialPrompt || `我准备周末去${city}玩两天，预算800元，喜欢美食、动漫和摄影，希望行程不要太赶。`
  );
  const [agentLoading, setAgentLoading] = useState(false);
  const [agentResult, setAgentResult] = useState<AgentChatResponse | null>(null);
  const [editableStops, setEditableStops] = useState<TripStopRecord[]>([]);
  const [trips, setTrips] = useState<TripRecord[]>([]);
  const [routeMsg, setRouteMsg] = useState('');
  const [saveMsg, setSaveMsg] = useState('');

  // Manual trip creation
  const [newTitle, setNewTitle] = useState('');
  const [newBudget, setNewBudget] = useState(800);

  const loadTrips = async () => {
    try {
      const r = await v1Api.listTrips();
      setTrips(r.trips);
    } catch {
      // ignore if guest
    }
  };

  useEffect(() => {
    void loadTrips();
  }, []);

  const runAgent = async (msg: string, targetCity = city) => {
    setAgentLoading(true);
    setSaveMsg('');
    setRouteMsg('');
    try {
      const res = await v1Api.agentChat(msg, targetCity);
      setAgentResult(res);
      setEditableStops(res.suggestedTrip?.stops ?? []);
    } catch (err) {
      setSaveMsg(err instanceof Error ? err.message : 'Agent 调用失败');
    } finally {
      setAgentLoading(false);
    }
  };

  useEffect(() => {
    if (initialPrompt) {
      setPrompt(initialPrompt);
      void runAgent(initialPrompt, city);
      onConsumePrompt?.();
    }
  }, [initialPrompt]);

  const handleSaveAiTrip = async () => {
    if (!requireLogin() || !agentResult?.suggestedTrip) return;
    try {
      const start = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
      const end = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);
      await v1Api.createTrip({
        title: agentResult.suggestedTrip.title,
        city: agentResult.suggestedTrip.city,
        startDate: start,
        endDate: end,
        budget: agentResult.suggestedTrip.budget,
        preferences: agentResult.extractedNeeds?.interests ?? [],
        transportMode: agentResult.suggestedTrip.transportMode,
        source: 'ai',
        aiSummary: agentResult.reply,
        budgetBasis: agentResult.suggestedTrip.budgetBasis,
        stops: editableStops,
      });
      setSaveMsg('已保存为个人旅行计划！可在下方「我的行程」继续编辑或规划路线。');
      await loadTrips();
    } catch (err) {
      setSaveMsg(err instanceof Error ? err.message : '保存失败');
    }
  };

  const handleCreateManualTrip = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!requireLogin() || !newTitle.trim()) return;
    try {
      const start = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
      const end = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);
      await v1Api.createTrip({
        title: newTitle.trim(),
        city,
        startDate: start,
        endDate: end,
        budget: newBudget,
        transportMode: 'transit',
        source: 'manual',
      });
      setNewTitle('');
      await loadTrips();
    } catch {
      // ignore
    }
  };

  const handleCheckTripRoute = async (trip: TripRecord) => {
    if (trip.stops.length < 2) {
      setRouteMsg('至少需要 2 个站点才能调用高德规划路线');
      return;
    }
    try {
      const s0 = trip.stops[0];
      const s1 = trip.stops[1];
      const r = await v1Api.planRoute(s0.lng, s0.lat, s1.lng, s1.lat, trip.transportMode, trip.city);
      setRouteMsg(`「${trip.title}」首段路线 (${s0.name} → ${s1.name})：${r.summary}`);
    } catch (err) {
      setRouteMsg(err instanceof Error ? err.message : '路线规划失败');
    }
  };

  return (
    <div className="cm-page-container">
      <div className="cm-section-head" style={{ marginTop: 0 }}>
        <div>
          <h2 style={{ fontSize: 22 }}>旅行规划 & CityMate 专用 AI 助手</h2>
          <p style={{ margin: '4px 0 0', fontSize: 13, color: '#64748b' }}>
            调用高德 POI 搜索 + 高德路线规划 + CityMate 活动与搭子库 · 严禁虚构景点与活动
          </p>
        </div>
      </div>

      {/* AI Travel Agent Panel */}
      <div className="cm-card" style={{ marginBottom: 22 }}>
        <form
          className="cm-agent-bar"
          onSubmit={(e) => {
            e.preventDefault();
            if (prompt.trim()) void runAgent(prompt.trim());
          }}
        >
          <input
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="输入你的旅行需求，例如：我准备在成都玩两天，预算800元，喜欢美食、动漫和摄影..."
          />
          <button type="submit" className="cm-btn-primary" disabled={agentLoading}>
            {agentLoading ? 'Agent 规划中...' : '生成 AI 旅行方案'}
          </button>
        </form>

        {agentResult && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14, marginTop: 8 }}>
            {/* Tool Traces */}
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {agentResult.toolTraces.map((t, idx) => (
                <span key={idx} className={`cm-tag ${t.ok ? 'blue' : 'amber'}`} title={t.summary}>
                  {t.tool}: {t.summary}
                </span>
              ))}
            </div>

            {agentResult.warnings.length > 0 && (
              <div style={{ background: '#fef3c7', padding: '10px 12px', borderRadius: 10, fontSize: 12.5, color: '#92400e' }}>
                {agentResult.warnings.join('；')}
              </div>
            )}

            {/* Grounded Reply */}
            <div style={{ background: '#f8fafc', padding: 14, borderRadius: 12, fontSize: 13.5, lineHeight: 1.7, whiteSpace: 'pre-wrap' }}>
              {agentResult.reply}
            </div>

            {/* Editable Stops */}
            {editableStops.length > 0 && (
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                  <strong style={{ fontSize: 14 }}>可编辑行程站点（来自高德真实 POI）</strong>
                  <button type="button" className="cm-btn-primary" onClick={handleSaveAiTrip}>
                    确认保存为我的行程
                  </button>
                </div>
                <div className="cm-grid-2">
                  {editableStops.map((s, idx) => (
                    <div key={`${s.poiId}-${idx}`} className="cm-card" style={{ padding: 12 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span className="cm-tag blue">
                          Day {s.dayIndex} · 站 {s.orderIndex}
                        </span>
                        <button
                          type="button"
                          className="cm-btn-secondary"
                          style={{ padding: '2px 8px', fontSize: 11.5 }}
                          onClick={() => setEditableStops(editableStops.filter((_, i) => i !== idx))}
                        >
                          移除
                        </button>
                      </div>
                      <strong style={{ fontSize: 14 }}>{s.name}</strong>
                      <div style={{ fontSize: 12, color: '#64748b' }}>
                        {s.category} · {s.address} · 约 ¥{s.estimatedCost}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Matched Activities */}
            {agentResult.matchedActivities && agentResult.matchedActivities.length > 0 && (
              <div>
                <strong style={{ fontSize: 14, display: 'block', marginBottom: 8 }}>顺路可报名同频活动</strong>
                <div className="cm-grid-2">
                  {agentResult.matchedActivities.slice(0, 2).map((a) => (
                    <div key={a.id} className="cm-card" style={{ padding: 12 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <strong style={{ fontSize: 13.5 }}>{a.title}</strong>
                        <button type="button" className="cm-btn-primary" style={{ padding: '4px 10px', fontSize: 12 }} onClick={() => onJoinActivity(a.id)}>
                          {a.joinedByMe ? '已报名' : '报名'}
                        </button>
                      </div>
                      <div style={{ fontSize: 12, color: '#64748b' }}>
                        {a.placeName} · {a.memberCount}/{a.capacity}人 · 人均¥{a.budgetPerPerson}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Matched Partners */}
            {agentResult.matchedPartners && agentResult.matchedPartners.length > 0 && (
              <div>
                <strong style={{ fontSize: 14, display: 'block', marginBottom: 8 }}>推荐同行搭子</strong>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                  {agentResult.matchedPartners.map((p) => (
                    <div key={p.user.id} className="cm-card" style={{ padding: 10, flexDirection: 'row', alignItems: 'center' }}>
                      <AnimeAvatar config={p.user.avatarConfig} size={36} />
                      <div>
                        <div style={{ fontSize: 13, fontWeight: 700 }}>{p.user.displayName}</div>
                        <div style={{ fontSize: 11.5, color: '#be185d' }}>同频度 {p.score}%</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {saveMsg && (
          <div style={{ marginTop: 10, fontSize: 13, fontWeight: 600, color: '#15803d' }}>{saveMsg}</div>
        )}
      </div>

      {/* Saved Trips + Manual Creation */}
      <div className="cm-section-head">
        <h2>我的旅行计划</h2>
      </div>

      <form onSubmit={handleCreateManualTrip} className="cm-card" style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', marginBottom: 16 }}>
        <input
          className="cm-input"
          style={{ flex: 1, minWidth: 220 }}
          placeholder={`新建 ${city} 旅行计划标题，例如：周末西湖摄影漫游`}
          value={newTitle}
          onChange={(e) => setNewTitle(e.target.value)}
        />
        <input
          className="cm-input"
          type="number"
          style={{ width: 120 }}
          value={newBudget}
          onChange={(e) => setNewBudget(Number(e.target.value))}
          placeholder="预算(元)"
        />
        <button type="submit" className="cm-btn-primary">
          + 创建空行程
        </button>
      </form>

      {routeMsg && (
        <div className="cm-card" style={{ background: '#eff6ff', borderColor: '#bfdbfe', marginBottom: 14 }}>
          <strong style={{ color: '#1d4ed8', fontSize: 13 }}>{routeMsg}</strong>
        </div>
      )}

      {trips.length === 0 ? (
        <div className="cm-card">暂无已保存的旅行计划。你可以使用上方 AI 旅行助手生成方案并保存，或手动创建。</div>
      ) : (
        <div className="cm-grid-2">
          {trips.map((trip) => (
            <div key={trip.id} className="cm-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong style={{ fontSize: 16 }}>{trip.title}</strong>
                <span className="cm-tag blue">{trip.source === 'ai' ? 'AI 规划' : '手动创建'}</span>
              </div>
              <div style={{ fontSize: 12.5, color: '#64748b' }}>
                目的地：{trip.city} · 预算 ¥{trip.budget} · 交通：{trip.transportMode}
              </div>
              {trip.budgetBasis && (
                <div style={{ fontSize: 12, color: '#475569', background: '#f8fafc', padding: 8, borderRadius: 8 }}>
                  {trip.budgetBasis}
                </div>
              )}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {trip.stops.map((s) => (
                  <div key={s.id} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, padding: '4px 8px', background: '#f8fafc', borderRadius: 8 }}>
                    <span>
                      Day {s.dayIndex} · {s.name}
                    </span>
                    <button
                      type="button"
                      style={{ border: 'none', background: 'transparent', color: '#ef4444', cursor: 'pointer', fontSize: 12 }}
                      onClick={async () => {
                        if (s.id) {
                          await v1Api.deleteTripStop(trip.id, s.id);
                          await loadTrips();
                        }
                      }}
                    >
                      删除
                    </button>
                  </div>
                ))}
              </div>
              <div style={{ display: 'flex', gap: 8, marginTop: 'auto' }}>
                <button type="button" className="cm-btn-secondary" onClick={() => handleCheckTripRoute(trip)}>
                  调用高德规划路线
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
