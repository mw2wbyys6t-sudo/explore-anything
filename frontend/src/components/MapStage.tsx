import React from 'react';
import type {
  CityVectorFeature,
  CommercialAnalysisResult,
  DomainMeta,
  RoutePlanResult,
  RuntimeConfigInfo,
  UnifiedPoi,
} from '../types';
import { AmapLiveMap } from './AmapLiveMap';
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
}

export const MapStage: React.FC<MapStageProps> = (props) => {
  const canUseAmapJs = Boolean(props.config?.amapJsConfigured && props.config.amapJsKey);

  if (canUseAmapJs && props.config) {
    return (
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
    );
  }

  return <DemoVectorMap {...props} />;
};
