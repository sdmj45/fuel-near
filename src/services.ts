// Station services as icons, in one fixed order so stations are easy to compare.

/** [official French name, icon], in display order. */
const ORDER: [string, string][] = [
  ['Automate CB 24/24', '🕒'],
  ['Boutique alimentaire', '🛒'],
  ['Boutique non alimentaire', '🛍️'],
  ['Restauration sur place', '🍽️'],
  ['Restauration à emporter', '🥡'],
  ['Bar', '☕'],
  ['Toilettes publiques', '🚻'],
  ['Douches', '🚿'],
  ['Espace bébé', '🍼'],
  ['Lavage automatique', '🚗'],
  ['Lavage manuel', '🧽'],
  ['Station de gonflage', '🛞'],
  ['Bornes électriques', '🔌'],
  ['Carburant additivé', '⛽'],
  ['Vente d’additifs carburants', '🧴'],
  ['GNV', '🟢'],
  ['DAB (Distributeur automatique de billets)', '🏧'],
  ['Wifi', '📶'],
  ['Relais colis', '📦'],
  ['Services réparation / entretien', '🔧'],
  ['Location de véhicule', '🚙'],
  ['Piste poids lourds', '🚚'],
  ['Aire de camping-cars', '🚐'],
  ['Vente de gaz domestique (Butane, Propane)', '🔥'],
  ['Vente de fioul domestique', '🛢️'],
  ['Vente de pétrole lampant', '🛢️'],
  ['Laverie', '🧺'],
];

const norm = (s: string) => s.replace("'", '’');
const RANK = new Map(ORDER.map(([name], i) => [name, i]));
const ICON = new Map(ORDER);

export const serviceIcon = (s: string) => ICON.get(norm(s)) ?? '•';

/** Known services first in the fixed order, unknown ones after, duplicates dropped. */
export function sortServices(list: string[]): string[] {
  const seen = [...new Set(list.map(norm))];
  const rank = (s: string) => RANK.get(s) ?? ORDER.length;
  return seen.sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
}
