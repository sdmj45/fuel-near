import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import './couyaya.css';
import './style.css';
import { brandOf } from './brands.ts';
import { FUEL_NAMES, LOCALES, SERVICES, STRINGS, ZH_FUELS, type Locale } from './i18n.ts';
import {
  cheapestId,
  FUELS,
  parseStations,
  MIN_ZOOM,
  queryUrl,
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

// A very quick swipe must not fling the map out of the country.
const map = L.map('map', { inertiaMaxSpeed: 1500 }).setView([centre.lat, centre.lon], 13);
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
  maxZoom: 19,
  attribution: '© OpenStreetMap',
}).addTo(map);
const layer = L.layerGroup().addTo(map);
// Not bound to a marker, so it stays open while the markers are reloaded around it.
const popup = L.popup({ minWidth: 250, maxHeight: 340 });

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
    map.closePopup();
    void load();
  });
  $('#fuels').append(b);
}

const day = new Intl.DateTimeFormat(lang, {
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
});
const price = (p: number) => `${p.toFixed(3)} €`;
const fuelName = (f: Fuel) =>
  lang === 'zh-Hans' ? `${ZH_FUELS[f]} ${FUEL_NAMES[f]}` : FUEL_NAMES[f];
const serviceName = (s: string) => {
  // The feed mixes straight and typographic apostrophes.
  const found = SERVICES[s.replace("'", '’')] ?? SERVICES[s];
  if (lang === 'fr' || !found) return s;
  return found[lang === 'en' ? 0 : 1];
};

// Station names (OpenStreetMap), loaded once; the page works without them.
let names: Record<string, string> = {};
const stationName = (s: Station) => names[s.id] ?? t.station;

/** The brand's logo, or a lettered badge in its colour. */
function badge(s: Station) {
  const b = brandOf(names[s.id]);
  const src = b.logo ? `/fuel/logos/${b.logo}.svg` : b.letter === '⛽' ? '/fuel/icon.svg' : '';
  if (src) return el('img', { className: 'logo', src, alt: '' });
  const mark = el('span', { className: 'logo letter' }, b.letter);
  mark.style.background = b.color;
  return mark;
}

/** One station: the list shows the summary, the map popup adds all prices and services. */
function details(s: Station, best: boolean, tier: string, full = false) {
  const stale = Date.now() - s.updated > STALE_MS;
  const meta = [
    `${s.km.toFixed(1)} km`,
    `${t.updated} ${day.format(s.updated)}`,
    ...(stale ? [t.stale] : []),
    ...(s.allDay ? [t.allDay] : []),
    ...(s.highway ? [t.highway] : []),
  ];
  const box = el(
    'div',
    { className: `station ${stale ? 'stale' : tier}${best ? ' best' : ''}` },
    el('b', { className: 'name' }, badge(s), stationName(s)),
    el('strong', {}, price(s.price)),
    el('span', { className: 'fuel' }, fuelName(fuel)),
    ...(best ? [el('em', {}, t.cheapest)] : []),
    el('span', { className: 'addr' }, `${s.address}, ${s.city}`),
    el('small', {}, meta.join(' · ')),
  );
  if (full) {
    const rows = s.prices.map((p) =>
      el(
        'tr',
        { className: p.fuel === fuel ? 'current' : '' },
        el('td', {}, fuelName(p.fuel)),
        el('td', {}, price(p.price)),
        el('td', {}, day.format(p.updated)),
      ),
    );
    for (const f of s.out)
      rows.push(el('tr', {}, el('td', {}, fuelName(f)), el('td', { colSpan: 2 }, t.outOfStock)));
    box.append(el('table', {}, el('tbody', {}, ...rows)));
    if (s.services.length)
      box.append(el('ul', {}, ...s.services.map((x) => el('li', {}, serviceName(x)))));
  }
  box.append(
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
  return box;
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
    const size: [number, number] = isBest ? [90, 60] : [76, 50];
    const marker = L.marker([s.lat, s.lon], {
      icon: L.divIcon({
        className: `pin ${stale ? 'stale' : tier}${isBest ? ' best' : ''}`,
        html: el('div', {}, badge(s), el('b', {}, `${isBest ? '★ ' : ''}${s.price.toFixed(2)}`)),
        iconSize: size,
        // The tip below the label marks the station.
        iconAnchor: [size[0] / 2, size[1] + 6],
      }),
      zIndexOffset: isBest ? 1000 : 0,
    }).addTo(layer);
    const open = () => {
      popup.options.offset = [0, -size[1] - 4];
      popup
        .setLatLng([s.lat, s.lon])
        .setContent(details(s, isBest, tier, true))
        .openOn(map);
    };
    marker.on('click', open);
    const row = details(s, isBest, tier);
    row.tabIndex = 0;
    row.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).closest('a')) return;
      map.setView([s.lat, s.lon], 15);
      open();
      $('#map').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
    $('#list').prepend(el('li', {}, row));
  }
}

let request = 0;
let shown: Station[] = [];
/** Loads the stations in the visible part of the map. */
async function load() {
  const mine = ++request;
  const status = $('#status');
  if (map.getZoom() < MIN_ZOOM) {
    shown = [];
    render([]);
    status.textContent = t.zoomIn;
    return;
  }
  status.textContent = t.loading;
  const b = map.getBounds();
  // Distances are from the searched point while it is in view, else from the middle of the map.
  const from = b.contains([centre.lat, centre.lon])
    ? centre
    : { lat: map.getCenter().lat, lon: map.getCenter().lng };
  const box = { south: b.getSouth(), west: b.getWest(), north: b.getNorth(), east: b.getEast() };
  try {
    const res = await fetch(queryUrl(fuel, box));
    if (!res.ok) throw new Error(String(res.status));
    const stations = parseStations(await res.json(), fuel, from.lat, from.lon, Date.now());
    if (mine !== request) return; // a newer search has started
    shown = stations;
    render(stations);
    status.textContent = stations.length ? `${stations.length} ${t.count}` : t.none;
  } catch {
    if (mine !== request) return;
    shown = [];
    render([]);
    const retry = el('button', { type: 'button' }, t.retry);
    retry.addEventListener('click', () => void load());
    status.replaceChildren(t.failed, ' ', retry);
  }
}

function moveTo(lat: number, lon: number) {
  centre = { lat, lon };
  history.replaceState(null, '', `?lat=${lat.toFixed(4)}&lon=${lon.toFixed(4)}`);
  map.closePopup();
  map.setView([lat, lon], 13); // moveend loads the stations
}

// Reload after the map has stopped moving.
let timer: number | undefined;
map.on('moveend', () => {
  window.clearTimeout(timer);
  timer = window.setTimeout(() => void load(), 300);
});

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
fetch('/fuel/names.json')
  .then((r) => (r.ok ? r.json() : {}))
  .then((n: Record<string, string>) => {
    names = n;
    if (shown.length) render(shown);
  })
  .catch(() => {});
