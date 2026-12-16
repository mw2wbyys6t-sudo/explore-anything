import React, { useCallback, useMemo, useRef, useState } from 'react';
import type {
  CityVectorFeature,
  CommercialAnalysisResult,
  DomainMeta,
  RoutePlanResult,
  UnifiedPoi,
} from '../types';

interface DemoVectorMapProps {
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
}

export const DemoVectorMap: React.FC<DemoVectorMapProps> = ({
  center,
  radius,
  vector,
  pois,
  domains,
  selectedPoi,
  hoveredPoiId,
  trailIds,
  routePlan,
  commercial,
  mode,
  showHeatmap,
  drawingPolygon,
  polygonPoints,
  onAddPolygonPoint,
  onSelectPoi,
  onHoverPoi,
  onMapClickCenter,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState({ width: 1200, height: 800 });
  const [zoom, setZoom] = useState(14);
  const [panState, setPanState] = useState({
    baseLng: center.lng,
    baseLat: center.lat,
    lng: center.lng,
    lat: center.lat,
  });

  const panCenter = useMemo(
    () =>
      panState.baseLng === center.lng && panState.baseLat === center.lat
        ? { lng: panState.lng, lat: panState.lat }
        : center,
    [center, panState.baseLat, panState.baseLng, panState.lat, panState.lng]
  );

  const setPanCenter = useCallback(
    (next: { lng: number; lat: number }) => {
      setPanState({
        baseLng: center.lng,
        baseLat: center.lat,
        lng: next.lng,
        lat: next.lat,
      });
    },
    [center.lng, center.lat]
  );

  const dragState = useRef<{
    active: boolean;
    moved: boolean;
    startX: number;
    startY: number;
    origLng: number;
    origLat: number;
  }>({ active: false, moved: false, startX: 0, startY: 0, origLng: center.lng, origLat: center.lat });

  React.useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setSize({ width: rect.width, height: rect.height });
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Pixels per degree at current zoom (Web Mercator approximation)
  const pxPerDegLat = useMemo(() => (256 * Math.pow(2, zoom)) / 170, [zoom]);
  const cosLat = useMemo(() => Math.cos((panCenter.lat * Math.PI) / 180), [panCenter.lat]);
  const pxPerDegLng = pxPerDegLat * cosLat;

  const project = useCallback(
    (lng: number, lat: number): [number, number] => {
      const x = size.width / 2 + (lng - panCenter.lng) * pxPerDegLng;
      const y = size.height / 2 - (lat - panCenter.lat) * pxPerDegLat;
      return [x, y];
    },
    [panCenter, pxPerDegLat, pxPerDegLng, size.height, size.width]
  );

  const unproject = useCallback(
    (x: number, y: number): [number, number] => {
      const lng = panCenter.lng + (x - size.width / 2) / pxPerDegLng;
      const lat = panCenter.lat - (y - size.height / 2) / pxPerDegLat;
      return [Number(lng.toFixed(6)), Number(lat.toFixed(6))];
    },
    [panCenter, pxPerDegLat, pxPerDegLng, size.height, size.width]
  );

  // Convert meters to pixels at current latitude/zoom
  const radiusPx = useMemo(() => {
    const degLat = radius / 111320;
    return degLat * pxPerDegLat;
  }, [radius, pxPerDegLat]);

  const domainColorMap = useMemo(() => {
    const map = new Map<string, string>();
    domains.forEach((d) => map.set(d.id, d.color));
    return map;
  }, [domains]);

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return;
    dragState.current = {
      active: true,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      origLng: panCenter.lng,
      origLat: panCenter.lat,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!dragState.current.active) return;
    const dx = e.clientX - dragState.current.startX;
    const dy = e.clientY - dragState.current.startY;
    if (Math.hypot(dx, dy) > 4) {
      dragState.current.moved = true;
    }
    if (dragState.current.moved && !drawingPolygon) {
      setPanCenter({
        lng: dragState.current.origLng - dx / pxPerDegLng,
        lat: dragState.current.origLat + dy / pxPerDegLat,
      });
    }
  };

  const handlePointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    const wasMoved = dragState.current.moved;
    dragState.current.active = false;
    if (!wasMoved) {
      const rect = e.currentTarget.getBoundingClientRect();
      const [lng, lat] = unproject(e.clientX - rect.left, e.clientY - rect.top);
      if (drawingPolygon) {
        onAddPolygonPoint([lng, lat]);
      } else if ((e.target as HTMLElement).dataset.mapBg === 'true') {
        onMapClickCenter(lng, lat);
      }
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    const delta = e.deltaY > 0 ? -0.35 : 0.35;
    setZoom((z) => Math.max(11.5, Math.min(16.5, Number((z + delta).toFixed(2)))));
  };

  const [centerPxX, centerPxY] = project(center.lng, center.lat);

  // Grid lines for cartographic texture
  const graticuleLines = useMemo(() => {
    const lines: Array<{ x1: number; y1: number; x2: number; y2: number; key: string }> = [];
    const step = 0.01;
    const baseLng = Math.floor(panCenter.lng / step) * step;
    const baseLat = Math.floor(panCenter.lat / step) * step;
    for (let i = -6; i <= 6; i++) {
      const lng = baseLng + i * step;
      const [x] = project(lng, panCenter.lat);
      lines.push({ x1: x, y1: 0, x2: x, y2: size.height, key: `v-${i}` });
      const lat = baseLat + i * step;
      const [, y] = project(panCenter.lng, lat);
      lines.push({ x1: 0, y1: y, x2: size.width, y2: y, key: `h-${i}` });
    }
    return lines;
  }, [panCenter, project, size.height, size.width]);

  return (
    <div
      ref={containerRef}
      onWheel={handleWheel}
      style={{
        width: '100%',
        height: '100%',
        position: 'relative',
        background: '#ECE8DF',
        cursor: drawingPolygon ? 'crosshair' : 'grab',
        userSelect: 'none',
      }}
    >
      <svg
        width={size.width}
        height={size.height}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        style={{ display: 'block' }}
      >
        <defs>
          <radialGradient id="oppGlowCommercial" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#C2532B" stopOpacity="0.28" />
            <stop offset="65%" stopColor="#C2532B" stopOpacity="0.08" />
            <stop offset="100%" stopColor="#C2532B" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="oppGlowExplorer" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#0E7C66" stopOpacity="0.24" />
            <stop offset="70%" stopColor="#0F5CE0" stopOpacity="0.06" />
            <stop offset="100%" stopColor="#0F5CE0" stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* Background */}
        <rect x={0} y={0} width={size.width} height={size.height} fill="#ECE8DF" data-map-bg="true" />

        {/* Subtle Graticule */}
        {graticuleLines.map((line) => (
          <line
            key={line.key}
            x1={line.x1}
            y1={line.y1}
            x2={line.x2}
            y2={line.y2}
            stroke="#E1DCD0"
            strokeWidth={1}
            pointerEvents="none"
          />
        ))}

        {/* Parks */}
        {vector?.parks.map((park) => {
          const pts = park.points.map(([lng, lat]) => project(lng, lat).join(',')).join(' ');
          const [lx, ly] = project(park.points[0][0], park.points[0][1]);
          return (
            <g key={park.name} pointerEvents="none">
              <polygon points={pts} fill="#D9E8D3" stroke="#BFCFBA" strokeWidth={1.2} />
              <text x={lx + 18} y={ly + 20} fontSize={11} fill="#4D704A" fontWeight={600}>
                {park.name}
              </text>
            </g>
          );
        })}

        {/* Water */}
        {vector?.water.map((w) => {
          const pts = w.points.map(([lng, lat]) => project(lng, lat).join(',')).join(' ');
          const [lx, ly] = project(w.points[0][0], w.points[0][1]);
          return (
            <g key={w.name} pointerEvents="none">
              {w.closed ? (
                <polygon points={pts} fill="#CBE2EE" stroke="#A8CCE0" strokeWidth={1.5} />
              ) : (
                <polyline
                  points={pts}
                  fill="none"
                  stroke="#C2DCEB"
                  strokeWidth={14}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}
              <text x={lx + 12} y={ly + 14} fontSize={11.5} fill="#43748F" fontWeight={600}>
                {w.name}
              </text>
            </g>
          );
        })}

        {/* Roads */}
        {vector?.roads.map((road) => {
          const pts = road.points.map(([lng, lat]) => project(lng, lat).join(',')).join(' ');
          const mid = road.points[Math.floor(road.points.length / 2)];
          const [mx, my] = project(mid[0], mid[1]);
          return (
            <g key={road.name} pointerEvents="none">
              <polyline
                points={pts}
                fill="none"
                stroke="#D6CFC2"
                strokeWidth={road.width * 3.4}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <polyline
                points={pts}
                fill="none"
                stroke="#FFFFFF"
                strokeWidth={road.width * 2.2}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <text
                x={mx + 6}
                y={my - 6}
                fontSize={10.5}
                fill="#756E63"
                fontWeight={600}
                paintOrder="stroke"
                stroke="#ECE8DF"
                strokeWidth={3}
              >
                {road.name}
              </text>
            </g>
          );
        })}

        {/* Metro Stations */}
        {vector?.metros.map((m) => {
          const [mx, my] = project(m.lng, m.lat);
          return (
            <g key={m.name} pointerEvents="none">
              <rect x={mx - 8} y={my - 8} width={16} height={16} rx={4} fill="#354659" />
              <text x={mx} y={my + 3.5} textAnchor="middle" fontSize={9.5} fill="#FFFFFF" fontWeight={700}>
                M
              </text>
              <text
                x={mx + 12}
                y={my + 3}
                fontSize={10}
                fill="#445261"
                fontWeight={600}
                paintOrder="stroke"
                stroke="#ECE8DF"
                strokeWidth={2.5}
              >
                {m.name}
              </text>
            </g>
          );
        })}

        {/* Heatmap / Opportunity Aura */}
        {(showHeatmap || mode === 'commercial') &&
          pois.map((poi) => {
            const [px, py] = project(poi.lng, poi.lat);
            return (
              <circle
                key={`aura-${poi.id}`}
                cx={px}
                cy={py}
                r={mode === 'commercial' ? 68 : 54}
                fill={mode === 'commercial' ? 'url(#oppGlowCommercial)' : 'url(#oppGlowExplorer)'}
                pointerEvents="none"
              />
            );
          })}

        {/* Exploration Radius Ring */}
        <g pointerEvents="none">
          <circle
            cx={centerPxX}
            cy={centerPxY}
            r={radiusPx}
            fill={mode === 'commercial' ? 'rgba(194, 83, 43, 0.05)' : 'rgba(15, 92, 224, 0.05)'}
            stroke={mode === 'commercial' ? '#C2532B' : '#0F5CE0'}
            strokeWidth={1.5}
            strokeDasharray="6 5"
          />
          <circle cx={centerPxX} cy={centerPxY} r={5} fill={mode === 'commercial' ? '#C2532B' : '#0F5CE0'} />
          <circle
            cx={centerPxX}
            cy={centerPxY}
            r={11}
            fill="none"
            stroke={mode === 'commercial' ? '#C2532B' : '#0F5CE0'}
            strokeWidth={1.5}
            strokeOpacity={0.5}
          />
        </g>

        {/* Drawn Polygon */}
        {polygonPoints.length > 0 && (
          <g pointerEvents="none">
            <polygon
              points={polygonPoints.map(([lng, lat]) => project(lng, lat).join(',')).join(' ')}
              fill="rgba(14, 124, 102, 0.12)"
              stroke="#0E7C66"
              strokeWidth={2}
              strokeDasharray="5 4"
            />
            {polygonPoints.map(([lng, lat], idx) => {
              const [px, py] = project(lng, lat);
              return <circle key={`poly-${idx}`} cx={px} cy={py} r={4.5} fill="#0E7C66" stroke="#fff" strokeWidth={1.5} />;
            })}
          </g>
        )}

        {/* Planned Route Polyline */}
        {routePlan && routePlan.polyline.length >= 2 && (
          <polyline
            points={routePlan.polyline.map(([lng, lat]) => project(lng, lat).join(',')).join(' ')}
            fill="none"
            stroke="#0F5CE0"
            strokeWidth={3.5}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray="7 5"
            pointerEvents="none"
          />
        )}

        {/* Commercial Recommended Micro-Locations */}
        {mode === 'commercial' &&
          commercial?.recommendedSpots.map((spot, idx) => {
            const [sx, sy] = project(spot.lng, spot.lat);
            return (
              <g key={spot.name} pointerEvents="none">
                <circle cx={sx} cy={sy} r={16} fill="rgba(194, 83, 43, 0.16)" stroke="#C2532B" strokeWidth={1.5} strokeDasharray="3 3" />
                <circle cx={sx} cy={sy} r={7} fill="#C2532B" stroke="#FFFFFF" strokeWidth={2} />
                <text
                  x={sx + 13}
                  y={sy + 4}
                  fontSize={11}
                  fontWeight={700}
                  fill="#9E3A17"
                  paintOrder="stroke"
                  stroke="#FFFFFF"
                  strokeWidth={3}
                >
                  推荐落位 {idx + 1} · {spot.score}分
                </text>
              </g>
            );
          })}

        {/* POI Markers */}
        {pois.map((poi) => {
          const [px, py] = project(poi.lng, poi.lat);
          const isSelected = selectedPoi?.id === poi.id;
          const isHovered = hoveredPoiId === poi.id;
          const trailIndex = trailIds.indexOf(poi.id);
          const color = domainColorMap.get(poi.domain) || '#0F5CE0';
          const isBlindspot = poi.noveltyLevel === 'blindspot';

          return (
            <g
              key={poi.id}
              transform={`translate(${px}, ${py})`}
              style={{ cursor: 'pointer' }}
              onClick={(e) => {
                e.stopPropagation();
                onSelectPoi(poi);
              }}
              onMouseEnter={() => onHoverPoi(poi.id)}
              onMouseLeave={() => onHoverPoi(null)}
            >
              {isBlindspot && (
                <circle cx={0} cy={0} r={isSelected ? 19 : 14} fill="none" stroke="#0E7C66" strokeWidth={1.8} strokeOpacity={0.75} />
              )}
              <circle
                cx={0}
                cy={0}
                r={isSelected || isHovered ? 11 : 8.5}
                fill={color}
                stroke="#FFFFFF"
                strokeWidth={2.2}
              />
              {trailIndex >= 0 ? (
                <text x={0} y={3.5} textAnchor="middle" fontSize={10} fontWeight={700} fill="#FFFFFF">
                  {trailIndex + 1}
                </text>
              ) : poi.commercialBadge ? (
                <circle cx={6} cy={-6} r={3.5} fill="#C2532B" stroke="#FFFFFF" strokeWidth={1.2} />
              ) : null}

              {(isSelected || isHovered || pois.length <= 14) && (
                <g transform="translate(12, 4)">
                  <rect
                    x={-3}
                    y={-12}
                    width={Math.min(180, poi.name.length * 10.5 + 14)}
                    height={19}
                    rx={5}
                    fill={isSelected ? '#141A21' : 'rgba(255,255,255,0.92)'}
                    stroke={isSelected ? '#141A21' : 'rgba(20,26,33,0.14)'}
                  />
                  <text
                    x={4}
                    y={1}
                    fontSize={11}
                    fontWeight={600}
                    fill={isSelected ? '#FFFFFF' : '#141A21'}
                  >
                    {poi.name.length > 14 ? `${poi.name.slice(0, 13)}…` : poi.name}
                  </text>
                </g>
              )}
            </g>
          );
        })}
      </svg>

      {/* Zoom Controls */}
      <div className="zoom-stack" aria-label="地图缩放控制">
        <button
          id="btn-map-zoom-in"
          type="button"
          className="zoom-btn"
          title="放大地图"
          onClick={() => setZoom((z) => Math.min(16.5, Number((z + 0.6).toFixed(2))))}
        >
          +
        </button>
        <button
          id="btn-map-zoom-out"
          type="button"
          className="zoom-btn"
          title="缩小地图"
          onClick={() => setZoom((z) => Math.max(11.5, Number((z - 0.6).toFixed(2))))}
        >
          −
        </button>
        <button
          id="btn-map-recenter"
          type="button"
          className="zoom-btn"
          title="回到探索中心"
          onClick={() => setPanCenter(center)}
          style={{ fontSize: 12 }}
        >
          ⌖
        </button>
      </div>

      {/* Bottom Legend */}
      <div className="map-legend-pill">
        <span className="legend-dot">
          <span className="legend-swatch" style={{ background: '#0E7C66' }} />
          盲区
        </span>
        <span className="legend-dot">
          <span className="legend-swatch" style={{ background: '#0F5CE0' }} />
          探索点
        </span>
        <span className="legend-dot">
          <span className="legend-swatch" style={{ background: '#C2532B' }} />
          商业线索
        </span>
      </div>
    </div>
  );
};
