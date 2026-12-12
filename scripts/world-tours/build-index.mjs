// Builds the working index the World VFR tours are planned and checked
// against (data/world-tours/README.md): every airport of X-Plane 12's global
// apt.dat with its country, and the shipped Wikidata sights with their names.
//
//   node scripts/world-tours/build-index.mjs <apt.dat> <work folder>
//
// Writes <work>/airports.json and <work>/sights.json. The names of the sights
// are asked of the Wikidata API once (50 at a time) and kept in
// <work>/sight-labels.json, so a second run asks for nothing.
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { createReadStream } from 'node:fs';
import { gunzipSync } from 'node:zlib';

const [aptDat, work] = process.argv.slice(2);
if (aptDat === undefined || work === undefined) {
  console.error('usage: build-index.mjs <apt.dat> <work folder>');
  process.exit(1);
}
const root = path.resolve(import.meta.dirname, '..', '..');
await mkdir(work, { recursive: true });

const gz = async (file) => gunzipSync(await readFile(path.join(root, file))).toString('utf8');

/** A CSV line split on commas outside quotes. */
function csvLine(line) {
  const out = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quoted) {
      if (c === '"' && line[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') {
      out.push(field);
      field = '';
    } else field += c;
  }
  out.push(field);
  return out;
}

// --- OurAirports: country and type by any of its codes ---------------------
const ourAirports = new Map();
{
  const lines = (await gz('data/ourairports/airports.csv.gz')).split('\n');
  const head = csvLine(lines[0]);
  const col = (name) => head.indexOf(name);
  const [ident, type, country, gps, local, icao, sched] = [
    'ident',
    'type',
    'iso_country',
    'gps_code',
    'local_code',
    'icao_code',
    'scheduled_service',
  ].map(col);
  for (const line of lines.slice(1)) {
    if (line.trim() === '') continue;
    const f = csvLine(line);
    const entry = { cc: f[country], type: f[type], scheduled: f[sched] === 'yes' };
    for (const code of [f[ident], f[icao], f[gps], f[local]]) {
      if (code && !ourAirports.has(code)) ourAirports.set(code, entry);
    }
  }
}

// --- country outlines for airports OurAirports does not know ---------------
const outlines = JSON.parse(await gz('data/areas/countries.json.gz'));
const boxes = Object.entries(outlines).map(([code, { polygons }]) => {
  let [w, s, e, n] = [180, 90, -180, -90];
  for (const polygon of polygons)
    for (const [x, y] of polygon[0]) {
      w = Math.min(w, x);
      e = Math.max(e, x);
      s = Math.min(s, y);
      n = Math.max(n, y);
    }
  return { code, polygons, box: [w, s, e, n] };
});
function inRing(ring, x, y) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
function countryAt(lon, lat) {
  for (const { code, polygons, box } of boxes) {
    if (lon < box[0] - 0.05 || lon > box[2] + 0.05 || lat < box[1] - 0.05 || lat > box[3] + 0.05)
      continue;
    for (const polygon of polygons) if (inRing(polygon[0], lon, lat)) return code;
  }
  return null;
}

// --- apt.dat ---------------------------------------------------------------
const Kind = { 1: 'land', 16: 'sea', 17: 'heli' };
/** apt.dat runway surface codes: asphalt and concrete (1, 2 and X-Plane 12's 20-38, 50-57), water, the rest soft. */
const surfaceOf = (code) => {
  const n = Number(code);
  if (n === 1 || n === 2 || n === 15 || (n >= 20 && n <= 38) || (n >= 50 && n <= 57))
    return 'paved';
  return n === 13 ? 'water' : 'soft';
};
const airports = [];
let current = null;
const finish = () => {
  if (current === null) return;
  const { lats, lons } = current;
  if (lats.length === 0 && current.lat === undefined) return;
  const lat = current.lat ?? lats.reduce((a, b) => a + b, 0) / lats.length;
  const lon = current.lon ?? lons.reduce((a, b) => a + b, 0) / lons.length;
  const known = ourAirports.get(current.id) ?? ourAirports.get(current.icao ?? '');
  airports.push({
    id: current.id,
    name: current.name,
    lat: Math.round(lat * 1e5) / 1e5,
    lon: Math.round(lon * 1e5) / 1e5,
    kind: current.kind,
    rwyM: Math.round(current.rwyM),
    surface: current.surface,
    closed: current.closed,
    cc: known?.cc ?? countryAt(lon, lat),
    type: known?.type ?? null,
    scheduled: known?.scheduled ?? false,
  });
};
const toRad = Math.PI / 180;
const metres = (la1, lo1, la2, lo2) => {
  const dLa = (la2 - la1) * toRad;
  const dLo = (lo2 - lo1) * toRad;
  const a =
    Math.sin(dLa / 2) ** 2 + Math.cos(la1 * toRad) * Math.cos(la2 * toRad) * Math.sin(dLo / 2) ** 2;
  return 6371000 * 2 * Math.asin(Math.sqrt(a));
};
for await (const line of createInterface({ input: createReadStream(aptDat, 'latin1') })) {
  const parts = line.trim().split(/\s+/);
  const code = parts[0];
  if (code === '1' || code === '16' || code === '17') {
    finish();
    const name = parts.slice(5).join(' ');
    current = {
      id: parts[4],
      name,
      kind: Kind[code],
      closed: /^\[X\]/i.test(name),
      rwyM: 0,
      surface: null,
      lats: [],
      lons: [],
    };
  } else if (current === null) continue;
  else if (code === '100' && parts.length >= 20) {
    const [la1, lo1, la2, lo2] = [parts[9], parts[10], parts[18], parts[19]].map(Number);
    const length = metres(la1, lo1, la2, lo2);
    current.lats.push(la1, la2);
    current.lons.push(lo1, lo2);
    if (length > current.rwyM) {
      current.rwyM = length;
      current.surface = surfaceOf(parts[2]);
    }
  } else if (code === '101' && parts.length >= 9) {
    const [la1, lo1, la2, lo2] = [parts[4], parts[5], parts[7], parts[8]].map(Number);
    current.lats.push(la1, la2);
    current.lons.push(lo1, lo2);
    if (current.kind === 'sea' && current.surface === null) {
      current.surface = 'water';
      current.rwyM = metres(la1, lo1, la2, lo2);
    }
  } else if (code === '102' && parts.length >= 4) {
    current.lats.push(Number(parts[2]));
    current.lons.push(Number(parts[3]));
    if (current.surface === null) current.surface = 'helipad';
  } else if (code === '1302' && parts[1] === 'datum_lat') current.lat = Number(parts[2]);
  else if (code === '1302' && parts[1] === 'datum_lon') current.lon = Number(parts[2]);
  else if (code === '1302' && parts[1] === 'icao_code') current.icao = parts[2];
  else if (code === '99') break;
}
finish();
await writeFile(path.join(work, 'airports.json'), JSON.stringify(airports));
console.log(
  `airports: ${airports.length}, without country: ${airports.filter((a) => !a.cc).length}`,
);

// --- sights with names -----------------------------------------------------
const shipped = JSON.parse(await gz('data/areas/sights.json.gz'));
const labelsFile = path.join(work, 'sight-labels.json');
const labels = existsSync(labelsFile) ? JSON.parse(await readFile(labelsFile, 'utf8')) : {};
const missing = shipped.sights.map(([id]) => `Q${id}`).filter((q) => !(q in labels));
// The Wikidata Query Service, 400 items a request: far fewer requests than the API.
const Batch = 400;
const Pause = 2000;
for (let i = 0; i < missing.length; i += Batch) {
  const values = missing
    .slice(i, i + Batch)
    .map((q) => `wd:${q}`)
    .join(' ');
  const query = `SELECT ?item ?en ?uk WHERE { VALUES ?item { ${values} }
    OPTIONAL { ?item rdfs:label ?en FILTER(LANG(?en) = "en") }
    OPTIONAL { ?item rdfs:label ?uk FILTER(LANG(?uk) = "uk") } }`;
  let response;
  for (let attempt = 0; ; attempt++) {
    response = await fetch('https://query.wikidata.org/sparql', {
      method: 'POST',
      headers: {
        'User-Agent': 'xtour-world-tours-index/1.0',
        Accept: 'application/sparql-results+json',
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({ query }),
    });
    if (response.ok) break;
    if (attempt > 6) throw new Error(`Wikidata Query Service ${response.status}`);
    const wait = Number(response.headers.get('retry-after')) || 15 * (attempt + 1);
    await new Promise((resolve) => setTimeout(resolve, wait * 1000));
  }
  const { results } = await response.json();
  for (const q of missing.slice(i, i + Batch)) labels[q] ??= { en: null, uk: null };
  for (const row of results.bindings) {
    const q = row.item.value.split('/').at(-1);
    labels[q] = { en: row.en?.value ?? labels[q].en, uk: row.uk?.value ?? labels[q].uk };
  }
  await writeFile(labelsFile, JSON.stringify(labels));
  console.log(`labels ${Math.min(i + Batch, missing.length)}/${missing.length}`);
  await new Promise((resolve) => setTimeout(resolve, Pause));
}
await writeFile(labelsFile, JSON.stringify(labels));
const sights = shipped.sights.map(([id, lon, lat, sitelinks, cls]) => ({
  q: `Q${id}`,
  en: labels[`Q${id}`]?.en ?? null,
  uk: labels[`Q${id}`]?.uk ?? null,
  lat,
  lon,
  sitelinks,
  class: shipped.classes[cls],
  cc: countryAt(lon, lat),
}));
await writeFile(path.join(work, 'sights.json'), JSON.stringify(sights));
console.log(`sights: ${sights.length}, named: ${sights.filter((s) => s.en).length}`);
