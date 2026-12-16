import React, { useEffect, useRef, useState } from 'react';
import type { CommercialAnalysisResult, DomainMeta, RoutePlanResult, UnifiedPoi } from '../types';

declare global {
  interface Window {
    _AMapSecurityConfig?: {
      serviceHost?: string;
      securityJsCode?: string;
    };
    AMap?: any;
  }
}

interface AmapLiveMapProps {
  amapJsKey: string;
  useSecurityProxy: boolean;
  center: { lng: number; lat: number };
  radius: number;
  pois: UnifiedPoi[];
  domains: DomainMeta[];
  selectedPoi: UnifiedPoi | null;
  routePlan: RoutePlanResult | null;
  commercial: CommercialAnalysisResult | null;
  mode: 'explorer' | 'commercial';
  drawingPolygon: boolean;
  polygonPoints: Array<[number, number]>;
  onAddPolygonPoint: (pt: [number, number]) => void;
  onSelectPoi: (poi: UnifiedPoi) => void;
  onMapClickCenter: (lng: number, lat: number) => void;
  onLoadFallback: () => void;
}

export const AmapLiveMap: React.FC<AmapLiveMapProps> = ({
  amapJsKey,
  useSecurityProxy,
  center,
  radius,
  pois,
  domains,
  selectedPoi,
  routePlan,
  commercial,
  mode,
  drawingPolygon,
  polygonPoints,
  onAddPolygonPoint,
  onSelectPoi,
  onMapClickCenter,
  onLoadFallback,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<any>(null);
  const overlaysRef = useRef<any[]>([]);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function loadScript() {
      if (useSecurityProxy) {
        window._AMapSecurityConfig = {
          serviceHost: `${window.location.origin}/_AMapService`,
        };
      }
      if (window.AMap) {
        if (!cancelled) setReady(true);
        return;
      }

      const existing = document.getElementById('amap-js-sdk');
      if (existing) {
        existing.addEventListener('load', () => !cancelled && setReady(true));
        return;
      }

      const script = document.createElement('script');
      script.id = 'amap-js-sdk';
      script.src = `https://webapi.amap.com/maps?v=2.0&key=${encodeURIComponent(amapJsKey)}&plugin=AMap.Scale,AMap.ToolBar`;
      script.async = true;
      script.onload = () => {
        if (!cancelled) setReady(true);
      };
      script.onerror = () => {
        if (!cancelled) onLoadFallback();
      };
      document.head.appendChild(script);
    }

    loadScript();
    return () => {
      cancelled = true;
    };
  }, [amapJsKey, useSecurityProxy, onLoadFallback]);

  const initialCenterRef = useRef(center);

  useEffect(() => {
    if (!ready || !containerRef.current || !window.AMap || mapRef.current) return;
    const AMap = window.AMap;
    const map = new AMap.Map(containerRef.current, {
      zoom: 14,
      center: [initialCenterRef.current.lng, initialCenterRef.current.lat],
      viewMode: '3D',
      pitch: 30,
      mapStyle: 'amap://styles/whitesmoke',
    });
    map.addControl(new AMap.Scale());
    map.addControl(new AMap.ToolBar({ position: 'RB' }));
    mapRef.current = map;

    return () => {
      map.destroy();
      mapRef.current = null;
    };
  }, [ready]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const handler = (ev: any) => {
      const lng = Number(ev.lnglat.getLng().toFixed(6));
      const lat = Number(ev.lnglat.getLat().toFixed(6));
      if (drawingPolygon) {
        onAddPolygonPoint([lng, lat]);
      } else {
        onMapClickCenter(lng, lat);
      }
    };
    map.on('click', handler);
    return () => {
      map.off('click', handler);
    };
  }, [drawingPolygon, onAddPolygonPoint, onMapClickCenter, ready]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.setCenter([center.lng, center.lat]);
  }, [center.lng, center.lat]);

  useEffect(() => {
    const map = mapRef.current;
    const AMap = window.AMap;
    if (!map || !AMap) return;

    overlaysRef.current.forEach((o) => map.remove(o));
    overlaysRef.current = [];

    const domainColorMap = new Map(domains.map((d) => [d.id, d.color]));

    const circle = new AMap.Circle({
      center: [center.lng, center.lat],
      radius,
      strokeColor: mode === 'commercial' ? '#C2532B' : '#0F5CE0',
      strokeWeight: 1.5,
      strokeStyle: 'dashed',
      fillColor: mode === 'commercial' ? '#C2532B' : '#0F5CE0',
      fillOpacity: 0.06,
    });
    map.add(circle);
    overlaysRef.current.push(circle);

    if (polygonPoints.length >= 2) {
      const poly = new AMap.Polygon({
        path: polygonPoints,
        strokeColor: '#0E7C66',
        strokeWeight: 2,
        fillColor: '#0E7C66',
        fillOpacity: 0.14,
      });
      map.add(poly);
      overlaysRef.current.push(poly);
    }

    if (routePlan && routePlan.polyline.length >= 2) {
      const line = new AMap.Polyline({
        path: routePlan.polyline,
        strokeColor: '#0F5CE0',
        strokeWeight: 5,
        strokeOpacity: 0.9,
        showDir: true,
      });
      map.add(line);
      overlaysRef.current.push(line);
    }

    if (mode === 'commercial' && commercial) {
      commercial.recommendedSpots.forEach((spot, idx) => {
        const marker = new AMap.Marker({
          position: [spot.lng, spot.lat],
          content: `<div style="background:#C2532B;color:#fff;padding:4px 8px;border-radius:999px;font-size:11px;font-weight:700;border:2px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,0.2);">推荐落位 ${idx + 1}</div>`,
          offset: new AMap.Pixel(-24, -14),
        });
        map.add(marker);
        overlaysRef.current.push(marker);
      });
    }

    pois.forEach((poi) => {
      const color = domainColorMap.get(poi.domain) || '#0F5CE0';
      const isSelected = selectedPoi?.id === poi.id;
      const ring = poi.noveltyLevel === 'blindspot' ? 'box-shadow:0 0 0 3px rgba(14,124,102,0.45);' : '';
      const marker = new AMap.Marker({
        position: [poi.lng, poi.lat],
        content: `<div style="display:flex;align-items:center;gap:4px;cursor:pointer;">
          <span style="width:${isSelected ? 18 : 14}px;height:${isSelected ? 18 : 14}px;border-radius:50%;background:${color};border:2px solid #fff;${ring}"></span>
          <span style="background:${isSelected ? '#141A21' : 'rgba(255,255,255,0.92)'};color:${isSelected ? '#fff' : '#141A21'};padding:2px 6px;border-radius:5px;font-size:11px;font-weight:600;white-space:nowrap;border:1px solid rgba(0,0,0,0.1);">${poi.name}</span>
        </div>`,
        offset: new AMap.Pixel(-8, -8),
      });
      marker.on('click', () => onSelectPoi(poi));
      map.add(marker);
      overlaysRef.current.push(marker);
    });
  }, [center, radius, pois, domains, selectedPoi, routePlan, commercial, mode, polygonPoints, onSelectPoi, ready]);

  return <div ref={containerRef} style={{ width: '100%', height: '100%' }} />;
};
