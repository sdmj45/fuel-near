// The French government's fuel price feed (Licence Ouverte 2.0), queried straight from the browser.

export const FUELS = ['gazole', 'e10', 'sp98', 'sp95', 'e85', 'gplc'] as const;
export type Fuel = (typeof FUELS)[number];
/** Below this zoom the view holds too many stations to show as price tags. */
export const MIN_ZOOM = 12;

/** Choices for "the cheapest around me", in km. */
export const RADII = [2, 5, 10, 20] as const;

export interface Box {
  south: number;
  west: number;
  north: number;
  east: number;
}

const DATASET =
  'https://data.economie.gouv.fr/api/explore/v2.1/catalog/datasets/prix-des-carburants-en-france-flux-instantane-v2';

export interface Station {
  id: string;
  address: string;
  city: string;
  lat: number;
  lon: number;
  price: number;
  updated: number;
  /** Every fuel sold here, including the selected one. */
  prices: { fuel: Fuel; price: number; updated: number }[];
  /** Fuels the station says it is out of. */
  out: Fuel[];
  services: string[];
  highway: boolean;
  allDay: boolean;
  km: number;
  /** Set when searching along a route: km from the start, and km off the route. */
  along?: number;
  off?: number;
}

/** Where-clauses for queryUrl. */
export const inBox = (b: Box) =>
  `in_bbox(geom, ${[b.south, b.west, b.north, b.east].map((n) => n.toFixed(5)).join(', ')})`;
export const around = (lat: number, lon: number, km: number) =>
  `within_distance(geom, geom'POINT(${lon.toFixed(5)} ${lat.toFixed(5)})', ${km}km)`;

export function queryUrl(fuel: Fuel, area: string): string {
  const q = new URLSearchParams({
    where: `(${area}) and ${fuel}_prix is not null`,
    select: [
      'id,adresse,ville,cp,geom,pop,horaires_automate_24_24,services_service',
      ...FUELS.map((f) => `${f}_prix,${f}_maj,${f}_rupture_type`),
    ].join(','),
  });
  return `${DATASET}/exports/json?${q}`;
}

export function distanceKm(aLat: number, aLon: number, bLat: number, bLon: number): number {
  const rad = Math.PI / 180;
  const h =
    Math.sin(((bLat - aLat) * rad) / 2) ** 2 +
    Math.cos(aLat * rad) * Math.cos(bLat * rad) * Math.sin(((bLon - aLon) * rad) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

/** A price older than this is greyed out. */
export const STALE_MS = 48 * 3600_000;
/** Only a price this recent can be called the cheapest. */
export const TRUSTED_MS = 7 * 86_400_000;
/** Older than this and it is not shown at all. */
export const DROP_MS = 30 * 86_400_000;

export function parseStations(
  rows: unknown,
  fuel: Fuel,
  lat: number,
  lon: number,
  now: number,
): Station[] {
  if (!Array.isArray(rows)) return [];
  const out: Station[] = [];
  for (const r of rows as Record<string, unknown>[]) {
    const geom = r.geom as { lat?: number; lon?: number } | null;
    const price = Number(r[`${fuel}_prix`]);
    const updated = Date.parse(String(r[`${fuel}_maj`] ?? ''));
    // Reject missing or implausible values rather than show them as a bargain.
    if (typeof geom?.lat !== 'number' || typeof geom.lon !== 'number') continue;
    if (!(price > 0.3 && price < 5) || !(now - updated < DROP_MS)) continue;
    out.push({
      id: String(r.id),
      address: String(r.adresse ?? ''),
      city: `${r.cp ?? ''} ${r.ville ?? ''}`.trim(),
      lat: geom.lat,
      lon: geom.lon,
      price,
      updated,
      prices: FUELS.map((f) => ({
        fuel: f,
        price: Number(r[`${f}_prix`]),
        updated: Date.parse(String(r[`${f}_maj`] ?? '')),
      })).filter((x) => x.price > 0.3 && x.price < 5 && now - x.updated < DROP_MS),
      // "definitive" means the station never sells it: not worth showing as out of stock.
      out: FUELS.filter((f) => r[`${f}_rupture_type`] === 'temporaire'),
      services: Array.isArray(r.services_service) ? r.services_service.map(String) : [],
      highway: r.pop === 'A',
      allDay: r.horaires_automate_24_24 === 'Oui',
      km: distanceKm(lat, lon, geom.lat, geom.lon),
    });
  }
  return out.sort((a, b) => a.price - b.price || a.km - b.km);
}

export function cheapestId(stations: Station[], now: number): string | undefined {
  return stations.find((s) => now - s.updated < TRUSTED_MS)?.id;
}

export type Tier = 'low' | 'mid' | 'high';

/** Colour by how much more than the cheapest recent price: up to 5 c, up to 12 c, or more. */
export function tierOf(price: number, cheapest: number): Tier {
  const extra = Math.round((price - cheapest) * 1000) / 1000;
  if (extra <= 0.05) return 'low';
  return extra <= 0.12 ? 'mid' : 'high';
}
