import { describe, expect, it } from 'vitest';
import { serviceIcon, sortServices } from '../src/services.ts';

describe('services', () => {
  it('orders known services, drops duplicates, keeps unknown last', () => {
    expect(sortServices(['Wifi', 'Inconnu', 'Boutique alimentaire', 'Wifi'])).toEqual([
      'Boutique alimentaire',
      'Wifi',
      'Inconnu',
    ]);
  });
  it('matches straight apostrophes and falls back to a dot', () => {
    expect(serviceIcon("Vente d'additifs carburants")).toBe('🧴');
    expect(serviceIcon('Inconnu')).toBe('•');
  });
});
