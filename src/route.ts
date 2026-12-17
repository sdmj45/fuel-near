// Driving route (IGN Géoplateforme, no key) and which stations lie along it.
import type { Box } from './stations.ts';

/** GeoJSON order. */
export type LonLat = [number, number];

/** Stations this close to the route (straight line) count as "on the way". */
export const CORRIDOR_KM = 2;

/** Which road to ask for: the fastest, or one that keeps off motorways (so off their tolls). */
export type RouteKind = 'fast' | 'free';

export function routeUrl(from: LonLat, to: LonLat, kind: RouteKind = 'fast'): string {
  const q = new URLSearchParams({
    resource: 'bdtopo-osrm',
    start: from.join(','),
    end: to.join(','),
    profile: 'car',
    optimization: 'fastest',
    getSteps: 'false',
    geometryFormat: 'geojson',
  });
  if (kind === 'free')
    q.set(
      'constraints',
      JSON.stringify({
        constraintType: 'banned',
        key: 'wayType',
        operator: '=',
        value: 'autoroute',
      }),
    );
  return `https://data.geopf.fr/navigation/itineraire?${q}`;
}

const KM_PER_DEG = 111.2;
const lonScale = (lat: number) => KM_PER_DEG * Math.cos((lat * Math.PI) / 180);

/**
 * Boxes covering the corridor, one per stretch of about `stepKm`: the data service cannot filter
 * by distance to a line.
 */
export function corridorBoxes(line: LonLat[], padKm: number, stepKm: number): Box[] {
  const boxes: Box[] = [];
  let group: LonLat[] = [];
  let length = 0;
  const flush = () => {
    const lons = group.map((p) => p[0]);
    const lats = group.map((p) => p[1]);
    const padLat = padKm / KM_PER_DEG;
    const padLon = padKm / lonScale(lats[0]!);
    boxes.push({
      south: Math.min(...lats) - padLat,
      west: Math.min(...lons) - padLon,
      north: Math.max(...lats) + padLat,
      east: Math.max(...lons) + padLon,
    });
  };
  line.forEach((p, i) => {
    const prev = line[i - 1];
    if (prev)
      length += Math.hypot((p[0] - prev[0]) * lonScale(p[1]), (p[1] - prev[1]) * KM_PER_DEG);
    group.push(p);
    if (length >= stepKm || i === line.length - 1) {
      flush();
      group = [p];
      length = 0;
    }
  });
  return boxes;
}

/** How far a point is from the route, and how far along the route that closest spot is. */
export function onRoute(lat: number, lon: number, line: LonLat[]): { off: number; along: number } {
  const kx = lonScale(lat);
  let off = Infinity;
  let along = 0;
  let done = 0;
  for (let i = 1; i < line.length; i++) {
    // Flat coordinates in km, with the point at the origin.
    const ax = (line[i - 1]![0] - lon) * kx;
    const ay = (line[i - 1]![1] - lat) * KM_PER_DEG;
    const dx = (line[i]![0] - lon) * kx - ax;
    const dy = (line[i]![1] - lat) * KM_PER_DEG - ay;
    const len2 = dx * dx + dy * dy;
    const f = len2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2)) : 0;
    const d = Math.hypot(ax + f * dx, ay + f * dy);
    const len = Math.sqrt(len2);
    if (d < off) {
      off = d;
      along = done + f * len;
    }
    done += len;
  }
  return { off, along };
}
