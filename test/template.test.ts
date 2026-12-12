import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LOCALES, STRINGS } from '../src/i18n.ts';

describe('page template', () => {
  it('has a string for every placeholder', () => {
    const names = [...readFileSync('index.html', 'utf8').matchAll(/__([a-zA-Z0-9_]+)__/g)]
      .map((m) => m[1]!)
      .filter((n) => n !== 'LANG');
    expect(names.length).toBeGreaterThan(5);
    for (const name of names) {
      // The build only replaces letters and digits.
      expect(name).toMatch(/^[a-zA-Z0-9]+$/);
      for (const l of LOCALES) expect(STRINGS[l], `${l} ${name}`).toHaveProperty(name);
    }
  });
});
