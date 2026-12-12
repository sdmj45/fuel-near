import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { brandOf } from '../src/brands.ts';

describe('brands', () => {
  it('recognises the common spellings', () => {
    expect(brandOf('Total Access').logo).toBe('total');
    expect(brandOf('E.Leclerc').logo).toBe('leclerc');
    expect(brandOf('Station Super U').letter).toBe('U');
    expect(brandOf('Carrefour Market').letter).toBe('C');
  });

  it('does not confuse lookalikes', () => {
    expect(brandOf('Relais du Bellevue').letter).toBe('⛽');
    expect(brandOf(undefined).letter).toBe('⛽');
  });

  it('has a file for every logo it names', () => {
    for (const n of ['Total', 'Intermarché', 'Leclerc', 'Esso', 'Avia', 'Auchan', 'Eni', 'Élan'])
      expect(existsSync(`public/logos/${brandOf(n).logo}.svg`), n).toBe(true);
  });
});
