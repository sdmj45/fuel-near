import { FUEL_NAMES, ZH_FUELS, type Locale } from './i18n.ts';
import { FUELS, RADII, STALE_MS } from './stations.ts';

/** Figures counted from the committed station-name file (public/names.json), never typed by hand. */
export interface AboutStats {
  /** Stations whose name/brand was matched to an OpenStreetMap fuel station. */
  named: number;
  /** Distinct names among them. */
  brands: number;
}

export function aboutStats(names: Record<string, string>): AboutStats {
  const values = Object.values(names);
  return { named: values.length, brands: new Set(values).size };
}

const nf = (lang: Locale, n: number) => n.toLocaleString(lang === 'zh-Hans' ? 'zh-CN' : lang);

const esc = (x: string) =>
  x.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** Crawlable explanation under the map: what the data is, how it is read, what the figures are. */
export function aboutHtml(lang: Locale, s: AboutStats, site: string): string {
  const fuels = FUELS.map((f) => (lang === 'zh-Hans' ? ZH_FUELS[f] : FUEL_NAMES[f])).join(', ');
  const n = FUELS.length;
  const h = STALE_MS / 3600_000;
  const radii = RADII.join(', ');
  const base = site.replace(/\/$/, '');
  const links = `<a href="${base}/${lang}/">Couyaya</a> · <a href="${base}/cards/">${
    { fr: 'Cartes cadeaux', en: 'Gift cards', 'zh-Hans': '礼品卡' }[lang]
  }</a> · <a href="https://learn.couyaya.com/decouvrir">Couyaya Learn</a> · <a href="https://learn.couyaya.com/code">Code de la route</a>`;
  const t = {
    fr: {
      h: 'D’où viennent ces prix ?',
      p1: `Les prix sont ceux que les stations-service françaises déclarent au service officiel « Prix des carburants » du ministère de l’Économie (données ouvertes). Votre navigateur les interroge directement à l’ouverture de la carte : Couyaya n’en garde aucune copie.`,
      p2: `${n} carburants sont suivis : ${fuels}. Chaque prix affiche sa date, et un prix de plus de ${h} h est signalé comme ancien. Le rayon de recherche se règle sur ${radii} km.`,
      p3: `Les données officielles ne contiennent pas les noms de stations. Les noms et enseignes de ${nf(lang, s.named)} stations (${nf(lang, s.brands)} noms distincts) viennent d’OpenStreetMap (licence ODbL), rapprochés de la station officielle située à moins de 150 m ; le fichier est régénéré chaque semaine.`,
      more: 'Voir aussi',
    },
    en: {
      h: 'Where do these prices come from?',
      p1: `Prices are the ones French fuel stations declare to the ministry of Economy’s official “Prix des carburants” service (open data). Your browser queries it directly when you open the map: Couyaya keeps no copy.`,
      p2: `${n} fuels are tracked: ${fuels}. Every price shows its date, and a price older than ${h} hours is flagged as old. The search radius can be set to ${radii} km.`,
      p3: `The official data has no station names. Names and brands for ${nf(lang, s.named)} stations (${nf(lang, s.brands)} distinct names) come from OpenStreetMap (ODbL), matched to the official station within 150 m; the file is rebuilt every week.`,
      more: 'See also',
    },
    'zh-Hans': {
      h: '这些价格从哪来？',
      p1: '价格来自法国经济部官方“Prix des carburants”服务（开放数据），由各加油站申报。打开地图时由你的浏览器直接查询，Couyaya 不保存任何副本。',
      p2: `共支持 ${n} 种燃油：${fuels}。每个价格都标明日期，超过 ${h} 小时的价格会标为较旧。搜索半径可选 ${radii} 公里。`,
      p3: `官方数据不含加油站名称。${nf(lang, s.named)} 个加油站（${nf(lang, s.brands)} 个不同名称）的名称和品牌来自 OpenStreetMap（ODbL），与 150 米内的官方加油站匹配；该文件每周重新生成。`,
      more: '另见',
    },
  }[lang];
  return `<section class="about" id="about"><h2>${esc(t.h)}</h2><p>${esc(t.p1)}</p><p>${esc(t.p2)}</p><p>${esc(t.p3)}</p><p>${esc(t.more)} : ${links}</p></section>`;
}
