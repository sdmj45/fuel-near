import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import './couyaya.css';
import './style.css';
import { brandOf } from './brands.ts';
import { canStop, NAV_APPS, navUrl, type NavApp } from './nav.ts';
import { CORRIDOR_KM, corridorBoxes, onRoute, routeUrl, type LonLat } from './route.ts';
import { FUEL_NAMES, LOCALES, SERVICES, STRINGS, ZH_FUELS, type Locale } from './i18n.ts';
import {
  around,
  cheapestId,
  FUELS,
  parseStations,
  inBox,
  MIN_ZOOM,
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

/** What is being searched: the visible map, around me, or along a route. */
interface Trip {
  line: LonLat[];
  km: number;
  minutes: number;
  /** Empty when the trip starts where the driver is. */
  from: string;
  to: string;
}
let mode: 'area' | 'near' | 'route' = 'area';
let app: NavApp =
  (Object.keys(NAV_APPS) as NavApp[]).find((a) => a === pref('fuel.nav')) ?? 'google';
let me = centre;
let trip: Trip | undefined;
/** In route mode only the cheapest get a price tag; the others are dots. */
const ROUTE_TAGS = 15;
const LIST_MAX = 100;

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

const select = $<HTMLSelectElement>('#radius');
for (const r of RADII)
  select.append(el('option', { value: String(r), selected: r === radius }, `${r} km`));
select.addEventListener('change', () => {
  radius = Number(select.value);
  pref('fuel.radius', select.value);
  if (mode === 'near') showNear();
});

const navSelect = $<HTMLSelectElement>('#nav');
for (const [value, label] of Object.entries(NAV_APPS))
  navSelect.append(el('option', { value, selected: value === app }, label));
navSelect.addEventListener('change', () => {
  app = navSelect.value as NavApp;
  pref('fuel.nav', app);
  map.closePopup();
  destinationLink();
  if (shown.length) render(shown);
});

/** "Drive to the destination", shown once a route is planned. */
function destinationLink() {
  const a = $<HTMLAnchorElement>('#go');
  a.hidden = mode !== 'route' || !trip;
  if (trip) a.href = navUrl(app, trip.to, trip.from);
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

/** To the station, or (Google Maps only) to the destination with the station as a stop. */
function directions(s: Station) {
  const station = `${s.lat},${s.lon}`;
  if (mode === 'route' && trip && canStop(app)) return navUrl(app, trip.to, trip.from, station);
  return navUrl(app, station);
}

/** One station: the list shows the summary, the map popup adds all prices and services. */
function details(s: Station, best: boolean, tier: string, full = false) {
  const stale = Date.now() - s.updated > STALE_MS;
  const meta = [
    ...(s.along === undefined
      ? [`${s.km.toFixed(1)} km`]
      : [
          lang === 'zh-Hans'
            ? `出发后 ${s.along.toFixed(0)} 公里`
            : `${t.atKm} ${s.along.toFixed(0)}`,
          lang === 'zh-Hans'
            ? `${t.offRoute} ${s.off!.toFixed(1)} 公里`
            : `${s.off!.toFixed(1)} km ${t.offRoute}`,
        ]),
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
      { href: directions(s), target: '_blank', rel: 'noopener' },
      mode !== 'route' ? t.route : canStop(app) ? t.via : t.first,
    ),
  );
  return box;
}

/** Draws the stations; returns how to open the cheapest one. */
function render(stations: Station[]) {
  layer.clearLayers();
  $('#list').replaceChildren();
  let openBest: (() => void) | undefined;
  if (mode === 'near')
    L.circle([me.lat, me.lon], { radius: radius * 1000, weight: 1, fillOpacity: 0.04 }).addTo(
      layer,
    );
  if (mode === 'route' && trip)
    L.polyline(
      trip.line.map(([lon, lat]) => [lat, lon] as [number, number]),
      { color: '#2563eb', weight: 5, opacity: 0.7, interactive: false },
    ).addTo(layer);
  const start = mode === 'route' ? trip?.line[0] : undefined;
  L.circleMarker(
    start ? [start[1], start[0]] : mode === 'near' ? [me.lat, me.lon] : [centre.lat, centre.lon],
    {
      radius: 7,
      color: '#fff',
      fillColor: '#2563eb',
      fillOpacity: 1,
    },
  ).addTo(layer);
  const best = cheapestId(stations, Date.now());
  const base = (stations.find((s) => s.id === best) ?? stations[0])?.price ?? 0;
  // A recommendation comes first: the cheapest price that is recent enough to trust.
  const sorted =
    mode === 'area'
      ? stations
      : [...stations].sort((a, b) => Number(b.id === best) - Number(a.id === best));
  // Cheapest last, so its marker ends up on top.
  for (let i = sorted.length - 1; i >= 0; i--) {
    const s = sorted[i]!;
    const isBest = s.id === best;
    const stale = Date.now() - s.updated > STALE_MS;
    const tier = tierOf(s.price, base);
    const size: [number, number] = isBest ? [90, 60] : [76, 50];
    const dot = mode === 'route' && i >= ROUTE_TAGS;
    const marker = dot
      ? L.circleMarker([s.lat, s.lon], {
          radius: 6,
          weight: 2,
          color: '#fff',
          fillOpacity: 1,
          className: `dot ${stale ? 'stale' : tier}`,
        }).addTo(layer)
      : L.marker([s.lat, s.lon], {
          icon: L.divIcon({
            className: `pin ${stale ? 'stale' : tier}${isBest ? ' best' : ''}`,
            html: el(
              'div',
              {},
              badge(s),
              el('b', {}, `${isBest ? '★ ' : ''}${s.price.toFixed(2)}`),
            ),
            iconSize: size,
            // The tip below the label marks the station.
            iconAnchor: [size[0] / 2, size[1] + 6],
          }),
          zIndexOffset: isBest ? 1000 : 0,
        }).addTo(layer);
    const open = () => {
      popup.options.offset = [0, dot ? -4 : -size[1] - 4];
      popup
        .setLatLng([s.lat, s.lon])
        .setContent(details(s, isBest, tier, true))
        .openOn(map);
    };
    marker.on('click', open);
    if (isBest) openBest = open;
    if (i >= LIST_MAX) continue;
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
  return openBest;
}

let request = 0;
// A route being planned has its own counter: reloading the map must not cancel it.
let planId = 0;
let planning = false;
let shown: Station[] = [];
const duration = (min: number) =>
  `${Math.floor(min / 60)} h ${String(Math.round(min % 60)).padStart(2, '0')}`;

/** Loads the stations of the current search. `pick` also opens the cheapest one. */
async function load(pick = false) {
  const mine = ++request;
  const status = $('#status');
  $('#reset').hidden = mode === 'area';
  destinationLink();
  if (mode === 'area' && map.getZoom() < MIN_ZOOM) {
    shown = [];
    render([]);
    status.textContent = t.zoomIn;
    return;
  }
  status.textContent = t.loading;
  let area: string;
  let from = me;
  if (mode === 'near') area = around(me.lat, me.lon, radius);
  else if (mode === 'route' && trip) {
    const step = Math.max(25, trip.km / 25);
    area = corridorBoxes(trip.line, CORRIDOR_KM, step).map(inBox).join(' or ');
  } else {
    const b = map.getBounds();
    // Distances are from the searched point while it is in view, else from the middle of the map.
    from = b.contains([centre.lat, centre.lon])
      ? centre
      : { lat: map.getCenter().lat, lon: map.getCenter().lng };
    area = inBox({
      south: b.getSouth(),
      west: b.getWest(),
      north: b.getNorth(),
      east: b.getEast(),
    });
  }
  try {
    const res = await fetch(queryUrl(fuel, area), { signal: AbortSignal.timeout(20_000) });
    if (!res.ok) throw new Error(String(res.status));
    let stations = parseStations(await res.json(), fuel, from.lat, from.lon, Date.now());
    if (mine !== request) return; // a newer search has started
    if (mode === 'route' && trip) {
      const { line } = trip;
      stations = stations
        .map((s) => ({ ...s, ...onRoute(s.lat, s.lon, line) }))
        .filter((s) => s.off <= CORRIDOR_KM);
    }
    shown = stations;
    const openBest = render(stations);
    const count = stations.length ? `${stations.length} ${t.count}` : t.none;
    status.textContent =
      mode === 'route' && trip
        ? `${t.trajet} ${trip.km.toFixed(0)} km · ${duration(trip.minutes)} · ${stations.length} ${t.onWay}`
        : count;
    if (pick && mode === 'near') openBest?.();
  } catch {
    if (mine !== request) return;
    shown = [];
    render([]);
    const retry = el('button', { type: 'button' }, t.retry);
    retry.addEventListener('click', () => void load(pick));
    status.replaceChildren(t.failed, ' ', retry);
  }
}

function showNear() {
  planId++;
  planning = false;
  mode = 'near';
  map.closePopup();
  map.fitBounds(L.latLng(me.lat, me.lon).toBounds(radius * 2000));
  void load(true);
}

const position = () =>
  new Promise<{ lat: number; lon: number }>((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('unsupported'));
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lon: p.coords.longitude }),
      reject,
      { timeout: 10_000, maximumAge: 60_000 },
    );
  });

// A lookup must never leave the page on "loading": no HTTP cache (seen hanging), and a time limit.
const lookup = (url: string) =>
  fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(15_000) });

async function geocode(q: string): Promise<LonLat | undefined> {
  const res = await lookup(
    `https://data.geopf.fr/geocodage/search?limit=1&q=${encodeURIComponent(q)}`,
  );
  const found = (await res.json()) as { features?: { geometry: { coordinates: LonLat } }[] };
  return found.features?.[0]?.geometry.coordinates;
}

async function plan(fromText: string, toText: string) {
  const mine = ++planId;
  planning = true;
  window.clearTimeout(timer);
  request++; // a map load still in flight must not overwrite the planning status
  const status = $('#status');
  const fail = (message: string) => {
    if (mine !== planId) return;
    planning = false;
    status.textContent = message;
  };
  status.textContent = t.loading;
  let from: LonLat | undefined;
  try {
    if (fromText) from = await geocode(fromText);
    else {
      const p = await position().catch(() => undefined);
      if (!p) return fail(t.noGeo);
      from = [p.lon, p.lat];
    }
    const to = await geocode(toText);
    if (!from || !to) return fail(t.notFound);
    const res = await lookup(routeUrl(from, to));
    if (!res.ok) return fail(t.noRoute);
    const r = (await res.json()) as {
      geometry: { coordinates: LonLat[] };
      distance: number;
      duration: number;
    };
    if (mine !== planId) return;
    planning = false;
    const line = r.geometry.coordinates;
    trip = {
      line,
      km: r.distance / 1000,
      minutes: r.duration / 60,
      from: fromText ? `${from[1]},${from[0]}` : '',
      to: `${to[1]},${to[0]}`,
    };
    mode = 'route';
    map.closePopup();
    map.fitBounds(L.latLngBounds(line.map(([lon, lat]) => [lat, lon] as [number, number])), {
      padding: [50, 70],
    });
    void load();
  } catch {
    fail(t.noRoute);
  }
}

function moveTo(lat: number, lon: number) {
  planId++;
  planning = false;
  mode = 'area';
  centre = { lat, lon };
  history.replaceState(null, '', `?lat=${lat.toFixed(4)}&lon=${lon.toFixed(4)}`);
  map.closePopup();
  map.setView([lat, lon], 13); // moveend loads the stations
}

// Reload after the map has stopped moving.
let timer: number | undefined;
map.on('moveend', () => {
  window.clearTimeout(timer);
  // Around-me and route results stay put while the map is explored.
  if (mode === 'area' && !planning) timer = window.setTimeout(() => void load(), 300);
});

$('#search').addEventListener('submit', async (e) => {
  e.preventDefault();
  const q = $<HTMLInputElement>('#q').value.trim();
  if (q.length < 3) return;
  try {
    const c = await geocode(q);
    if (!c) return void ($('#status').textContent = t.notFound);
    moveTo(c[1], c[0]);
  } catch {
    $('#status').textContent = t.notFound;
  }
});

$('#locate').addEventListener('click', () => {
  $('#status').textContent = t.loading;
  position().then(
    (p) => {
      me = centre = p;
      showNear();
    },
    () => ($('#status').textContent = t.noGeo),
  );
});

$('#route').addEventListener('submit', (e) => {
  e.preventDefault();
  const to = $<HTMLInputElement>('#to').value.trim();
  if (to.length >= 3) void plan($<HTMLInputElement>('#from').value.trim(), to);
});

$('#reset').addEventListener('click', () => {
  mode = 'area';
  map.closePopup();
  if (map.getZoom() < MIN_ZOOM) map.setZoom(MIN_ZOOM);
  void load();
});

void load();
fetch('/fuel/names.json')
  .then((r) => (r.ok ? r.json() : {}))
  .then((n: Record<string, string>) => {
    names = n;
    if (shown.length) render(shown);
  })
  .catch(() => {});
