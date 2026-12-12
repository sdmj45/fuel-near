import { describe, expect, it } from 'vitest';
import { canStop, navUrl } from '../src/nav.ts';

const q = (url: string) => new URL(url).searchParams;

describe('navigation links', () => {
  it('puts the station as a stop on the way with Google Maps', () => {
    const p = q(navUrl('google', '45.76,4.83', '48.85,2.35', '47.0,3.1'));
    expect(p.get('destination')).toBe('45.76,4.83');
    expect(p.get('origin')).toBe('48.85,2.35');
    expect(p.get('waypoints')).toBe('47.0,3.1');
    expect(canStop('google')).toBe(true);
  });

  it('sends Waze and Apple Plans to a single place', () => {
    expect(q(navUrl('waze', '47.0,3.1')).get('ll')).toBe('47.0,3.1');
    expect(q(navUrl('waze', '47.0,3.1')).get('navigate')).toBe('yes');
    expect(q(navUrl('apple', '47.0,3.1')).get('daddr')).toBe('47.0,3.1');
    expect(canStop('waze')).toBe(false);
  });
});
