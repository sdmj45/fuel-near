import { describe, expect, it } from 'vitest';
import { STRINGS, LOCALES } from '../src/i18n.ts';
import {
  around,
  cheapestId,
  distanceKm,
  inBox,
  parseStations,
  queryUrl,
  tierOf,
} from '../src/stations.ts';

const now = Date.parse('2026-12-12T12:00:00Z');
const row = (id: number, price: unknown, maj: string, extra = {}) => ({
  id,
  adresse: '1 rue Test',
  cp: '75001',
  ville: 'Paris',
  geom: { lat: 48.86, lon: 2.35 },
  gazole_prix: price,
  gazole_maj: maj,
  ...extra,
});

describe('stations', () => {
  it('builds the area clauses, longitude first in a point', () => {
    const where = (area: string) => new URL(queryUrl('gazole', area)).searchParams.get('where');
    expect(where(inBox({ south: 48.8, west: 2.2, north: 48.9, east: 2.5 }))).toBe(
      '(in_bbox(geom, 48.80000, 2.20000, 48.90000, 2.50000)) and gazole_prix is not null',
    );
    expect(where(around(48.8566, 2.3522, 5))).toBe(
      "(within_distance(geom, geom'POINT(2.35220 48.85660)', 5km)) and gazole_prix is not null",
    );
  });

  it('sorts by price and drops unusable rows', () => {
    const out = parseStations(
      [
        row(1, 1.9, '2026-12-12T08:00:00Z'),
        row(2, '1.75', '2026-12-11T08:00:00Z'),
        row(3, 0.01, '2026-12-12T08:00:00Z'), // implausible
        row(4, 1.5, '2026-10-01T08:00:00Z'), // older than 30 days
        row(5, 1.6, '2026-12-12T08:00:00Z', { geom: null }),
      ],
      'gazole',
      48.8566,
      2.3522,
      now,
    );
    expect(out.map((s) => s.id)).toEqual(['2', '1']);
  });

  it('never calls a week-old price the cheapest', () => {
    const out = parseStations(
      [row(1, 1.5, '2026-11-30T08:00:00Z'), row(2, 1.8, '2026-12-12T08:00:00Z')],
      'gazole',
      48.86,
      2.35,
      now,
    );
    expect(cheapestId(out, now)).toBe('2');
  });

  it('colours prices by the gap to the cheapest', () => {
    expect([1.86, 1.91, 1.92, 1.98, 1.99].map((p) => tierOf(p, 1.86))).toEqual([
      'low',
      'low',
      'mid',
      'mid',
      'high',
    ]);
  });

  it('lists every fuel sold, and only temporary shortages', () => {
    const [s] = parseStations(
      [
        row(1, 1.9, '2026-12-12T08:00:00Z', {
          sp98_prix: '2.05',
          sp98_maj: '2026-12-12T07:00:00Z',
          e10_rupture_type: 'temporaire',
          gplc_rupture_type: 'definitive',
          services_service: ['Wifi'],
          pop: 'A',
        }),
      ],
      'gazole',
      48.86,
      2.35,
      now,
    );
    expect(s?.prices.map((p) => p.fuel)).toEqual(['gazole', 'sp98']);
    expect(s?.out).toEqual(['e10']);
    expect([s?.services, s?.highway]).toEqual([['Wifi'], true]);
  });

  it('measures distance', () => {
    expect(distanceKm(48.8566, 2.3522, 45.764, 4.8357)).toBeCloseTo(392, -1);
  });

  it('has every string in every language', () => {
    for (const l of LOCALES) expect(Object.keys(STRINGS[l])).toEqual(Object.keys(STRINGS.fr));
  });
});
