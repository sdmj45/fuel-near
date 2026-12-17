import { describe, expect, it } from 'vitest';
import { corridorBoxes, onRoute, routeUrl, type LonLat } from '../src/route.ts';

// Due east along the 48th parallel, about 74 km.
const line: LonLat[] = Array.from({ length: 11 }, (_, i) => [2 + i / 10, 48]);

describe('route', () => {
  it('asks for longitude first', () => {
    const q = new URL(routeUrl([2.35, 48.85], [4.83, 45.76])).searchParams;
    expect(q.get('start')).toBe('2.35,48.85');
    expect(q.get('end')).toBe('4.83,45.76');
  });

  it('measures distance from the route and position along it', () => {
    const r = onRoute(48.009, 2.5, line);
    expect(r.off).toBeCloseTo(1, 1);
    expect(r.along).toBeCloseTo(37.2, 0);
    // Beyond the end, the distance is to the last point.
    expect(onRoute(48, 3.2, line).off).toBeCloseTo(14.9, 0);
  });

  it('covers the whole route with padded boxes', () => {
    const boxes = corridorBoxes(line, 2, 25);
    expect(boxes.length).toBeGreaterThan(1);
    expect(boxes[0]!.west).toBeLessThan(2);
    expect(boxes.at(-1)!.east).toBeGreaterThan(3);
    for (const [lon] of line) expect(boxes.some((b) => b.west < lon && lon < b.east)).toBe(true);
  });
});

describe('route kinds', () => {
  it('asks for no motorway on the toll-free road only', () => {
    const u = (k: 'fast' | 'free') => new URL(routeUrl([2, 48], [4, 45], k)).searchParams;
    expect(u('fast').get('constraints')).toBeNull();
    expect(JSON.parse(u('free').get('constraints')!)).toMatchObject({
      constraintType: 'banned',
      key: 'wayType',
      value: 'autoroute',
    });
  });
});
