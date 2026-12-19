import React, { useEffect, useState } from 'react';
import { v1Api } from '../api/v1';
import type { ActivityCategory, ActivityMemberRecord, ActivityRecord } from '../types';
import { AnimeAvatar } from './AnimeAvatar';

export const ActivityDetailModal: React.FC<{
  activityId: number | null;
  onClose: () => void;
  onChanged: () => void;
  requireLogin: () => boolean;
}> = ({ activityId, onClose, onChanged, requireLogin }) => {
  const [activity, setActivity] = useState<ActivityRecord | null>(null);
  const [members, setMembers] = useState<ActivityMemberRecord[]>([]);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    if (!activityId) return;
    v1Api
      .getActivity(activityId)
      .then((r) => {
        setActivity(r.activity);
        setMembers(r.members);
      })
      .catch(() => {});
  }, [activityId]);

  if (!activityId || !activity) return null;

  return (
    <div className="cm-modal-backdrop" onClick={onClose}>
      <div className="cm-modal" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
          <div>
            <span className="cm-tag blue">{activity.category}</span>
            {activity.isAd && <span className="cm-tag amber" style={{ marginLeft: 6 }}>商家合作</span>}
            <h3 style={{ margin: '8px 0 4px', fontSize: 19 }}>{activity.title}</h3>
          </div>
          <button type="button" className="cm-btn-secondary" onClick={onClose}>
            关闭
          </button>
        </div>

        <p style={{ fontSize: 13.5, color: '#334155', lineHeight: 1.65 }}>{activity.description}</p>
        <div style={{ background: '#f8fafc', padding: 12, borderRadius: 12, fontSize: 13, display: 'grid', gap: 4 }}>
          <div>地点：{activity.placeName}（{activity.address || activity.city}）</div>
          <div>时间：{activity.startTime} ~ {activity.endTime}</div>
          <div>名额：{activity.memberCount} / {activity.capacity} 人 · 人均预算 ¥{activity.budgetPerPerson}</div>
          <div>安全提示：线下见面请选择公共场所，注意人身与财物安全</div>
        </div>

        {msg && <div style={{ color: '#1d4ed8', fontWeight: 600, fontSize: 13, marginTop: 10 }}>{msg}</div>}

        <div style={{ marginTop: 14 }}>
          <strong style={{ fontSize: 13.5 }}>已报名成员（{members.length}）</strong>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 8 }}>
            {members.map((m) => (
              <div key={m.id} style={{ display: 'flex', alignItems: 'center', gap: 6, background: '#f1f5f9', padding: '4px 10px', borderRadius: 999 }}>
                <AnimeAvatar config={m.avatarConfig} size={24} />
                <span style={{ fontSize: 12.5 }}>{m.nickname}</span>
              </div>
            ))}
          </div>
        </div>

        <div style={{ display: 'flex', gap: 10, marginTop: 18 }}>
          {activity.joinedByMe ? (
            <button
              type="button"
              className="cm-btn-secondary"
              onClick={async () => {
                if (!requireLogin()) return;
                const r = await v1Api.leaveActivity(activity.id);
                setActivity(r.activity);
                setMembers(r.members);
                setMsg('已退出活动');
                onChanged();
              }}
            >
              退出报名
            </button>
          ) : (
            <button
              type="button"
              className="cm-btn-primary"
              onClick={async () => {
                if (!requireLogin()) return;
                const r = await v1Api.joinActivity(activity.id);
                setActivity(r.activity);
                setMembers(r.members);
                setMsg(r.message);
                onChanged();
              }}
            >
              立即申请加入
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export const CreateActivityModal: React.FC<{
  open: boolean;
  city: string;
  center: { lng: number; lat: number };
  onClose: () => void;
  onCreated: () => void;
}> = ({ open, city, center, onClose, onCreated }) => {
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<ActivityCategory>('摄影');
  const [placeName, setPlaceName] = useState('');
  const [description, setDescription] = useState('');
  const [capacity, setCapacity] = useState(6);
  const [budget, setBudget] = useState(60);
  const [startTime, setStartTime] = useState(
    () => `${new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10)} 15:00`
  );
  const [error, setError] = useState('');

  if (!open) return null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await v1Api.createActivity({
        title,
        category,
        placeName,
        city,
        lng: center.lng,
        lat: center.lat,
        description,
        capacity,
        budgetPerPerson: budget,
        startTime,
      });
      setTitle('');
      setPlaceName('');
      setDescription('');
      onCreated();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : '创建失败');
    }
  };

  return (
    <div className="cm-modal-backdrop" onClick={onClose}>
      <div className="cm-modal" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <h3 style={{ margin: 0 }}>发起 {city} 线下活动</h3>
          <button type="button" className="cm-btn-secondary" onClick={onClose}>
            取消
          </button>
        </div>
        <form onSubmit={submit} style={{ display: 'grid', gap: 10 }}>
          <input className="cm-input" required placeholder="活动标题（如：西湖断桥日落胶片摄影局）" value={title} onChange={(e) => setTitle(e.target.value)} />
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <select className="cm-select" value={category} onChange={(e) => setCategory(e.target.value as ActivityCategory)}>
              {(['旅游', '美食', '摄影', '运动', '看展', '桌游', '咖啡社交', '其他'] as ActivityCategory[]).map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
            <input className="cm-input" required placeholder="集合地点（如：断桥残雪）" value={placeName} onChange={(e) => setPlaceName(e.target.value)} />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
            <input className="cm-input" value={startTime} onChange={(e) => setStartTime(e.target.value)} placeholder="开始时间" />
            <input className="cm-input" type="number" min={2} max={50} value={capacity} onChange={(e) => setCapacity(Number(e.target.value))} placeholder="人数上限" />
            <input className="cm-input" type="number" min={0} value={budget} onChange={(e) => setBudget(Number(e.target.value))} placeholder="人均预算(元)" />
          </div>
          <textarea className="cm-textarea" rows={3} required placeholder="活动介绍与集合说明..." value={description} onChange={(e) => setDescription(e.target.value)} />
          {error && <div style={{ color: '#ef4444', fontSize: 13 }}>{error}</div>}
          <button type="submit" className="cm-btn-primary">
            立即发布到地图
          </button>
        </form>
      </div>
    </div>
  );
};

export const MessagesModal: React.FC<{
  open: boolean;
  initialConvId?: number | null;
  onClose: () => void;
}> = ({ open, initialConvId, onClose }) => {
  const [convs, setConvs] = useState<Array<{ id: number; title: string; lastMessage: string }>>([]);
  const [activeId, setActiveId] = useState<number | null>(initialConvId ?? null);
  const [messages, setMessages] = useState<Array<{ id: number; senderName: string; content: string }>>([]);
  const [text, setText] = useState('');

  useEffect(() => {
    if (!open) return;
    v1Api
      .listConversations()
      .then((r) => {
        setConvs(r.conversations);
        if (initialConvId) setActiveId(initialConvId);
        else if (r.conversations[0]) setActiveId(r.conversations[0].id);
      })
      .catch(() => {});
  }, [open, initialConvId]);

  useEffect(() => {
    if (!open || !activeId) return;
    const loadMsgs = () => {
      v1Api.getMessages(activeId).then((r) => setMessages(r.messages)).catch(() => {});
    };
    loadMsgs();
    const timer = setInterval(loadMsgs, 4000);
    return () => clearInterval(timer);
  }, [open, activeId]);

  if (!open) return null;

  return (
    <div className="cm-modal-backdrop" onClick={onClose}>
      <div className="cm-modal" style={{ maxWidth: 740 }} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <h3 style={{ margin: 0 }}>消息中心（私信 & 活动群聊）</h3>
          <button type="button" className="cm-btn-secondary" onClick={onClose}>关闭</button>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '220px 1fr', gap: 12, minHeight: 320 }}>
          <div style={{ borderRight: '1px solid #e2e8f0', paddingRight: 10, display: 'flex', flexDirection: 'column', gap: 6 }}>
            {convs.length === 0 ? (
              <span style={{ fontSize: 12.5, color: '#64748b' }}>暂无会话，报名活动或申请搭子后即可开启聊天</span>
            ) : (
              convs.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className={activeId === c.id ? 'cm-btn-primary' : 'cm-btn-secondary'}
                  style={{ justifyContent: 'flex-start', textAlign: 'left', fontSize: 12.5 }}
                  onClick={() => setActiveId(c.id)}
                >
                  {c.title}
                </button>
              ))
            )}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ flex: 1, background: '#f8fafc', borderRadius: 12, padding: 12, maxHeight: 260, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }}>
              {messages.map((m) => (
                <div key={m.id} style={{ fontSize: 13 }}>
                  <strong>{m.senderName}：</strong>
                  <span>{m.content}</span>
                </div>
              ))}
            </div>
            {activeId && (
              <form
                style={{ display: 'flex', gap: 8 }}
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!text.trim()) return;
                  await v1Api.sendMessage(activeId, text.trim());
                  setText('');
                  const r = await v1Api.getMessages(activeId);
                  setMessages(r.messages);
                }}
              >
                <input className="cm-input" placeholder="输入消息..." value={text} onChange={(e) => setText(e.target.value)} />
                <button type="submit" className="cm-btn-primary">发送</button>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export const NotificationsModal: React.FC<{
  open: boolean;
  onClose: () => void;
  onReadAll: () => void;
}> = ({ open, onClose, onReadAll }) => {
  const [items, setItems] = useState<Array<{ id: number; title: string; body: string; isRead: boolean }>>([]);

  useEffect(() => {
    if (!open) return;
    v1Api.listNotifications().then((r) => setItems(r.notifications)).catch(() => {});
  }, [open]);

  if (!open) return null;

  return (
    <div className="cm-modal-backdrop" onClick={onClose}>
      <div className="cm-modal" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <h3 style={{ margin: 0 }}>通知中心</h3>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              className="cm-btn-secondary"
              onClick={async () => {
                await v1Api.readAllNotifications();
                setItems(items.map((i) => ({ ...i, isRead: true })));
                onReadAll();
              }}
            >
              全部已读
            </button>
            <button type="button" className="cm-btn-secondary" onClick={onClose}>关闭</button>
          </div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {items.length === 0 ? (
            <span style={{ fontSize: 13, color: '#64748b' }}>暂无通知</span>
          ) : (
            items.map((n) => (
              <div key={n.id} style={{ padding: 12, borderRadius: 12, background: n.isRead ? '#f8fafc' : '#eff6ff' }}>
                <strong style={{ fontSize: 13.5 }}>{n.title}</strong>
                <div style={{ fontSize: 12.5, color: '#475569', marginTop: 4 }}>{n.body}</div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
