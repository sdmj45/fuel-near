import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import { LOCALES, STRINGS, type Locale } from './src/i18n.ts';
import { seoLinks } from './src/seo.ts';
import { aboutHtml, aboutStats } from './src/about.ts';

// The site lives under a path of the parent domain (see sdmj45/hub docs/CONVENTIONS.md).
const BASE = '/fuel/';
const DIST = resolve(import.meta.dirname, 'dist');
// Open to search engines for the production build on main (Workers Builds sets WORKERS_CI_BRANCH) or INDEXABLE=1;
// previews and local builds stay noindex. INDEXABLE=0 forces it off.
const indexable =
  process.env.INDEXABLE === '1' ||
  (process.env.INDEXABLE !== '0' && process.env.WORKERS_CI_BRANCH === 'main');
const SITE = process.env.SITE_URL || 'https://couyaya.com';
const STATS = aboutStats(
  JSON.parse(readFileSync(resolve(import.meta.dirname, 'public/names.json'), 'utf8')),
);

const render = (html: string, lang: Locale) =>
  html
    .replaceAll('__LANG__', lang)
    .replace(
      /__([a-zA-Z0-9]+)__/g,
      (_, k: string) => STRINGS[lang][k as keyof (typeof STRINGS)['fr']],
    )
    .replace('<!--seo-->', seoLinks(SITE, BASE, lang))
    .replace('<!--about-->', aboutHtml(lang, STATS, SITE))
    .replace('<!--robots-->', indexable ? '' : '<meta name="robots" content="noindex" />');

const HEADERS = `${BASE}*
  Content-Security-Policy: default-src 'none'; script-src 'self' https://cloud.umami.is; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data: https://tile.openstreetmap.org; connect-src 'self' https://data.economie.gouv.fr https://data.geopf.fr https://gateway.umami.is; base-uri 'none'; form-action 'self'; frame-ancestors 'none'
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: geolocation=(self), camera=(), microphone=()
${indexable ? '' : '  X-Robots-Tag: noindex\n'}`;

/** Emit /fuel/{fr,en,zh-Hans}/ pages plus root-level _redirects and _headers. */
function localePages(): Plugin {
  return {
    name: 'locale-pages',
    enforce: 'post',
    transformIndexHtml: {
      order: 'post',
      handler: (html, ctx) => (ctx.server ? render(html, 'fr') : html),
    },
    generateBundle(_o, bundle) {
      const index = bundle['index.html'];
      if (!index || index.type !== 'asset') throw new Error('index.html missing from bundle');
      for (const l of LOCALES)
        this.emitFile({
          type: 'asset',
          fileName: `${l}/index.html`,
          source: render(String(index.source), l),
        });
      delete bundle['index.html'];
    },
    closeBundle() {
      mkdirSync(DIST, { recursive: true });
      writeFileSync(
        resolve(DIST, '_redirects'),
        `/ ${BASE}fr/ 301\n/fuel ${BASE}fr/ 301\n${BASE} ${BASE}fr/ 301\n`,
      );
      writeFileSync(resolve(DIST, '_headers'), HEADERS);
      const site = SITE.replace(/\/$/, '');
      const loc = (l: Locale) => `${site}${BASE}${l}/`;
      const alts = [
        ...LOCALES.map((l) => `    <xhtml:link rel="alternate" hreflang="${l}" href="${loc(l)}"/>`),
        `    <xhtml:link rel="alternate" hreflang="x-default" href="${loc('fr')}"/>`,
      ].join('\n');
      const urls = LOCALES.map((l) => `  <url>\n    <loc>${loc(l)}</loc>\n${alts}\n  </url>`).join(
        '\n',
      );
      writeFileSync(
        resolve(DIST, 'fuel', 'sitemap.xml'),
        `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${urls}\n</urlset>\n`,
      );
    },
  };
}

export default defineConfig({
  base: BASE,
  build: { outDir: resolve(DIST, 'fuel'), emptyOutDir: true },
  plugins: [localePages()],
});
