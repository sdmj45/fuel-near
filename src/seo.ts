import { LOCALES, type Locale } from './i18n.ts';

/** Canonical + hreflang links for /fuel/<lang>/ (self-referencing canonical, x-default = fr). */
export function seoLinks(site: string, base: string, lang: Locale): string {
  const url = (l: Locale) => `${site.replace(/\/$/, '')}${base}${l}/`;
  return [
    `<link rel="canonical" href="${url(lang)}" />`,
    ...LOCALES.map((l) => `<link rel="alternate" hreflang="${l}" href="${url(l)}" />`),
    `<link rel="alternate" hreflang="x-default" href="${url('fr')}" />`,
  ].join('\n    ');
}
