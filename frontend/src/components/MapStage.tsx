import React from 'react';
import type {
  CityVectorFeature,
  CommercialAnalysisResult,
  DomainMeta,
  PublicMapUser,
  RoutePlanResult,
  RuntimeConfigInfo,
  UnifiedPoi,
} from '../types';
import { AmapLiveMap } from './AmapLiveMap';
import { Avatar3D } from './Avatar3D';
import { DemoVectorMap } from './DemoVectorMap';

interface MapStageProps {
  config: RuntimeConfigInfo | null;
  center: { lng: number; lat: number };
  radius: number;
  vector: CityVectorFeature | null;
  pois: UnifiedPoi[];
  domains: DomainMeta[];
  selectedPoi: UnifiedPoi | null;
  hoveredPoiId: string | null;
  trailIds: string[];
  routePlan: RoutePlanResult | null;
  commercial: CommercialAnalysisResult | null;
  mode: 'explorer' | 'commercial';
  showHeatmap: boolean;
  drawingPolygon: boolean;
  polygonPoints: Array<[number, number]>;
  onAddPolygonPoint: (pt: [number, number]) => void;
  onSelectPoi: (poi: UnifiedPoi) => void;
  onHoverPoi: (id: string | null) => void;
  onMapClickCenter: (lng: number, lat: number) => void;
  onSwitchToDemoFallback: () => void;
  socialUsers?: PublicMapUser[];
  showSocialAvatars?: boolean;
}

export const MapStage: React.FC<MapStageProps> = (props) => {
  const canUseAmapJs = Boolean(props.config?.amapJsConfigured && props.config.amapJsKey);

  const mapNode =
    canUseAmapJs && props.config ? (
      <AmapLiveMap
        amapJsKey={props.config.amapJsKey}
        useSecurityProxy={props.config.useSecurityProxy}
        center={props.center}
        radius={props.radius}
        pois={props.pois}
        domains={props.domains}
        selectedPoi={props.selectedPoi}
        routePlan={props.routePlan}
        commercial={props.commercial}
        mode={props.mode}
        drawingPolygon={props.drawingPolygon}
        polygonPoints={props.polygonPoints}
        onAddPolygonPoint={props.onAddPolygonPoint}
        onSelectPoi={props.onSelectPoi}
        onMapClickCenter={props.onMapClickCenter}
        onLoadFallback={props.onSwitchToDemoFallback}
      />
    ) : (
      <DemoVectorMap {...props} />
    );

  return (
    <div style={{ position: 'relative', width: '100%', height: '100%' }}>
      {mapNode}
      {props.showSocialAvatars && props.socialUsers && props.socialUsers.length > 0 && (
        <div
          aria-label="地图 3D IP 形象图层"
          style={{
            position: 'absolute',
            inset: 0,
            pointerEvents: 'none',
            zIndex: 12,
            overflow: 'hidden',
          }}
        >
          {props.socialUsers.slice(0, 8).map((u, idx) => {
            const dx = (u.lng - props.center.lng) * 4200;
            const dy = (props.center.lat - u.lat) * 4800;
            const leftPct = Math.min(82, Math.max(18, 50 + dx * 0.12 + (idx % 2 === 0 ? -4 : 4)));
            const topPct = Math.min(78, Math.max(22, 50 + dy * 0.12));
            return (
              <div
                key={u.userId}
                style={{
                  position: 'absolute',
                  left: `${leftPct}%`,
                  top: `${topPct}%`,
                  transform: 'translate(-50%, -50%)',
                  pointerEvents: 'auto',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 4,
                  cursor: 'pointer',
                }}
                onClick={() => props.onMapClickCenter(u.lng, u.lat)}
                title={`${u.nickname} · ${u.interests.slice(0, 3).join(' / ')}`}
              >
                <div
                  style={{
                    borderRadius: 16,
                    padding: 3,
                    background: 'rgba(255, 255, 255, 0.92)',
                    boxShadow: '0 8px 24px rgba(29, 78, 216, 0.25)',
                    border: '2px solid #2563eb',
                  }}
                >
                  <Avatar3D config={u.avatarConfig} size={58} autoRotate interactive={false} />
                </div>
                <span
                  style={{
                    background: 'rgba(15, 23, 42, 0.84)',
                    color: '#ffffff',
                    fontSize: 11,
                    fontWeight: 700,
                    padding: '2px 8px',
                    borderRadius: 999,
                    whiteSpace: 'nowrap',
                  }}
                >
                  {u.nickname.split('·')[0].trim()}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
