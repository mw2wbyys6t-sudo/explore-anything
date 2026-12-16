import React from 'react';
import type { RoutePlanResult, UnifiedPoi } from '../types';
import { BookmarkIcon, CloseIcon, ExternalIcon, RouteIcon } from './Icons';

interface TrailDockProps {
  stops: UnifiedPoi[];
  travelMode: 'walking' | 'bicycling' | 'driving';
  onChangeTravelMode: (mode: 'walking' | 'bicycling' | 'driving') => void;
  routePlan: RoutePlanResult | null;
  planning: boolean;
  onRemoveStop: (id: string) => void;
  onClearStops: () => void;
  onPlanRoute: () => void;
  onSaveCollection: () => void;
}

export const TrailDock: React.FC<TrailDockProps> = ({
  stops,
  travelMode,
  onChangeTravelMode,
  routePlan,
  planning,
  onRemoveStop,
  onClearStops,
  onPlanRoute,
  onSaveCollection,
}) => {
  if (stops.length === 0) return null;

  return (
    <section className="trail-dock" aria-label="探索动线串联">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <RouteIcon size={15} />
          <strong style={{ fontSize: 13 }}>探索动线串联 ({stops.length})</strong>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <select
            id="select-trail-travel-mode"
            className="control-select"
            value={travelMode}
            onChange={(e) => onChangeTravelMode(e.target.value as 'walking' | 'bicycling' | 'driving')}
          >
            <option value="walking">步行漫游</option>
            <option value="bicycling">城市骑行</option>
            <option value="driving">驾车串联</option>
          </select>
          <button type="button" className="btn-ghost" onClick={onClearStops} style={{ padding: '4px 8px' }}>
            清空
          </button>
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 132, overflowY: 'auto' }}>
        {stops.map((s, idx) => (
          <div
            key={s.id}
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              fontSize: 12,
              padding: '4px 7px',
              background: 'var(--bg-muted)',
              borderRadius: 6,
            }}
          >
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              <strong style={{ color: 'var(--accent-explorer)', marginRight: 5 }}>{idx + 1}.</strong>
              {s.name}
            </span>
            <button
              type="button"
              onClick={() => onRemoveStop(s.id)}
              style={{ border: 'none', background: 'transparent', color: 'var(--ink-tertiary)', padding: 2 }}
              title="移出动线"
            >
              <CloseIcon size={12} />
            </button>
          </div>
        ))}
      </div>

      {routePlan && (
        <div
          style={{
            padding: '7px 9px',
            borderRadius: 8,
            background: 'var(--accent-explorer-soft)',
            fontSize: 12,
            color: '#173E7A',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <span>
            总里程 {(routePlan.totalDistance / 1000).toFixed(2)} km · 约 {routePlan.totalMinutes} 分钟
          </span>
          <a
            href={routePlan.amapRouteUri}
            target="_blank"
            rel="noreferrer"
            style={{
              color: 'var(--accent-explorer)',
              fontWeight: 700,
              textDecoration: 'none',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 3,
            }}
          >
            高德导航 <ExternalIcon size={12} />
          </a>
        </div>
      )}

      <div style={{ display: 'flex', gap: 6 }}>
        <button
          id="btn-plan-trail-route"
          type="button"
          className="btn-primary"
          style={{ flex: 1 }}
          disabled={stops.length < 2 || planning}
          onClick={onPlanRoute}
        >
          {planning ? '路径计算中…' : stops.length < 2 ? '再选 1 个点即可连线' : '规划串联路线'}
        </button>
        <button
          id="btn-save-trail-collection"
          type="button"
          className="btn-ghost"
          onClick={onSaveCollection}
          title="保存为探索清单或商业线索"
        >
          <BookmarkIcon size={14} /> 保存
        </button>
      </div>
    </section>
  );
};
