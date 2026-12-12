import { describe, expect, it } from 'vitest';
import { seoLinks } from '../src/seo.ts';

describe('seoLinks', () => {
  it('self-referencing canonical, three hreflang + x-default', () => {
    const h = seoLinks('https://couyaya.com/', '/fuel/', 'en');
    expect(h).toContain('rel="canonical" href="https://couyaya.com/fuel/en/"');
    for (const l of ['fr', 'en', 'zh-Hans'])
      expect(h).toContain(`hreflang="${l}" href="https://couyaya.com/fuel/${l}/"`);
    expect(h).toContain('hreflang="x-default" href="https://couyaya.com/fuel/fr/"');
  });
});
