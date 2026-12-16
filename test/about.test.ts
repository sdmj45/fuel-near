import { describe, expect, it } from 'vitest';
import { aboutHtml, aboutStats } from '../src/about.ts';

describe('about block', () => {
  it('counts stations and distinct names from the names file', () => {
    expect(aboutStats({ 1: 'A', 2: 'A', 3: 'B' })).toEqual({ named: 3, brands: 2 });
  });
  it('writes the counted figures, in every language', () => {
    const stats = { named: 1234, brands: 56 };
    for (const l of ['fr', 'en', 'zh-Hans'] as const) {
      const html = aboutHtml(l, stats, 'https://couyaya.com/');
      expect(html).toContain('href="https://couyaya.com/cards/"');
      expect(html.replace(/[  , ]/g, '')).toContain('1234');
      expect(html).toContain('56');
    }
  });
});
