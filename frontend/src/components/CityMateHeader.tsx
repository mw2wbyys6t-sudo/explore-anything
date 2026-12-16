import React from 'react';
import type { UserFullProfile } from '../types';
import { AnimeAvatar } from './AnimeAvatar';

export type CityMateRoute =
  | 'discover'
  | 'explore'
  | 'partners'
  | 'trips'
  | 'moments'
  | 'profile'
  | 'avatar'
  | 'merchant'
  | 'admin';

interface CityMateHeaderProps {
  route: CityMateRoute;
  onNavigate: (r: CityMateRoute) => void;
  city: string;
  onCityChange: (city: string) => void;
  user: UserFullProfile | null;
  unreadNotifs: number;
  onOpenMessages: () => void;
  onOpenNotifications: () => void;
  onOpenLogin: () => void;
  onLogout: () => void;
}

const CITIES = ['杭州', '上海', '成都', '北京'];

const NAV_ITEMS: Array<{ id: CityMateRoute; label: string }> = [
  { id: 'discover', label: '首页 Discover' },
  { id: 'explore', label: '地图探索 Explore' },
  { id: 'partners', label: '找搭子 Partners' },
  { id: 'trips', label: '旅行规划 Trips' },
  { id: 'moments', label: '城市动态 Moments' },
];

export const CityMateHeader: React.FC<CityMateHeaderProps> = ({
  route,
  onNavigate,
  city,
  onCityChange,
  user,
  unreadNotifs,
  onOpenMessages,
  onOpenNotifications,
  onOpenLogin,
  onLogout,
}) => {
  return (
    <header className="cm-header">
      <div className="cm-brand" onClick={() => onNavigate('discover')}>
        <div className="cm-brand-mark">CM</div>
        <div className="cm-brand-text">
          <span className="cm-brand-title">CityMate · 城市同频</span>
          <span className="cm-brand-sub">高德地图 × AI × 城市社交</span>
        </div>
      </div>

      <nav className="cm-nav" aria-label="主导航">
        {NAV_ITEMS.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`cm-nav-btn ${route === item.id ? 'active' : ''}`}
            onClick={() => onNavigate(item.id)}
          >
            {item.label}
          </button>
        ))}
      </nav>

      <div className="cm-header-right">
        <select
          className="cm-city-select"
          value={city}
          onChange={(e) => onCityChange(e.target.value)}
          aria-label="切换城市"
        >
          {CITIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>

        {user ? (
          <>
            <button type="button" className="cm-icon-pill" onClick={onOpenMessages}>
              消息
            </button>
            <button type="button" className="cm-icon-pill" onClick={onOpenNotifications}>
              通知
              {unreadNotifs > 0 && <span className="cm-badge-dot" title={`${unreadNotifs} 条未读`} />}
            </button>
            <button
              type="button"
              className="cm-icon-pill"
              onClick={() => onNavigate('avatar')}
              title="Avatar 形象工作室"
            >
              形象
            </button>
            {(user.role === 'commercial' || user.role === 'admin') && (
              <button type="button" className="cm-icon-pill" onClick={() => onNavigate('merchant')}>
                商家台
              </button>
            )}
            {user.role === 'admin' && (
              <button type="button" className="cm-icon-pill" onClick={() => onNavigate('admin')}>
                后台
              </button>
            )}
            <button
              type="button"
              className="cm-user-pill"
              onClick={() => onNavigate('profile')}
              title="个人中心"
            >
              <AnimeAvatar config={user.avatarConfig} size={26} />
              <span>{user.displayName.split('·')[0].trim()}</span>
            </button>
            <button type="button" className="cm-btn-secondary" onClick={onLogout}>
              退出
            </button>
          </>
        ) : (
          <button type="button" className="cm-btn-primary" onClick={onOpenLogin}>
            登录 / 注册
          </button>
        )}
      </div>
    </header>
  );
};
