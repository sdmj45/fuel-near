// Which brand a station name belongs to. Brands without a logo file get a lettered badge.

export interface Brand {
  /** File name in /fuel/logos/. */
  logo?: string;
  letter: string;
  color: string;
}

const BRANDS: [RegExp, Brand][] = [
  [/total/i, { logo: 'total', letter: 'T', color: '#e2001a' }],
  [/intermarch/i, { logo: 'intermarche', letter: 'I', color: '#e2001a' }],
  [/leclerc/i, { logo: 'leclerc', letter: 'L', color: '#0066b3' }],
  [/\besso\b/i, { logo: 'esso', letter: 'E', color: '#0c479d' }],
  [/\bavia\b/i, { logo: 'avia', letter: 'A', color: '#e2001a' }],
  [/auchan/i, { logo: 'auchan', letter: 'A', color: '#e2001a' }],
  [/\beni\b|\bagip\b/i, { logo: 'eni', letter: 'e', color: '#8a6d00' }],
  [/(^|\s)[eé]lan\b/i, { logo: 'elan', letter: 'E', color: '#1d5128' }],
  [/carrefour/i, { letter: 'C', color: '#004e9f' }],
  [/\b(super|hyper|march[ée]|station) u\b|\bu express\b|^u\b/i, { letter: 'U', color: '#d6001c' }],
  [/netto/i, { letter: 'N', color: '#8a6d00' }],
  [/shell/i, { letter: 'S', color: '#c8102e' }],
  [/\bbp\b/i, { letter: 'BP', color: '#00703c' }],
  [/dyneff/i, { letter: 'D', color: '#0a5ca8' }],
];

const UNKNOWN: Brand = { letter: '⛽', color: '#12365b' };

export const brandOf = (name: string | undefined): Brand =>
  (name && BRANDS.find(([re]) => re.test(name))?.[1]) || UNKNOWN;
