import React, { useEffect, useState } from 'react';
import { v1Api } from '../api/v1';
import type { ActivityRecord, TripRecord, UserFullProfile } from '../types';
import { Avatar3D } from './Avatar3D';
import type { CityMateRoute } from './CityMateHeader';

const ALL_INTERESTS = ['摄影', '咖啡社交', '动漫', '美食', '看展', '运动', '旅游', 'Citywalk', '桌游'];

export const ProfilePage: React.FC<{
  user: UserFullProfile;
  onUserUpdated: (u: UserFullProfile) => void;
  onNavigate: (r: CityMateRoute) => void;
}> = ({ user, onUserUpdated, onNavigate }) => {
  const [bio, setBio] = useState(user.bio);
  const [interests, setInterests] = useState<string[]>(user.interests);
  const [showOnMap, setShowOnMap] = useState(user.showOnMap);
  const [activities, setActivities] = useState<ActivityRecord[]>([]);
  const [trips, setTrips] = useState<TripRecord[]>([]);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    setBio(user.bio);
    setInterests(user.interests);
    setShowOnMap(user.showOnMap);
    v1Api
      .listActivities()
      .then((r) => setActivities(r.activities.filter((a) => a.creatorId === user.id || a.joinedByMe)))
      .catch(() => {});
    v1Api
      .listTrips()
      .then((r) => setTrips(r.trips))
      .catch(() => {});
  }, [user]);

  const toggleInterest = (tag: string) => {
    setInterests((prev) => (prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]));
  };

  const handleSave = async () => {
    const res = await v1Api.updateMe({ bio, interests, showOnMap });
    onUserUpdated(res.user);
    setMsg('个人资料与兴趣标签已保存');
  };

  return (
    <div className="cm-page-container">
      <div className="cm-card" style={{ flexDirection: 'row', alignItems: 'center', gap: 20, flexWrap: 'wrap', marginBottom: 20 }}>
        <Avatar3D config={user.avatarConfig} size={116} autoRotate interactive={false} />
        <div style={{ flex: 1, minWidth: 220 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <h2 style={{ margin: 0, fontSize: 22 }}>{user.displayName}</h2>
            <span className="cm-tag blue">{user.role === 'commercial' ? '商家账号' : user.role === 'admin' ? '管理员' : '城市探索家'}</span>
          </div>
          <div style={{ fontSize: 13, color: '#64748b', marginTop: 4 }}>
            {user.email} · 常驻 {user.residentCity} · {user.budgetPref}
          </div>
        </div>
        <button type="button" className="cm-btn-primary" onClick={() => onNavigate('avatar')}>
          去 Avatar 工作室换装
        </button>
      </div>

      <div className="cm-grid-2">
        <div className="cm-card">
          <strong style={{ fontSize: 16 }}>资料与兴趣标签</strong>
          <textarea className="cm-textarea" rows={3} value={bio} onChange={(e) => setBio(e.target.value)} />
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {ALL_INTERESTS.map((tag) => (
              <button
                key={tag}
                type="button"
                className={interests.includes(tag) ? 'cm-btn-primary' : 'cm-btn-secondary'}
                style={{ padding: '4px 10px', fontSize: 12 }}
                onClick={() => toggleInterest(tag)}
              >
                {tag}
              </button>
            ))}
          </div>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: '#334155' }}>
            <input type="checkbox" checked={showOnMap} onChange={(e) => setShowOnMap(e.target.checked)} />
            在地图「社交模式」中公开我的模糊城市形象（绝不暴露精确实时定位）
          </label>
          <button type="button" className="cm-btn-primary" onClick={handleSave}>
            保存资料设置
          </button>
          {msg && <span style={{ fontSize: 12.5, color: '#15803d', fontWeight: 600 }}>{msg}</span>}
        </div>

        <div className="cm-card">
          <strong style={{ fontSize: 16 }}>我的活动与行程（{activities.length} 场活动 · {trips.length} 个行程）</strong>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {activities.map((a) => (
              <div key={a.id} style={{ padding: 10, background: '#f8fafc', borderRadius: 10, fontSize: 13 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <strong>{a.title}</strong>
                  <span className="cm-tag blue">{a.creatorId === user.id ? '我发起的' : '已报名'}</span>
                </div>
                <div style={{ fontSize: 12, color: '#64748b', marginTop: 2 }}>
                  {a.city} · {a.placeName} · {a.memberCount}/{a.capacity}人
                </div>
              </div>
            ))}
            {trips.map((t) => (
              <div key={t.id} style={{ padding: 10, background: '#eff6ff', borderRadius: 10, fontSize: 13 }}>
                <strong>{t.title}</strong>
                <div style={{ fontSize: 12, color: '#475569' }}>
                  {t.city} · {t.stops.length} 个站点 · 预算 ¥{t.budget}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

export const MerchantWorkspacePage: React.FC = () => {
  const [merchant, setMerchant] = useState<Record<string, unknown> | null>(null);
  const [coupons, setCoupons] = useState<Array<{ id: number; title: string; discount_text: string; valid_until: string }>>([]);
  const [stats, setStats] = useState<{ publishedActivities: number; totalSignups: number; estimatedExposure: number; conversionRatePct: number } | null>(null);
  const [storeName, setStoreName] = useState('');
  const [merchantName, setMerchantName] = useState('');
  const [address, setAddress] = useState('');
  const [couponTitle, setCouponTitle] = useState('周末探店饮品立减券');
  const [discountText, setDiscountText] = useState('满40减12元');
  const [msg, setMsg] = useState('');

  const load = async () => {
    try {
      const [m, s] = await Promise.all([v1Api.getMerchantMe(), v1Api.getMerchantStats()]);
      setMerchant(m.merchant);
      setCoupons(m.coupons);
      setStats(s.stats);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    void load();
  }, []);

  return (
    <div className="cm-page-container">
      <div className="cm-section-head" style={{ marginTop: 0 }}>
        <div>
          <h2 style={{ fontSize: 22 }}>商家工作台 · 商业运营中心</h2>
          <p style={{ margin: '4px 0 0', fontSize: 13, color: '#64748b' }}>
            门店地图曝光、商家活动发布、优惠券核销与转化数据分析
          </p>
        </div>
      </div>

      {stats && (
        <div className="cm-grid-4" style={{ marginBottom: 20 }}>
          <div className="cm-card">
            <span style={{ fontSize: 12, color: '#64748b' }}>已发布活动</span>
            <strong style={{ fontSize: 26 }}>{stats.publishedActivities}</strong>
          </div>
          <div className="cm-card">
            <span style={{ fontSize: 12, color: '#64748b' }}>累计报名人次</span>
            <strong style={{ fontSize: 26 }}>{stats.totalSignups}</strong>
          </div>
          <div className="cm-card">
            <span style={{ fontSize: 12, color: '#64748b' }}>地图预估曝光</span>
            <strong style={{ fontSize: 26 }}>{stats.estimatedExposure}</strong>
          </div>
          <div className="cm-card">
            <span style={{ fontSize: 12, color: '#64748b' }}>活动报名转化率</span>
            <strong style={{ fontSize: 26 }}>{stats.conversionRatePct}%</strong>
          </div>
        </div>
      )}

      {msg && <div style={{ color: '#1d4ed8', fontWeight: 600, marginBottom: 12 }}>{msg}</div>}

      {!merchant ? (
        <div className="cm-card" style={{ maxWidth: 540 }}>
          <strong style={{ fontSize: 16 }}>商家入驻申请</strong>
          <input className="cm-input" placeholder="主体/品牌名称" value={merchantName} onChange={(e) => setMerchantName(e.target.value)} />
          <input className="cm-input" placeholder="门店名称" value={storeName} onChange={(e) => setStoreName(e.target.value)} />
          <input className="cm-input" placeholder="门店详细地址" value={address} onChange={(e) => setAddress(e.target.value)} />
          <button
            type="button"
            className="cm-btn-primary"
            onClick={async () => {
              await v1Api.applyMerchant({ merchantName, storeName, address, city: '杭州' });
              setMsg('商家入驻申请已提交，等待平台管理员审核');
              await load();
            }}
          >
            提交入驻申请
          </button>
        </div>
      ) : (
        <div className="cm-grid-2">
          <div className="cm-card">
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <strong style={{ fontSize: 16 }}>{String(merchant.store_name)}</strong>
              <span className="cm-tag green">{String(merchant.status)}</span>
            </div>
            <div style={{ fontSize: 13, color: '#475569' }}>主体：{String(merchant.merchant_name)}</div>
            <div style={{ fontSize: 13, color: '#475569' }}>地址：{String(merchant.address)}</div>
          </div>

          <div className="cm-card">
            <strong style={{ fontSize: 16 }}>发放门店优惠券</strong>
            <div style={{ display: 'flex', gap: 8 }}>
              <input className="cm-input" value={couponTitle} onChange={(e) => setCouponTitle(e.target.value)} placeholder="券名称" />
              <input className="cm-input" value={discountText} onChange={(e) => setDiscountText(e.target.value)} placeholder="优惠内容" />
              <button
                type="button"
                className="cm-btn-primary"
                onClick={async () => {
                  await v1Api.createMerchantCoupon({ title: couponTitle, discountText });
                  setMsg('新优惠券已发布');
                  await load();
                }}
              >
                发布
              </button>
            </div>
            {coupons.map((c) => (
              <div key={c.id} style={{ padding: 8, background: '#f8fafc', borderRadius: 8, fontSize: 13 }}>
                <strong>{c.title}</strong> · {c.discount_text} (有效期至 {c.valid_until})
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export const AdminDashboardPage: React.FC = () => {
  const [stats, setStats] = useState<Record<string, number> | null>(null);
  const [users, setUsers] = useState<Array<{ id: number; email: string; display_name: string; role: string; status: string }>>([]);
  const [merchants, setMerchants] = useState<Array<{ id: number; merchant_name: string; store_name: string; city: string; status: string }>>([]);
  const [reports, setReports] = useState<Array<{ id: number; target_type: string; target_id: number; reason: string; status: string }>>([]);

  const load = async () => {
    try {
      const [o, u, m, r] = await Promise.all([
        v1Api.getAdminOverview(),
        v1Api.getAdminUsers(),
        v1Api.getAdminMerchants(),
        v1Api.getAdminReports(),
      ]);
      setStats(o.stats);
      setUsers(u.users);
      setMerchants(m.merchants);
      setReports(r.reports);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    void load();
  }, []);

  return (
    <div className="cm-page-container">
      <div className="cm-section-head" style={{ marginTop: 0 }}>
        <h2 style={{ fontSize: 22 }}>平台管理后台</h2>
      </div>

      {stats && (
        <div className="cm-grid-4" style={{ marginBottom: 20 }}>
          <div className="cm-card"><span style={{ fontSize: 12, color: '#64748b' }}>注册用户</span><strong style={{ fontSize: 24 }}>{stats.userCount}</strong></div>
          <div className="cm-card"><span style={{ fontSize: 12, color: '#64748b' }}>活动总数</span><strong style={{ fontSize: 24 }}>{stats.actCount}</strong></div>
          <div className="cm-card"><span style={{ fontSize: 12, color: '#64748b' }}>旅行计划</span><strong style={{ fontSize: 24 }}>{stats.tripCount}</strong></div>
          <div className="cm-card"><span style={{ fontSize: 12, color: '#64748b' }}>待处理举报</span><strong style={{ fontSize: 24 }}>{stats.pendingReports}</strong></div>
        </div>
      )}

      <div className="cm-grid-2">
        <div className="cm-card">
          <strong>用户管理</strong>
          {users.map((u) => (
            <div key={u.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12.5, padding: '6px 0', borderBottom: '1px solid #f1f5f9' }}>
              <span>{u.display_name} ({u.role})</span>
              <button
                type="button"
                className="cm-btn-secondary"
                style={{ padding: '3px 8px', fontSize: 11.5 }}
                onClick={async () => {
                  await v1Api.toggleUserBan(u.id, u.status === 'banned' ? 'active' : 'banned');
                  await load();
                }}
              >
                {u.status === 'banned' ? '解封' : '封禁'}
              </button>
            </div>
          ))}
        </div>

        <div className="cm-card">
          <strong>商家审核 & 举报处理</strong>
          {merchants.map((m) => (
            <div key={m.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12.5, padding: '6px 0', borderBottom: '1px solid #f1f5f9' }}>
              <span>{m.store_name} ({m.status})</span>
              {m.status === 'pending' && (
                <button
                  type="button"
                  className="cm-btn-primary"
                  style={{ padding: '3px 8px', fontSize: 11.5 }}
                  onClick={async () => {
                    await v1Api.reviewMerchant(m.id, 'approved');
                    await load();
                  }}
                >
                  通过审核
                </button>
              )}
            </div>
          ))}
          {reports.map((r) => (
            <div key={r.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12.5, padding: '6px 0' }}>
              <span>[{r.target_type}#{r.target_id}] {r.reason}</span>
              <button
                type="button"
                className="cm-btn-secondary"
                style={{ padding: '3px 8px', fontSize: 11.5 }}
                onClick={async () => {
                  await v1Api.resolveReport(r.id, 'resolved');
                  await load();
                }}
              >
                {r.status === 'pending' ? '标记已处理' : '已处理'}
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
