import React, { useEffect, useState } from 'react';
import { v1Api } from '../api/v1';
import type { ActivityRecord, MomentPostRecord, PartnerRecommendation } from '../types';
import { AnimeAvatar } from './AnimeAvatar';
import type { CityMateRoute } from './CityMateHeader';

interface DiscoverHomeProps {
  city: string;
  onCityChange: (city: string) => void;
  onNavigate: (route: CityMateRoute) => void;
  onLaunchAgentPrompt: (prompt: string, targetCity: string) => void;
  onJoinActivity: (activityId: number) => void;
}

const HOT_CITIES = [
  { name: '杭州', tag: '西湖日落 · 独立咖啡', desc: '摄影、徒步与城市文化空间高密度聚集' },
  { name: '上海', tag: '西岸看展 · 街区漫步', desc: '当代艺术展、老洋房与周末社交沙龙' },
  { name: '成都', tag: '玉林美食 · 二次元巡礼', desc: '松弛感慢生活、谷子店与地道街头风味' },
  { name: '北京', tag: '胡同探秘 · 文化空间', desc: '历史街区、独立书店与青年主题聚会' },
];

export const DiscoverHome: React.FC<DiscoverHomeProps> = ({
  city,
  onCityChange,
  onNavigate,
  onLaunchAgentPrompt,
  onJoinActivity,
}) => {
  const [aiQuery, setAiQuery] = useState(
    `我准备周末去${city}玩两天，预算800元，喜欢美食、动漫和摄影，希望行程不要太赶。`
  );
  const [activities, setActivities] = useState<ActivityRecord[]>([]);
  const [partners, setPartners] = useState<PartnerRecommendation[]>([]);
  const [posts, setPosts] = useState<MomentPostRecord[]>([]);
  const [coupons, setCoupons] = useState<
    Array<{ id: number; title: string; discount_text: string; store_name: string; city: string }>
  >([]);

  useEffect(() => {
    setAiQuery(`我准备周末去${city}玩两天，预算800元，喜欢美食、动漫和摄影，希望行程不要太赶。`);
    void Promise.all([
      v1Api.listActivities({ city }).then((r) => setActivities(r.activities.slice(0, 6))),
      v1Api.getMatchingRecommendations({ city }).then((r) => setPartners(r.recommendations.slice(0, 3))),
      v1Api.listPosts().then((r) => setPosts(r.posts.slice(0, 3))),
      v1Api.getPublicMerchants().then((r) => setCoupons(r.coupons.slice(0, 3))),
    ]).catch(() => {});
  }, [city]);

  return (
    <div className="cm-page-container">
      {/* Brand Hero + AI Agent Entry */}
      <section className="cm-hero">
        <div>
          <span className="cm-tag blue">高德开放平台 × AI 城市探索社交</span>
          <h1 className="cm-hero-title">让每一次出发，都能遇见有趣的人</h1>
          <p className="cm-hero-sub">
            以高德地图为空间入口，连接真实地点、二次元数字形象、同频旅行搭子与 AI 行程规划。
            告别割裂体验，一站式发现城市宝藏、组局线下活动。
          </p>
          <form
            className="cm-agent-bar"
            onSubmit={(e) => {
              e.preventDefault();
              if (aiQuery.trim()) onLaunchAgentPrompt(aiQuery.trim(), city);
            }}
          >
            <input
              value={aiQuery}
              onChange={(e) => setAiQuery(e.target.value)}
              placeholder="告诉 AI 助手：目的地、天数、预算和兴趣，例如去成都玩两天..."
            />
            <button type="submit" className="cm-btn-primary">
              AI 智能规划
            </button>
          </form>
          <div style={{ display: 'flex', gap: 10, marginTop: 14, flexWrap: 'wrap' }}>
            <button type="button" className="cm-btn-primary" onClick={() => onNavigate('explore')}>
              进入 {city} 探索地图
            </button>
            <button type="button" className="cm-btn-secondary" onClick={() => onNavigate('partners')}>
              寻找旅行搭子
            </button>
            <button type="button" className="cm-btn-secondary" onClick={() => onNavigate('avatar')}>
              定制二次元 Avatar
            </button>
          </div>
        </div>

        <div className="cm-card" style={{ background: '#f8fafc' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <strong style={{ fontSize: 15 }}>CityMate 专用旅行 Agent</strong>
            <span className="cm-tag green">真实高德 POI + 活动库</span>
          </div>
          <p style={{ fontSize: 13, color: '#475569', margin: 0, lineHeight: 1.6 }}>
            不虚构景点与活动。自动调用高德 POI 搜索、路线规划、天气接口，并匹配 CityMate 平台招募中的线下活动与同频伙伴。
          </p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 4 }}>
            <button
              type="button"
              className="cm-btn-secondary"
              style={{ justifyContent: 'flex-start' }}
              onClick={() =>
                onLaunchAgentPrompt('我准备在成都玩两天，预算800元，喜欢美食、动漫和摄影，希望行程不要太赶。', '成都')
              }
            >
              示例：成都2日 · 预算800 · 动漫美食摄影
            </button>
            <button
              type="button"
              className="cm-btn-secondary"
              style={{ justifyContent: 'flex-start' }}
              onClick={() =>
                onLaunchAgentPrompt('我准备周末去杭州玩1天，喜欢咖啡社交和日落摄影，想认识志同道合的朋友。', '杭州')
              }
            >
              示例：杭州周末 · 咖啡与西湖日落摄影
            </button>
          </div>
        </div>
      </section>

      {/* Hot Cities */}
      <div className="cm-section-head">
        <h2>热门探索城市</h2>
        <button type="button" className="cm-btn-secondary" onClick={() => onNavigate('explore')}>
          打开全景地图
        </button>
      </div>
      <div className="cm-grid-4">
        {HOT_CITIES.map((c) => (
          <div
            key={c.name}
            className="cm-card"
            style={{
              cursor: 'pointer',
              borderColor: city === c.name ? '#1d4ed8' : undefined,
              background: city === c.name ? '#eff6ff' : '#ffffff',
            }}
            onClick={() => {
              onCityChange(c.name);
              onNavigate('explore');
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong style={{ fontSize: 17 }}>{c.name}</strong>
              <span className="cm-tag blue">{c.tag}</span>
            </div>
            <p style={{ margin: 0, fontSize: 12.5, color: '#475569', lineHeight: 1.5 }}>{c.desc}</p>
          </div>
        ))}
      </div>

      {/* Hot Activities */}
      <div className="cm-section-head">
        <h2>{city} 热门活动组局</h2>
        <button type="button" className="cm-btn-secondary" onClick={() => onNavigate('explore')}>
          在地图中查看全部
        </button>
      </div>
      <div className="cm-grid-3">
        {activities.map((act) => (
          <div key={act.id} className="cm-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <span className="cm-tag blue">{act.category}</span>
              {act.isAd ? (
                <span className="cm-tag amber">商家合作</span>
              ) : (
                <span className="cm-tag green">
                  {act.memberCount}/{act.capacity} 人
                </span>
              )}
            </div>
            <strong style={{ fontSize: 15.5 }}>{act.title}</strong>
            <p style={{ margin: 0, fontSize: 13, color: '#475569', lineHeight: 1.55 }}>{act.description}</p>
            <div style={{ fontSize: 12, color: '#64748b' }}>
              地点：{act.placeName} · {act.startTime} · 人均约 ¥{act.budgetPerPerson}
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 'auto', paddingTop: 6 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <AnimeAvatar config={act.creatorAvatar} size={28} />
                <span style={{ fontSize: 12.5, fontWeight: 600 }}>{act.creatorName.split('·')[0]}</span>
              </div>
              <button
                type="button"
                className={act.joinedByMe ? 'cm-btn-secondary' : 'cm-btn-primary'}
                onClick={() => onJoinActivity(act.id)}
              >
                {act.joinedByMe ? '已报名' : '立即报名'}
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Recommended Travel Partners */}
      <div className="cm-section-head">
        <h2>{city} 推荐旅行搭子</h2>
        <button type="button" className="cm-btn-secondary" onClick={() => onNavigate('partners')}>
          查看更多匹配
        </button>
      </div>
      <div className="cm-grid-3">
        {partners.map((p) => (
          <div key={p.user.id} className="cm-card">
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <AnimeAvatar config={p.user.avatarConfig} size={52} />
              <div style={{ flex: 1 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <strong style={{ fontSize: 15 }}>{p.user.displayName}</strong>
                  <span className="cm-tag pink">同频 {p.score}%</span>
                </div>
                <div style={{ fontSize: 12, color: '#64748b', marginTop: 2 }}>
                  常驻 {p.user.residentCity} · {p.user.budgetPref}
                </div>
              </div>
            </div>
            <p style={{ margin: 0, fontSize: 13, color: '#475569' }}>{p.user.bio}</p>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {p.user.interests.map((tag) => (
                <span key={tag} className="cm-tag">
                  {tag}
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>

      {/* Moments & Merchants */}
      <div className="cm-grid-2" style={{ marginTop: 28 }}>
        <div>
          <div className="cm-section-head" style={{ marginTop: 0 }}>
            <h2>城市动态</h2>
            <button type="button" className="cm-btn-secondary" onClick={() => onNavigate('moments')}>
              去广场看看
            </button>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {posts.map((post) => (
              <div key={post.id} className="cm-card">
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <AnimeAvatar config={post.avatarConfig} size={34} />
                  <div>
                    <strong style={{ fontSize: 13.5 }}>{post.nickname}</strong>
                    <div style={{ fontSize: 11.5, color: '#64748b' }}>
                      {post.city} · {post.placeName || '城市漫游'}
                    </div>
                  </div>
                </div>
                <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.6 }}>{post.content}</p>
              </div>
            ))}
          </div>
        </div>

        <div>
          <div className="cm-section-head" style={{ marginTop: 0 }}>
            <h2>精选合作商家与优惠</h2>
            <span className="cm-tag amber">商业合作 · 明确标注</span>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {coupons.map((c) => (
              <div key={c.id} className="cm-card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <strong style={{ fontSize: 14.5 }}>{c.store_name}</strong>
                  <span className="cm-tag amber">商家推广</span>
                </div>
                <div style={{ fontSize: 13.5, fontWeight: 600, color: '#1d4ed8' }}>
                  {c.title} · {c.discount_text}
                </div>
                <div style={{ fontSize: 12, color: '#64748b' }}>城市：{c.city} · 到店出示 CityMate 个人主页即可核验</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <footer className="cm-footer" style={{ marginTop: 36, borderRadius: 16 }}>
        <span>CityMate（城市同频）· 基于高德开放平台与 AI Agent 构建的城市探索社交平台</span>
        <span>隐私保护：默认不公开精确实时位置 · 商家合作内容均已明确标注</span>
      </footer>
    </div>
  );
};
