// Station names are not in the government feed: match each station to the nearest OpenStreetMap
// fuel station (ODbL) and ship the result as a small static file.
import { writeFileSync } from 'node:fs';

/** Flat-earth distance: exact enough below a kilometre. */
const distanceKm = (aLat, aLon, bLat, bLon) =>
  111.2 * Math.hypot(aLat - bLat, (aLon - bLon) * Math.cos((aLat * Math.PI) / 180));

const MAX_KM = 0.15;
const UA = { 'User-Agent': 'couyaya-fuel/1.0' };
const get = async (url, init) => {
  const res = await fetch(url, init);
  if (!res.ok) throw new Error(`${res.status} ${new URL(url).host}`);
  return res;
};

const official = await (
  await get(
    'https://data.economie.gouv.fr/api/explore/v2.1/catalog/datasets/prix-des-carburants-en-france-flux-instantane-v2/exports/json?select=id,geom',
    { headers: UA },
  )
).json();

const query =
  '[out:csv(::lat,::lon,brand,name,operator;false;"\\t")][timeout:180];' +
  'area["ISO3166-1"="FR"][admin_level=2]->.fr;nwr["amenity"="fuel"](area.fr);out center;';
// The public Overpass servers are often busy: try each a few times.
const download = async () => {
  const hosts = ['overpass-api.de', 'overpass.private.coffee'];
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await get(`https://${hosts[attempt % hosts.length]}/api/interpreter`, {
        method: 'POST',
        headers: UA,
        body: new URLSearchParams({ data: query }),
      });
      const text = await res.text();
      // A busy mirror can answer 200 with an empty result.
      const lines = text.split('\n').length;
      if (lines < 5000)
        throw new Error(`only ${lines} lines from ${hosts[attempt % hosts.length]}`);
      return text;
    } catch (e) {
      if (attempt >= 7) throw e;
      console.log(`${e.message}, retrying`);
      await new Promise((r) => setTimeout(r, 20_000));
    }
  }
};
const csv = await download();

// Bucket by ~1 km cell so each station only looks at its neighbours.
const cell = (lat, lon) => `${Math.round(lat * 100)},${Math.round(lon * 100)}`;
const grid = new Map();
for (const line of csv.split('\n')) {
  const [lat, lon, brand, name, operator] = line.split('\t');
  const label = (brand || name || operator || '').split(';')[0].trim();
  if (!label) continue;
  const p = { lat: Number(lat), lon: Number(lon), label };
  const k = cell(p.lat, p.lon);
  grid.set(k, [...(grid.get(k) ?? []), p]);
}

const names = {};
for (const s of official) {
  if (!s.geom) continue;
  const { lat, lon } = s.geom;
  let best;
  for (let dy = -1; dy <= 1; dy++)
    for (let dx = -1; dx <= 1; dx++)
      for (const p of grid.get(`${Math.round(lat * 100) + dy},${Math.round(lon * 100) + dx}`) ??
        []) {
        const km = distanceKm(lat, lon, p.lat, p.lon);
        if (km <= MAX_KM && (!best || km < best.km)) best = { km, label: p.label };
      }
  if (best) names[s.id] = best.label;
}

const count = Object.keys(names).length;
// A truncated download must not silently wipe the file.
if (count < 5000) throw new Error(`only ${count} matches`);
writeFileSync('public/names.json', JSON.stringify(names));
console.log(`${count} of ${official.length} stations named`);
