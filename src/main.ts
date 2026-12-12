import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import './couyaya.css';
import './style.css';
import { FUEL_NAMES, LOCALES, STRINGS, type Locale } from './i18n.ts';
import {
  cheapestId,
  FUELS,
  parseStations,
  queryUrl,
  RADII,
  STALE_MS,
  tierOf,
  type Fuel,
  type Station,
} from './stations.ts';

const lang = document.documentElement.lang as Locale;
const t = STRINGS[lang];
const $ = <T extends HTMLElement>(s: string) => document.querySelector(s) as T;
const el = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> = {},
  ...children: (Node | string)[]
) => {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...children);
  return n;
};

// Storage can be unavailable (private mode): preferences are a nicety only.
const pref = (k: string, v?: string) => {
  try {
    if (v !== undefined) localStorage.setItem(k, v);
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};

const params = new URLSearchParams(location.search);
const num = (k: string) => (params.has(k) ? Number(params.get(k)) : NaN);
let centre = { lat: 48.8566, lon: 2.3522 };
if (Math.abs(num('lat')) <= 90 && Math.abs(num('lon')) <= 180)
  centre = { lat: num('lat'), lon: num('lon') };
let fuel = (FUELS.find((f) => f === pref('fuel.type')) ?? 'gazole') as Fuel;
let radius: number = RADII.find((r) => r === Number(pref('fuel.radius'))) ?? 5;

const map = L.map('map').setView([centre.lat, centre.lon], 13);
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
  maxZoom: 19,
  attribution: '© OpenStreetMap',
}).addTo(map);
const layer = L.layerGroup().addTo(map);

for (const l of LOCALES) {
  const a = el(
    'a',
    { href: `/fuel/${l}/${location.search}` },
    l === 'zh-Hans' ? '中文' : l.toUpperCase(),
  );
  if (l === lang) a.setAttribute('aria-current', 'true');
  $('#langs').append(a);
}

for (const f of FUELS) {
  const b = el('button', { type: 'button' }, FUEL_NAMES[f]);
  b.setAttribute('aria-pressed', String(f === fuel));
  b.addEventListener('click', () => {
    fuel = f;
    pref('fuel.type', f);
    for (const x of $('#fuels').children) x.setAttribute('aria-pressed', String(x === b));
    void load();
  });
  $('#fuels').append(b);
}

const select = $<HTMLSelectElement>('#radius');
for (const r of RADII)
  select.append(el('option', { value: String(r), selected: r === radius }, `${r} km`));
select.addEventListener('change', () => {
  radius = Number(select.value);
  pref('fuel.radius', select.value);
  void load();
});

const day = new Intl.DateTimeFormat(lang, {
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
});
const price = (p: number) => `${p.toFixed(3)} €`;

function details(s: Station, best: boolean, tier: string) {
  const stale = Date.now() - s.updated > STALE_MS;
  return el(
    'div',
    { className: `station ${stale ? 'stale' : tier}${best ? ' best' : ''}` },
    el('strong', {}, price(s.price)),
    ...(best ? [el('em', {}, t.cheapest)] : []),
    el('span', {}, `${s.address}, ${s.city}`),
    el(
      'small',
      {},
      [
        `${s.km.toFixed(1)} km`,
        `${t.updated} ${day.format(s.updated)}`,
        ...(stale ? [t.stale] : []),
        ...(s.allDay ? [t.allDay] : []),
      ].join(' · '),
    ),
    el(
      'a',
      {
        href: `https://www.google.com/maps/dir/?api=1&destination=${s.lat},${s.lon}`,
        target: '_blank',
        rel: 'noopener',
      },
      t.route,
    ),
  );
}

function render(stations: Station[]) {
  layer.clearLayers();
  $('#list').replaceChildren();
  L.circleMarker([centre.lat, centre.lon], {
    radius: 7,
    color: '#fff',
    fillColor: '#2563eb',
    fillOpacity: 1,
  }).addTo(layer);
  const best = cheapestId(stations, Date.now());
  const base = (stations.find((s) => s.id === best) ?? stations[0])?.price ?? 0;
  // Cheapest last, so its marker ends up on top.
  for (const s of [...stations].reverse()) {
    const isBest = s.id === best;
    const stale = Date.now() - s.updated > STALE_MS;
    const tier = tierOf(s.price, base);
    const size: [number, number] = isBest ? [78, 34] : [60, 28];
    const marker = L.marker([s.lat, s.lon], {
      icon: L.divIcon({
        className: `pin ${stale ? 'stale' : tier}${isBest ? ' best' : ''}`,
        html: `<b>${isBest ? '★ ' : ''}${s.price.toFixed(2)}</b>`,
        iconSize: size,
        // The tip below the label marks the station.
        iconAnchor: [size[0] / 2, size[1] + 6],
        popupAnchor: [0, -size[1] - 4],
      }),
      zIndexOffset: isBest ? 1000 : 0,
    })
      .bindPopup(details(s, isBest, tier))
      .addTo(layer);
    const row = details(s, isBest, tier);
    row.tabIndex = 0;
    row.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).closest('a')) return;
      map.setView([s.lat, s.lon], 15);
      marker.openPopup();
      $('#map').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
    $('#list').prepend(el('li', {}, row));
  }
}

let request = 0;
async function load() {
  const mine = ++request;
  const status = $('#status');
  status.textContent = t.loading;
  try {
    const res = await fetch(queryUrl(fuel, centre.lat, centre.lon, radius));
    if (!res.ok) throw new Error(String(res.status));
    const stations = parseStations(await res.json(), fuel, centre.lat, centre.lon, Date.now());
    if (mine !== request) return; // a newer search has started
    render(stations);
    status.textContent = stations.length ? `${stations.length} ${t.count}` : t.none;
  } catch {
    if (mine !== request) return;
    render([]);
    const retry = el('button', { type: 'button' }, t.retry);
    retry.addEventListener('click', () => void load());
    status.replaceChildren(t.failed, ' ', retry);
  }
}

function moveTo(lat: number, lon: number) {
  centre = { lat, lon };
  map.setView([lat, lon], 13);
  history.replaceState(null, '', `?lat=${lat.toFixed(4)}&lon=${lon.toFixed(4)}`);
  void load();
}

$('#search').addEventListener('submit', async (e) => {
  e.preventDefault();
  const q = $<HTMLInputElement>('#q').value.trim();
  if (q.length < 3) return;
  try {
    const res = await fetch(
      `https://data.geopf.fr/geocodage/search?limit=1&q=${encodeURIComponent(q)}`,
    );
    const found = (await res.json()) as {
      features?: { geometry: { coordinates: [number, number] } }[];
    };
    const c = found.features?.[0]?.geometry.coordinates;
    if (!c) return void ($('#status').textContent = t.notFound);
    moveTo(c[1], c[0]);
  } catch {
    $('#status').textContent = t.notFound;
  }
});

$('#locate').addEventListener('click', () => {
  navigator.geolocation?.getCurrentPosition(
    (p) => moveTo(p.coords.latitude, p.coords.longitude),
    () => ($('#status').textContent = t.noGeo),
  );
});

void load();
