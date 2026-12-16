export function haversineMeters(lng1: number, lat1: number, lng2: number, lat2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

export function estimateMinutes(distanceMeters: number, travelMode: 'walking' | 'bicycling' | 'driving'): number {
  const speedMetersPerMin = travelMode === 'walking' ? 75 : travelMode === 'bicycling' ? 230 : 520;
  return Math.max(1, Math.round(distanceMeters / speedMetersPerMin));
}

export function isPointInPolygon(lng: number, lat: number, polygon: Array<[number, number]>): boolean {
  if (polygon.length < 3) return true;
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i];
    const [xj, yj] = polygon[j];
    const intersect = yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function buildAmapMarkerUri(lng: number, lat: number, name: string): string {
  const qName = encodeURIComponent(name);
  return `https://uri.amap.com/marker?position=${lng},${lat}&name=${qName}&src=explore-anything&coordinate=gaode&callnative=1`;
}

export function buildAmapRouteUri(
  stops: Array<{ lng: number; lat: number; name: string }>,
  mode: 'walk' | 'ride' | 'car' | 'bus' = 'walk'
): string {
  if (stops.length < 2) {
    const single = stops[0];
    return single ? buildAmapMarkerUri(single.lng, single.lat, single.name) : 'https://ditu.amap.com';
  }
  const start = stops[0];
  const end = stops[stops.length - 1];
  return `https://uri.amap.com/navigation?from=${start.lng},${start.lat},${encodeURIComponent(
    start.name
  )}&to=${end.lng},${end.lat},${encodeURIComponent(end.name)}&mode=${mode}&policy=1&src=explore-anything&coordinate=gaode&callnative=1`;
}
