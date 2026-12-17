import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import './couyaya.css';
import './style.css';
import { brandOf } from './brands.ts';
import { canStop, NAV_APPS, navUrl, type NavApp } from './nav.ts';
import { serviceIcon, sortServices } from './services.ts';
import {
  CORRIDOR_KM,
  corridorBoxes,
  onRoute,
  routeUrl,
  type LonLat,
  type RouteKind,
} from './route.ts';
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
  kind: RouteKind;
  label: string;
  /** Empty when the trip starts where the driver is. */
  from: string;
  to: string;
}
let mode: 'area' | 'near' | 'route' = 'area';
let app: NavApp =
  (Object.keys(NAV_APPS) as NavApp[]).find((a) => a === pref('fuel.nav')) ?? 'google';
let me = centre;
let trip: Trip | undefined;
/** Both roads to the same place, and the stations along each. */
let trips: Partial<Record<RouteKind, Trip>> = {};
let tripStations: Partial<Record<RouteKind, Station[]>> = {};
let sameRoute = false;
let range = Number(pref('fuel.range')) || 0;
/** Stations along a route: in driving order, or cheapest first. */
let sort: 'road' | 'price' = 'road';
/** In route mode only the cheapest get a price tag, so the route stays visible; the rest are dots. */
const routeTags = () => (map.getSize().x < 600 ? 3 : 8);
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

/** "Drive to the destination" on the route card. */
function destinationLink() {
  if (trip) $<HTMLAnchorElement>('#go').href = navUrl(app, trip.to, trip.from);
}

/** What a route adds to the page: the card with navigation, and the sort choice. */
function routeControls() {
  const on = mode === 'route' && !!trip;
  document.body.classList.toggle('in-route', on);
  $('#card').hidden = !on;
  $('#sort').hidden = !on;
  $('#rangebox').hidden = !on;
  $('#kinds').hidden = !on;
  $('#reset').hidden = mode === 'area';
  if (!on) return;
  kindTabs();
  $('#summary').replaceChildren(
    el('b', {}, `→ ${trip!.label}`),
    el('span', {}, `${trip!.km.toFixed(0)} km · ${duration(trip!.minutes)}`),
  );
  destinationLink();
}

/** Reachable with the range given (one way, plus the detour to the pump); no range = all. */
const reachable = (s: Station) => !range || (s.along ?? 0) + (s.off ?? 0) <= range;

/** The two roads side by side, each with its length, time and cheapest reachable price. */
function kindTabs() {
  const box = $('#kinds');
  box.replaceChildren();
  const kinds = (['fast', 'free'] as RouteKind[]).filter((k) => trips[k]);
  if (kinds.length < 2) {
    box.hidden = !sameRoute;
    if (sameRoute) box.append(el('small', {}, t.sameRoute));
    return;
  }
  for (const k of kinds) {
    const tr = trips[k]!;
    const low = tripStations[k]?.filter(reachable)[0];
    const b = el(
      'button',
      { type: 'button' },
      el('b', {}, k === 'fast' ? t.tollOk : t.tollFree),
      el('small', {}, `${tr.km.toFixed(0)} km · ${duration(tr.minutes)}`),
      el('small', {}, low ? `${t.cheapestShort} ${price(low.price)}` : '…'),
    );
    b.setAttribute('aria-pressed', String(trip === tr));
    b.addEventListener('click', () => {
      trip = tr;
      shown = tripStations[k] ?? [];
      routeControls();
      render(shown);
      fitRoute();
    });
    box.append(b);
  }
}

$<HTMLInputElement>('#range').value = range ? String(range) : '';
$<HTMLInputElement>('#range').addEventListener('input', (e) => {
  range = Math.max(0, Number((e.currentTarget as HTMLInputElement).value) || 0);
  pref('fuel.range', String(range));
  if (mode === 'route') {
    kindTabs();
    render(shown);
  }
});

for (const b of $('#sort').querySelectorAll('button'))
  b.addEventListener('click', () => {
    sort = b.dataset.sort as typeof sort;
    for (const x of $('#sort').children) x.setAttribute('aria-pressed', String(x === b));
    render(shown);
  });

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
function directions(s: Station, a: NavApp) {
  const station = `${s.lat},${s.lon}`;
  if (mode === 'route' && trip && canStop(a)) return navUrl(a, trip.to, trip.from, station);
  return navUrl(a, station);
}

/** Google Maps and Waze everywhere; Apple Plans only on Apple devices. */
const isApple = /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent);
const navApps = (): NavApp[] => (isApple ? ['google', 'waze', 'apple'] : ['google', 'waze']);
const routeLabel = (a: NavApp) => (mode !== 'route' ? t.route : canStop(a) ? t.via : t.first);

/** Copies "address, city"; the button says so for a moment. */
async function copyAddress(btn: HTMLButtonElement, s: Station) {
  const text = `${s.address}, ${s.city}`;
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    // Older browsers or insecure contexts: fall back to a hidden textarea.
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.append(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
  }
  const old = btn.textContent;
  btn.textContent = `✓ ${t.copied}`;
  setTimeout(() => (btn.textContent = old), 1500);
}

/** Along a route: how far from the start by road, and the detour to get to the pump and back. */
function distanceLine(s: Station) {
  const far = !reachable(s);
  const line = el(
    'span',
    { className: `dist${far ? ' far' : ''}` },
    el('b', {}, `🧭 ${s.along!.toFixed(0)} km`),
    ` ${t.fromStart} · ${t.detour} +${(s.off! * 2).toFixed(1)} km`,
  );
  if (far) line.append(el('em', {}, ` ⚠ ${t.beyond}`));
  return line;
}

/** One station: the list shows the summary, the map popup adds all prices and services. */
function details(s: Station, best: boolean, tier: string, full = false) {
  const stale = Date.now() - s.updated > STALE_MS;
  const meta = [
    ...(s.along === undefined ? [`${s.km.toFixed(1)} km`] : []),
    `${t.updated} ${day.format(s.updated)}`,
    ...(stale ? [t.stale] : []),
    ...(s.allDay ? [t.allDay] : []),
    ...(s.highway ? [t.highway] : []),
  ];
  const addr = el(
    'span',
    { className: 'addr' },
    `${s.address}, ${s.city}`,
    el(
      'button',
      {
        type: 'button',
        className: 'copy',
        title: t.copy,
        onclick: (e) => void copyAddress(e.currentTarget as HTMLButtonElement, s),
      },
      `📋 ${t.copy}`,
    ),
  );
  const box = el(
    'div',
    {
      className: `station ${stale ? 'stale' : tier}${best ? ' best' : ''}${s.along !== undefined && !reachable(s) ? ' beyond' : ''}`,
    },
    el('b', { className: 'name' }, badge(s), stationName(s)),
    el('strong', {}, price(s.price)),
    el('span', { className: 'fuel' }, fuelName(fuel)),
    ...(best ? [el('em', {}, mode === 'route' ? t.cheapestWay : t.cheapest)] : []),
    addr,
    ...(s.along === undefined ? [] : [distanceLine(s)]),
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
      box.append(
        el(
          'ul',
          { className: 'services' },
          ...sortServices(s.services).map((x) =>
            el(
              'li',
              { title: serviceName(x) },
              el('span', { className: 'ico', ariaHidden: 'true' }, serviceIcon(x)),
              serviceName(x),
            ),
          ),
        ),
      );
  }
  box.append(
    el(
      'div',
      { className: 'go' },
      ...navApps().map((a) =>
        el(
          'a',
          { href: directions(s, a), target: '_blank', rel: 'noopener', title: routeLabel(a) },
          `${a === 'google' ? '🗺️' : a === 'waze' ? '🚙' : '🍎'} ${NAV_APPS[a]}`,
        ),
      ),
    ),
  );
  return box;
}

/** Draws the stations; returns how to open the cheapest one. */
function render(stations: Station[]) {
  layer.clearLayers();
  $('#list').replaceChildren();
  if (mode === 'near')
    L.circle([me.lat, me.lon], { radius: radius * 1000, weight: 1, fillOpacity: 0.04 }).addTo(
      layer,
    );
  const end = mode === 'route' && trip ? trip.line[trip.line.length - 1] : undefined;
  if (mode === 'route' && trip) {
    L.polyline(
      trip.line.map(([lon, lat]) => [lat, lon] as [number, number]),
      { color: '#315b8a', weight: 6, opacity: 0.8, interactive: false },
    ).addTo(layer);
    L.marker([end![1], end![0]], {
      icon: L.divIcon({ className: 'dest', html: el('span', {}, t.dest), iconSize: [0, 0] }),
      zIndexOffset: 2000,
      interactive: false,
    }).addTo(layer);
  }
  const start = mode === 'route' ? trip?.line[0] : undefined;
  L.circleMarker(
    start ? [start[1], start[0]] : mode === 'near' ? [me.lat, me.lon] : [centre.lat, centre.lon],
    { radius: 7, color: '#fff', fillColor: '#315b8a', fillOpacity: 1 },
  ).addTo(layer);
  const best = cheapestId(mode === 'route' ? stations.filter(reachable) : stations, Date.now());
  const base = (stations.find((s) => s.id === best) ?? stations[0])?.price ?? 0;
  const opens = new Map<string, () => void>();
  // `stations` is in price order. Cheapest last, so its marker ends up on top.
  for (let i = stations.length - 1; i >= 0; i--) {
    const s = stations[i]!;
    const isBest = s.id === best;
    const stale = Date.now() - s.updated > STALE_MS;
    const tier = tierOf(s.price, base);
    const size: [number, number] = isBest ? [90, 60] : [76, 50];
    const dot = mode === 'route' && i >= routeTags() && !isBest;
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
      popup.options.maxHeight = Math.max(160, Math.min(340, map.getSize().y - 100));
      popup
        .setLatLng([s.lat, s.lon])
        .setContent(details(s, isBest, tier, true))
        .openOn(map);
    };
    marker.on('click', open);
    opens.set(s.id, open);
  }

  // The list: the recommended station first, then in the chosen order.
  let rows = [...stations];
  if (mode === 'route' && sort === 'road') rows.sort((a, b) => a.along! - b.along!);
  if (mode !== 'area') rows.sort((a, b) => Number(b.id === best) - Number(a.id === best));
  if (mode !== 'route') rows = rows.slice(0, LIST_MAX);
  for (const s of rows) {
    const stale = Date.now() - s.updated > STALE_MS;
    const row = details(s, s.id === best, tierOf(s.price, base));
    row.tabIndex = 0;
    row.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).closest('a')) return;
      map.setView([s.lat, s.lon], 15);
      opens.get(s.id)?.();
      $('#map').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
    $('#list').append(el('li', { className: stale ? 'old' : '' }, row));
  }
  return best ? opens.get(best) : undefined;
}

let request = 0;
// A route being planned has its own counter: reloading the map must not cancel it.
let planId = 0;
let planning = false;
let shown: Station[] = [];
const duration = (min: number) =>
  `${Math.floor(min / 60)} h ${String(Math.round(min % 60)).padStart(2, '0')}`;

/** The line above the list: plain text, or with a spinner while a request is running. */
function setStatus(text: string, busy = false) {
  const status = $('#status');
  status.className = '';
  status.replaceChildren(...(busy ? [el('span', { className: 'cy-spinner' })] : []), text);
}

/** The price feed, asked twice before giving up: a hung or 5xx first request often succeeds again. */
async function prices(url: string): Promise<unknown> {
  for (let tries = 2; ; tries--) {
    try {
      const res = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(10_000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (error) {
      if (tries <= 1) throw error;
    }
  }
}

/** Loads the stations of the current search. `pick` also opens the cheapest one. */
async function load(pick = false) {
  const mine = ++request;
  const status = $('#status');
  routeControls();
  if (mode === 'area' && map.getZoom() < MIN_ZOOM) {
    shown = [];
    render([]);
    setStatus(t.zoomIn);
    return;
  }
  setStatus(mode === 'route' ? t.searching : t.loading, true);
  let area: string;
  let from = me;
  if (mode === 'near') area = around(me.lat, me.lon, radius);
  else if (mode === 'route' && trip) {
    area = '';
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
    let stations: Station[];
    if (mode === 'route' && trip) {
      // Each road gets its own stations, so the two can be compared.
      const active = trip;
      tripStations = {};
      await Promise.all(
        (Object.values(trips) as Trip[]).map(async (tr) => {
          const step = Math.max(25, tr.km / 25);
          const where = corridorBoxes(tr.line, CORRIDOR_KM, step).map(inBox).join(' or ');
          const rows = await prices(queryUrl(fuel, where));
          const all = parseStations(rows, fuel, tr.line[0]![1], tr.line[0]![0], Date.now());
          tripStations[tr.kind] = all
            .map((s) => ({ ...s, ...onRoute(s.lat, s.lon, tr.line) }))
            .filter((s) => s.off <= CORRIDOR_KM);
        }),
      );
      if (mine !== request) return;
      stations = tripStations[active.kind] ?? [];
      routeControls();
    } else {
      const rows = await prices(queryUrl(fuel, area));
      stations = parseStations(rows, fuel, from.lat, from.lon, Date.now());
      if (mine !== request) return; // a newer search has started
    }
    shown = stations;
    const openBest = render(stations);
    setStatus(
      !stations.length ? t.none : `${stations.length} ${mode === 'route' ? t.onWay : t.count}`,
    );
    if (pick && mode === 'near') openBest?.();
  } catch (error) {
    if (mine !== request) return;
    // Kept in the console so a failure can be diagnosed (HTTP status, CORS, timeout).
    console.warn('fuel prices request failed', error);
    shown = [];
    render([]);
    const retry = el('button', { type: 'button' }, t.retry);
    retry.addEventListener('click', () => void load(pick));
    status.className = 'cy-state cy-state-error';
    status.replaceChildren(t.failed, retry);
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

/** The "start from my location" choice: on while the start field is empty. */
const fromMe = $<HTMLButtonElement>('#from-me');
const fromState = $('#from-state');
function setFromMe(on: boolean, state = '') {
  fromMe.classList.toggle('on', on);
  fromMe.setAttribute('aria-pressed', String(on));
  fromState.textContent = on ? state : '';
  fromState.className = state === t.denied ? 'bad' : '';
}
/** Asks for the position and says what happened next to the button. */
function locateFrom() {
  setFromMe(true, t.locating);
  return position().then(
    (p) => (setFromMe(true, `✓ ${t.located}`), p),
    (e) => (setFromMe(true, t.denied), Promise.reject(e as Error)),
  );
}
fromMe.addEventListener('click', () => {
  $<HTMLInputElement>('#from').value = '';
  hideSuggestions();
  locateFrom().catch(() => undefined);
});
$<HTMLInputElement>('#from').addEventListener('input', (e) => {
  const empty = !(e.currentTarget as HTMLInputElement).value.trim();
  setFromMe(empty);
});

// IGN lookups sometimes hang in the browser, and keep hanging for the same URL while a new one
// answers at once: so every try has its own URL, a short time limit, and there is a second try.
async function lookup(url: string, tries = 3): Promise<Response> {
  try {
    return await fetch(`${url}&_=${Date.now()}`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(5_000),
    });
  } catch (error) {
    if (tries <= 1) throw error;
    return lookup(url, tries - 1);
  }
}

interface Place {
  at: LonLat;
  label: string;
}

/** Address and place suggestions (IGN Géoplateforme): knows streets, towns, stations, parks. */
async function suggest(q: string): Promise<Place[]> {
  const res = await lookup(
    `https://data.geopf.fr/geocodage/completion/?maximumResponses=5&text=${encodeURIComponent(q)}`,
  );
  const found = (await res.json()) as { results?: { x: number; y: number; fulltext: string }[] };
  return (found.results ?? []).map((r) => ({ at: [r.x, r.y], label: r.fulltext }));
}

/** What was chosen from the list for each input, else the best match for what was typed. */
const picked = new Map<HTMLInputElement, Place>();
async function find(input: HTMLInputElement): Promise<Place | undefined> {
  const q = input.value.trim();
  const chosen = picked.get(input);
  if (chosen?.label === q) return chosen;
  return (await suggest(q))[0];
}

async function plan() {
  const mine = ++planId;
  planning = true;
  window.clearTimeout(timer);
  request++; // a map load still in flight must not overwrite the planning status
  hideSuggestions();
  const status = $('#status');
  const fail = (message: string) => {
    if (mine !== planId) return;
    planning = false;
    setStatus(message);
    status.scrollIntoView({ block: 'nearest' });
  };
  setStatus(t.routing, true);
  const fromInput = $<HTMLInputElement>('#from');
  const typed = fromInput.value.trim();
  try {
    let from: LonLat | undefined;
    if (typed) from = (await find(fromInput))?.at;
    else {
      const p = await locateFrom().catch(() => undefined);
      if (!p) {
        if (mine === planId) fromInput.focus();
        return fail(t.needFrom);
      }
      from = [p.lon, p.lat];
    }
    const to = await find($<HTMLInputElement>('#to'));
    if (!from || !to) return fail(t.notFound);
    const ask = async (kind: RouteKind) => {
      const res = await lookup(routeUrl(from, to.at, kind));
      if (!res.ok) throw new Error(`route ${res.status}`);
      const r = (await res.json()) as {
        geometry: { coordinates: LonLat[] };
        distance: number;
        duration: number;
      };
      return {
        line: r.geometry.coordinates,
        km: r.distance / 1000,
        minutes: r.duration / 60,
        kind,
        label: to.label,
        from: typed ? `${from[1]},${from[0]}` : '',
        to: `${to.at[1]},${to.at[0]}`,
      } satisfies Trip;
    };
    const [fast, free] = await Promise.allSettled([ask('fast'), ask('free')]);
    // Without motorways may fail (no such road) or give the same road: then there is one choice.
    const main = fast.status === 'fulfilled' ? fast.value : undefined;
    const other = free.status === 'fulfilled' ? free.value : undefined;
    if (!main && !other) return fail(t.noRoute);
    if (mine !== planId) return;
    planning = false;
    const same =
      !!main &&
      !!other &&
      Math.abs(main.km - other.km) < 0.5 &&
      Math.abs(main.minutes - other.minutes) < 1;
    trips = {};
    if (main) trips.fast = main;
    if (other && !same) trips.free = other;
    if (!main && other) trips.free = other;
    sameRoute = same;
    trip = trips.fast ?? trips.free;
    tripStations = {};
    mode = 'route';
    map.closePopup();
    // First the route itself; the stations follow.
    shown = [];
    routeControls();
    render(shown);
    ($('.panel') as HTMLElement).scrollTop = 0;
    fitRoute();
    void load();
  } catch {
    fail(t.noRoute);
  }
}

function fitRoute() {
  if (!trip) return;
  map.closePopup();
  map.fitBounds(L.latLngBounds(trip.line.map(([lon, lat]) => [lat, lon] as [number, number])), {
    padding: [40, 40],
  });
}

function hideSuggestions() {
  window.clearTimeout(typing);
  $('#suggest').hidden = true;
}

let typing: number | undefined;
for (const input of [$<HTMLInputElement>('#to'), $<HTMLInputElement>('#from')]) {
  input.addEventListener('input', () => {
    hideSuggestions();
    const q = input.value.trim();
    if (q.length < 3) return;
    typing = window.setTimeout(async () => {
      const places = await suggest(q).catch(() => []);
      if (input.value.trim() !== q || !places.length) return;
      const list = $('#suggest');
      list.replaceChildren(
        ...places.map((place) => {
          const b = el('button', { type: 'button' }, place.label);
          b.addEventListener('click', () => {
            input.value = place.label;
            picked.set(input, place);
            hideSuggestions();
            // Choosing where to go is enough to see the route.
            if (input.id === 'to') void plan();
          });
          return el('li', {}, b);
        }),
      );
      input.after(list);
      list.hidden = false;
    }, 250);
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') hideSuggestions();
  });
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
    const c = (await suggest(q))[0]?.at;
    if (!c) return void setStatus(t.notFound);
    moveTo(c[1], c[0]);
  } catch {
    setStatus(t.notFound);
  }
});

$('#locate').addEventListener('click', () => {
  setStatus(t.loading, true);
  position().then(
    (p) => {
      me = centre = p;
      showNear();
    },
    () => setStatus(t.noGeo),
  );
});

$('#route').addEventListener('submit', (e) => {
  e.preventDefault();
  if ($<HTMLInputElement>('#to').value.trim().length >= 3) void plan();
});

$('#whole').addEventListener('click', fitRoute);

$('#reset').addEventListener('click', () => {
  mode = 'area';
  trip = undefined;
  trips = {};
  map.closePopup();
  if (map.getZoom() < MIN_ZOOM) map.setZoom(MIN_ZOOM);
  void load();
});

// ?me=1: ?lat=&lon= is the visitor's own position, located on couyaya.com: list what is around it,
// then check the live position in case the link is old.
if (params.get('me') === '1' && me.lat === num('lat') && me.lon === num('lon')) {
  showNear();
  position().then(
    (p) => {
      if (mode !== 'near' || L.latLng(p.lat, p.lon).distanceTo([me.lat, me.lon]) < 100) return;
      me = centre = p;
      showNear();
    },
    () => {},
  );
} else void load();
fetch('/fuel/names.json')
  .then((r) => (r.ok ? r.json() : {}))
  .then((n: Record<string, string>) => {
    names = n;
    if (shown.length) render(shown);
  })
  .catch(() => {});
