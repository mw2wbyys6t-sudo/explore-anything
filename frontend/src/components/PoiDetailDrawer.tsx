import React from 'react';
import type { UnifiedPoi } from '../types';
import { BriefcaseIcon, CheckIcon, CloseIcon, ExternalIcon, PinIcon, RouteIcon } from './Icons';

interface PoiDetailDrawerProps {
  poi: UnifiedPoi;
  weather: {
    city: string;
    weather: string;
    temperature: string;
    winddirection: string;
    windpower: string;
  } | null;
  amapUri: string;
  inTrail: boolean;
  onClose: () => void;
  onToggleTrail: (poi: UnifiedPoi) => void;
  onMarkFootprint: (poi: UnifiedPoi) => void;
  onAnalyzeCommercialHere: (poi: UnifiedPoi) => void;
}

export const PoiDetailDrawer: React.FC<PoiDetailDrawerProps> = ({
  poi,
  weather,
  amapUri,
  inTrail,
  onClose,
  onToggleTrail,
  onMarkFootprint,
  onAnalyzeCommercialHere,
}) => {
  return (
    <aside className="detail-sheet" aria-label="地点详情与空间洞察">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
        <div>
          <span className={`novelty-tag ${poi.noveltyLevel}`}>{poi.domainLabel}</span>
          <h2 style={{ margin: '5px 0 0', fontSize: 15.5, lineHeight: 1.3 }}>{poi.name}</h2>
        </div>
        <button
          id="btn-close-poi-detail"
          type="button"
          className="drawer-collapse-btn"
          onClick={onClose}
          title="关闭详情"
        >
          <CloseIcon size={14} />
        </button>
      </div>

      <div className="poi-meta-row">
        <span>★ {poi.rating.toFixed(1)}</span>
        <span>{poi.cost ? `人均 ¥${poi.cost}` : '免费开放'}</span>
        <span>发现度 {poi.discoveryScore}</span>
        {weather && (
          <span>
            {weather.city} {weather.weather} {weather.temperature}°C
          </span>
        )}
      </div>

      {poi.commercialBadge && (
        <div
          style={{
            padding: '8px 10px',
            borderRadius: 8,
            background: 'var(--accent-commercial-soft)',
            color: '#7A2E14',
            fontSize: 12,
            lineHeight: 1.45,
          }}
        >
          <strong>{poi.commercialBadge.label}：</strong>
          {poi.commercialBadge.highlight}
        </div>
      )}

      <p style={{ margin: 0, fontSize: 12.5, lineHeight: 1.55, color: 'var(--ink-secondary)' }}>
        {poi.discoveryReason}
      </p>

      <div style={{ fontSize: 12, color: 'var(--ink-secondary)', display: 'flex', flexDirection: 'column', gap: 4 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
          <PinIcon size={13} /> {poi.address}（{poi.businessArea || poi.adname}）
        </div>
        <div>营业时段：{poi.opentime}</div>
        <div>
          距离中心约 {poi.distanceMeters} m · 预计 {poi.estimatedMinutes} 分钟到达
        </div>
      </div>

      {poi.photos.length > 0 && (
        <div style={{ display: 'flex', gap: 6, overflowX: 'auto' }}>
          {poi.photos.slice(0, 3).map((ph) => (
            <img
              key={ph.url}
              src={ph.url}
              alt={ph.title}
              style={{
                width: 96,
                height: 68,
                objectFit: 'cover',
                borderRadius: 8,
                border: '1px solid var(--border-subtle)',
              }}
            />
          ))}
        </div>
      )}

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, paddingTop: 4 }}>
        <button
          id="btn-detail-footprint"
          type="button"
          className={`btn-ghost ${poi.isExplored ? 'active' : ''}`}
          onClick={() => onMarkFootprint(poi)}
        >
          <CheckIcon size={13} /> {poi.isExplored ? '已点亮足迹' : '点亮足迹'}
        </button>
        <button
          id="btn-detail-trail"
          type="button"
          className={`btn-ghost ${inTrail ? 'active' : ''}`}
          onClick={() => onToggleTrail(poi)}
        >
          <RouteIcon size={13} /> {inTrail ? '移出动线' : '加入动线'}
        </button>
        <button
          id="btn-detail-commercial"
          type="button"
          className="btn-ghost"
          onClick={() => onAnalyzeCommercialHere(poi)}
        >
          <BriefcaseIcon size={13} /> 评估周边商机
        </button>
        <a
          id="link-detail-amap-uri"
          href={amapUri}
          target="_blank"
          rel="noreferrer"
          className="btn-primary"
          style={{ textDecoration: 'none', fontSize: 12, padding: '6px 10px' }}
        >
          <ExternalIcon size={13} /> 高德地图打开
        </a>
      </div>
    </aside>
  );
};
