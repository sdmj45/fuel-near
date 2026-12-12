import type { Fuel } from './stations.ts';

export const LOCALES = ['fr', 'en', 'zh-Hans'] as const;
export type Locale = (typeof LOCALES)[number];

/** Chinese drivers think in octane numbers, so say what each French label is. */
export const ZH_FUELS: Record<Fuel, string> = {
  gazole: '柴油',
  e10: '95号(E10)',
  sp98: '98号',
  sp95: '95号',
  e85: '乙醇汽油',
  gplc: '液化气',
};

export const FUEL_NAMES: Record<Fuel, string> = {
  gazole: 'Gazole',
  e10: 'SP95-E10',
  sp98: 'SP98',
  sp95: 'SP95',
  e85: 'E85',
  gplc: 'GPLc',
};

/** Official (French) service names, translated as [en, zh]. */
export const SERVICES: Record<string, [string, string]> = {
  'Vente de gaz domestique (Butane, Propane)': ['Bottled gas', '瓶装煤气'],
  'Automate CB 24/24': ['24/7 card payment', '24 小时刷卡加油'],
  'Station de gonflage': ['Tyre inflation', '轮胎充气'],
  'Boutique alimentaire': ['Food shop', '食品便利店'],
  'Piste poids lourds': ['Truck lane', '货车通道'],
  'DAB (Distributeur automatique de billets)': ['Cash machine', '取款机'],
  'Boutique non alimentaire': ['Shop', '非食品商店'],
  'Carburant additivé': ['Premium fuel', '含添加剂燃油'],
  'Lavage automatique': ['Automatic car wash', '自动洗车'],
  'Toilettes publiques': ['Toilets', '洗手间'],
  'Lavage manuel': ['Manual car wash', '手动洗车'],
  'Relais colis': ['Parcel pick-up', '包裹代收'],
  'Restauration à emporter': ['Takeaway food', '外带餐食'],
  Laverie: ['Laundry', '自助洗衣'],
  'Vente d’additifs carburants': ['Fuel additives', '燃油添加剂'],
  'Location de véhicule': ['Vehicle rental', '租车'],
  Wifi: ['Wi-Fi', 'Wi-Fi'],
  'Services réparation / entretien': ['Repair and servicing', '维修保养'],
  'Restauration sur place': ['Restaurant', '堂食餐饮'],
  'Bornes électriques': ['EV charging', '电动车充电'],
  'Vente de fioul domestique': ['Heating oil', '取暖油'],
  'Vente de pétrole lampant': ['Kerosene', '煤油'],
  'Espace bébé': ['Baby area', '母婴室'],
  Bar: ['Bar', '吧台'],
  Douches: ['Showers', '淋浴'],
  'Aire de camping-cars': ['Motorhome area', '房车营地'],
  GNV: ['CNG', '天然气加气'],
};

const fr = {
  title: 'Prix des carburants près de vous – Couyaya',
  desc: 'Carte des prix de l’essence et du gazole en France, à partir des données officielles.',
  h1: 'Carburants',
  intro: 'Prix déclarés par les stations (données officielles). Chaque prix indique sa date.',
  search: 'Adresse ou ville',
  go: 'Chercher',
  locate: 'Autour de moi',

  loading: 'Chargement…',
  none: 'Aucune station avec ce carburant dans cette zone.',
  zoomIn: 'Zoomez pour voir les stations.',
  failed: 'Impossible d’obtenir les prix pour le moment. Réessayez plus tard.',
  retry: 'Réessayer',
  notFound: 'Adresse introuvable.',
  noGeo: 'Position non disponible.',
  cheapest: 'Le moins cher',
  station: 'Station',
  highway: 'Autoroute',
  outOfStock: 'rupture',
  low: 'Jusqu’à +5 c',
  mid: 'Jusqu’à +12 c',
  high: 'Plus de +12 c',
  stale: 'prix ancien',
  updated: 'mis à jour',
  allDay: '24 h/24',
  route: 'Itinéraire',
  count: 'stations',
  source:
    'Données : Ministère de l’Économie (Licence Ouverte). Carte et noms des stations : © OpenStreetMap. Les logos sont des marques de leurs propriétaires ; Couyaya n’est lié à aucun d’eux.',
  privacy:
    'Votre position sert seulement à la recherche : elle est envoyée aux services de données, d’adresses et de carte, pas à Couyaya.',
  contact: 'Contact',
};
type Strings = typeof fr;

export const STRINGS: Record<Locale, Strings> = {
  fr,
  en: {
    title: 'Fuel prices near you in France – Couyaya',
    desc: 'Map of petrol and diesel prices in France, from official data.',
    h1: 'Fuel prices',
    intro: 'Prices declared by stations (official data). Each price shows its date.',
    search: 'Address or town',
    go: 'Search',
    locate: 'Near me',

    loading: 'Loading…',
    none: 'No station sells this fuel in this area.',
    zoomIn: 'Zoom in to see the stations.',
    failed: 'Prices are unavailable right now. Please try again later.',
    retry: 'Retry',
    notFound: 'Address not found.',
    noGeo: 'Location unavailable.',
    cheapest: 'Cheapest',
    station: 'Station',
    highway: 'Motorway',
    outOfStock: 'out of stock',
    low: 'Up to +5 c',
    mid: 'Up to +12 c',
    high: 'Over +12 c',
    stale: 'old price',
    updated: 'updated',
    allDay: '24/7',
    route: 'Directions',
    count: 'stations',
    source:
      'Data: French Ministry of the Economy (Licence Ouverte). Map and station names: © OpenStreetMap. Logos are trademarks of their owners; Couyaya is not affiliated with them.',
    privacy:
      'Your location is only used to search: it is sent to the data, address and map services, not to Couyaya.',
    contact: 'Contact',
  },
  'zh-Hans': {
    title: '法国附近油价 – Couyaya',
    desc: '基于官方数据的法国汽油、柴油价格地图。',
    h1: '附近油价',
    intro: '价格由加油站申报（官方数据），每个价格都标明更新时间。',
    search: '地址或城市',
    go: '搜索',
    locate: '我附近',

    loading: '加载中…',
    none: '这个区域内没有出售该油品的加油站。',
    zoomIn: '放大地图后显示加油站。',
    failed: '暂时取不到价格，请稍后再试。',
    retry: '重试',
    notFound: '找不到这个地址。',
    noGeo: '无法获取位置。',
    cheapest: '最便宜',
    station: '加油站',
    highway: '高速公路',
    outOfStock: '缺货',
    low: '最低价 +5 分内',
    mid: '+12 分内',
    high: '贵 12 分以上',
    stale: '价格较旧',
    updated: '更新于',
    allDay: '24 小时',
    route: '导航',
    count: '个加油站',
    source:
      '数据：法国经济部（Licence Ouverte）。地图和站名：© OpenStreetMap。品牌标志为各公司的商标，Couyaya 与它们无关联。',
    privacy: '位置只用于查询：会发送给数据、地址和地图服务，不会发给 Couyaya。',
    contact: '联系我们',
  },
};
