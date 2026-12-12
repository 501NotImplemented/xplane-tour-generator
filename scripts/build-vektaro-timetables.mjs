// Builds the timetables that come with the app
// (packages/core/src/timetable/built-in-timetables.ts): the departures in
// the archived airline schedules VEKTARO shows on the page of each Ukrainian
// airport, one timetable an airport and season.
//
//   node scripts/build-vektaro-timetables.mjs
//
// Reads VEKTARO's airport list, then each Ukrainian airport's page
// (…/uk/airports/<ICAO>/?hf=all) with a pause between pages, and checks
// that every season has as many flights as its heading counts. The cities
// come from OurAirports (data/ourairports/airports.csv.gz), with the names
// below where its municipality is a suburb or the airport has closed.
// Times stay UTC, as the pages give them; an arrival is the departure and
// the flying time. Run Prettier on the file afterwards.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const output = path.join(root, 'packages', 'core', 'src', 'timetable', 'built-in-timetables.ts');
const airportsCsv = path.join(root, 'data', 'ourairports', 'airports.csv.gz');
const Site = 'https://vektaro.in.ua';
const UserAgent = 'XTourGenerator/0.1 (X-Plane tour planner; build script)';
const PauseMs = 1000;
const MinutesPerDay = 1440;
const MinutesPerHour = 60;
/** The ids are UUIDs (version 5) of "<ICAO>-<year>-<season>" in this namespace, so they keep. */
const Namespace = '6b1f4d1e-2f0a-4c7e-9a51-7c0e5a3b2d10';
const Built = '2026-12-12T00:00:00.000Z';

const Weekdays = {
  понеділок: 1,
  вівторок: 2,
  середа: 3,
  четвер: 4,
  пʼятниця: 5,
  "п'ятниця": 5,
  субота: 6,
  неділя: 7,
};
const Seasons = { літній: 'summer', зимовий: 'winter' };
const Cities = {
  EBBR: 'Brussels',
  EBOS: 'Ostend',
  DTTJ: 'Djerba',
  EDDB: 'Berlin',
  EDDK: 'Cologne',
  EDDP: 'Leipzig',
  EDDT: 'Berlin Tegel',
  EDFH: 'Frankfurt Hahn',
  EFHK: 'Helsinki',
  EGCC: 'Manchester',
  EGGW: 'London Luton',
  EGKK: 'London Gatwick',
  EGLL: 'London Heathrow',
  EGSS: 'London Stansted',
  EGPH: 'Edinburgh',
  ENGM: 'Oslo',
  ENTO: 'Sandefjord',
  EPKK: 'Kraków',
  GMAD: 'Agadir',
  HLLT: 'Tripoli',
  LDZA: 'Zagreb',
  LFMN: 'Nice',
  LFPG: 'Paris',
  LFSB: 'Basel/Mulhouse',
  LGAT: 'Athens Hellinikon',
  LGAV: 'Athens',
  LGKO: 'Kos',
  LGKR: 'Corfu',
  LIMC: 'Milan',
  LIME: 'Bergamo',
  LIPO: 'Brescia',
  LIPX: 'Verona',
  LIPY: 'Ancona',
  LIPZ: 'Venice',
  LIRN: 'Naples',
  LJLJ: 'Ljubljana',
  LMML: 'Malta',
  LRBS: 'Bucharest Băneasa',
  LROP: 'Bucharest',
  LTBA: 'Istanbul Atatürk',
  LTBJ: 'Izmir',
  LTFJ: 'Istanbul Sabiha Gökçen',
  UGKO: 'Kutaisi',
  UKBB: 'Kyiv Boryspil',
  UKCC: 'Donetsk',
  UKCW: 'Luhansk',
  UKKG: 'Kropyvnytskyi',
  UKKK: 'Kyiv Zhuliany',
  UKWW: 'Vinnytsia',
  VTBD: 'Bangkok Don Mueang',
  VTBS: 'Bangkok Suvarnabhumi',
  ZSPD: 'Shanghai',
};

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const entities = { amp: '&', lt: '<', gt: '>', quot: '"', '#039': "'", '#39': "'", nbsp: ' ' };
const unescape = (text) =>
  text.replace(/&(#?\w+);/gu, (all, name) =>
    name.startsWith('#x')
      ? String.fromCodePoint(Number.parseInt(name.slice(2), 16))
      : name.startsWith('#') && !(name in entities)
        ? String.fromCodePoint(Number(name.slice(1)))
        : (entities[name] ?? all),
  );
const plain = (html) =>
  unescape(html.replace(/<[^>]+>/gu, ' '))
    .replace(/\s+/gu, ' ')
    .trim();

async function page(url) {
  const response = await fetch(url, { headers: { 'User-Agent': UserAgent } });
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  return response.text();
}

/** The flights of an airport's page, checked against the counts the page gives. */
function flightsOf(html, origin) {
  const total = /архівних розкладів<\/h2><span class="meta">(\d+)/u.exec(html);
  if (total === null) return [];
  const flights = [];
  for (const [, block] of html.matchAll(
    /<details class="[^"]*hf-y[^"]*"[^>]*>(.*?)<\/details>/gsu,
  )) {
    const heading =
      /<summary><b class="mono">(\d{4})<\/b>\s*(\S+) розклад\s*<span class="meta">· (\d+)<\/span>/u.exec(
        block,
      );
    if (heading === null) throw new Error(`${origin}: a season without its heading`);
    const [, year, seasonName, count] = heading;
    const season = Seasons[seasonName];
    if (season === undefined) throw new Error(`${origin}: season ${seasonName}`);
    const rows = [...block.matchAll(/<tr>(.*?)<\/tr>/gsu)]
      .map((match) => match[1])
      .filter((row) => row.includes('<td'));
    if (rows.length !== Number(count)) {
      throw new Error(`${origin} ${year} ${season}: ${count} counted, ${rows.length} found`);
    }
    for (const row of rows) {
      const cells = [...row.matchAll(/<td[^>]*>(.*?)<\/td>/gsu)].map((match) => match[1]);
      const icao = /<b>([^<]+)<\/b>/u.exec(cells[0])[1].trim();
      const iata = /<span class="meta">([^<]+)<\/span>/u.exec(cells[0])?.[1].trim();
      const to = /<span class="mono">([A-Z0-9]{4})<\/span>/u.exec(cells[2])[1];
      const dayNames = /<td class="mono" title="([^"]*)"/u.exec(row)[1];
      const days = [...new Set(dayNames.split(',').map((name) => Weekdays[name.trim()]))].sort();
      if (days.some((day) => day === undefined))
        throw new Error(`${origin} ${icao}: days ${dayNames}`);
      const aircraft = [
        ...cells[6].matchAll(/class="mono"[^>]*title="([^"]*)"[^>]*>([A-Z0-9]+)</gu),
      ].map(([, name, code]) => ({ code, name: unescape(name) }));
      flights.push({
        origin,
        year: Number(year),
        season,
        number: iata ?? icao,
        airline: plain(cells[1]),
        to,
        days,
        departs: plain(cells[4]),
        flying: plain(cells[5]),
        aircraft,
      });
    }
  }
  if (flights.length !== Number(total[1])) {
    throw new Error(`${origin}: ${total[1]} counted, ${flights.length} found`);
  }
  return flights;
}

/** OurAirports' municipality of each airport, cleaned, else its name; then the names above. */
function cities() {
  const lines = gunzipSync(readFileSync(airportsCsv)).toString('utf8').split('\n');
  const split = (line) => {
    const fields = [];
    let field = '';
    let quoted = false;
    for (let at = 0; at < line.length; at += 1) {
      const char = line[at];
      if (quoted) {
        if (char === '"' && line[at + 1] === '"') {
          field += '"';
          at += 1;
        } else if (char === '"') quoted = false;
        else field += char;
      } else if (char === '"') quoted = true;
      else if (char === ',') {
        fields.push(field);
        field = '';
      } else field += char;
    }
    fields.push(field.replace(/\r$/u, ''));
    return fields;
  };
  const header = split(lines[0]);
  const ident = header.indexOf('ident');
  const name = header.indexOf('name');
  const municipality = header.indexOf('municipality');
  const names = {};
  for (const line of lines.slice(1)) {
    if (line === '') continue;
    const fields = split(line);
    const city = fields[municipality]
      .replace(/\s*\([^)]*\)\s*$/u, '')
      .split(',')[0]
      .trim();
    names[fields[ident]] = city === '' ? fields[name] : city;
  }
  return { ...names, ...Cities };
}

function uuid5(name) {
  const bytes = createHash('sha1')
    .update(Buffer.from(Namespace.replaceAll('-', ''), 'hex'))
    .update(name, 'utf8')
    .digest()
    .subarray(0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x50;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

const clock = (minutes) =>
  `${String(Math.floor(minutes / MinutesPerHour)).padStart(2, '0')}:${String(minutes % MinutesPerHour).padStart(2, '0')}`;
const minutesOf = (time) => {
  const match = /^(\d{1,2}):(\d{2})$/u.exec(time);
  return match === null ? undefined : Number(match[1]) * MinutesPerHour + Number(match[2]);
};
function arrival(departs, flying) {
  const start = minutesOf(departs);
  const length = minutesOf(flying);
  if (start === undefined) throw new Error(`departure ${departs}`);
  return length === undefined ? null : clock((start + length) % MinutesPerDay);
}
const quote = (text) => `'${text.replaceAll('\\', '\\\\').replaceAll("'", "\\'")}'`;
const key = (code) => (/^[A-Z_][A-Z0-9_]*$/u.test(code) ? code : quote(code));

const list = await page(`${Site}/uk/airports/`);
const idents = [
  ...new Set([...list.matchAll(/airports\/(UK[A-Z0-9]{2})\//gu)].map((match) => match[1])),
].sort();
const flights = [];
for (const ident of idents) {
  const found = flightsOf(await page(`${Site}/uk/airports/${ident}/?hf=all`), ident);
  console.log(`${ident}: ${found.length}`);
  flights.push(...found);
  await pause(PauseMs);
}

const names = cities();
const places = [...new Set(flights.flatMap((flight) => [flight.origin, flight.to]))].sort();
const unnamed = places.filter((place) => names[place] === undefined);
if (unnamed.length > 0) throw new Error(`No city for ${unnamed.join(', ')}: add it to Cities.`);
const typeNames = new Map();
for (const flight of flights) {
  for (const type of flight.aircraft)
    if (!typeNames.has(type.code)) typeNames.set(type.code, type.name);
}
const seasons = new Map();
for (const flight of flights) {
  const id = `${flight.origin}-${flight.year}-${flight.season}`;
  if (!seasons.has(id)) seasons.set(id, { ...flight, flights: [] });
  seasons.get(id).flights.push(flight);
}
const ordered = [...seasons.values()].sort(
  (a, b) => a.origin.localeCompare(b.origin) || b.year - a.year || a.season.localeCompare(b.season),
);

const out = [];
out.push(`/**
 * Timetables that come with the app: departures from Ukrainian airports
 * in the archived airline schedules VEKTARO shows on its airport pages,
 * one timetable an airport and season. The page shows only some flights of a few
 * airlines each year, not the whole schedule. Times are UTC; the arrival is
 * the departure and the flying time the page gives.
 *
 * Made by scripts/build-vektaro-timetables.mjs from
 * https://vektaro.in.ua/uk/airports/<ICAO>/?hf=all on ${Built.slice(0, 10)};
 * cities from OurAirports.
 */
import {
  LineReading,
  TimeBasis,
  TimetableFormat,
  TimetableLayout,
  type Timetable,
  type TimetableLine,
} from './timetable';

export const BuiltInTimetableSource = {
  name: 'VEKTARO',
  url: 'https://vektaro.in.ua/',
  /** The airport page the timetables of an airport come from. */
  page: (ident: string): string => \`https://vektaro.in.ua/uk/airports/\${ident}/?hf=all\`,
} as const;

const Issuer = 'VEKTARO, archived airline schedules';
const Stamp = '${Built}';

/** The cities of the airports, by ident. */
const Cities: Readonly<Record<string, string>> = {`);
for (const place of places) out.push(`  ${key(place)}: ${quote(names[place])},`);
out.push(`};

/** The aircraft types' names, by ICAO code ("B738": "Boeing 737-800"). */
const AircraftNames: Readonly<Record<string, string>> = {`);
for (const code of [...typeNames.keys()].sort())
  out.push(`  ${key(code)}: ${quote(typeNames.get(code))},`);
out.push(`};

/** The name of an aircraft type of these timetables; undefined when not one of theirs. */
export function builtInAircraftName(code: string): string | undefined {
  return AircraftNames[code];
}

/**
 * A flight: number, airline, airport flown to, days (1 Monday … 7 Sunday),
 * departs and arrives (UTC; null: the flying time is not known), aircraft.
 */
type Flight = readonly [string, string, string, string, string, string | null, string];

interface Season {
  readonly id: string;
  /** The airport the flights leave from. */
  readonly origin: string;
  readonly year: number;
  readonly season: 'summer' | 'winter';
  readonly flights: readonly Flight[];
}

const Seasons: readonly Season[] = [`);
for (const season of ordered) {
  out.push(`  {
    id: ${quote(uuid5(`${season.origin}-${season.year}-${season.season}`))},
    origin: ${quote(season.origin)},
    year: ${season.year},
    season: ${quote(season.season)},
    flights: [`);
  for (const flight of season.flights) {
    const arrives = arrival(flight.departs, flight.flying);
    out.push(
      `      [${[flight.number, flight.airline, flight.to, flight.days.join(','), flight.departs].map(quote).join(', ')}, ${arrives === null ? 'null' : quote(arrives)}, ${quote(flight.aircraft.map((type) => type.code).join('/'))}],`,
    );
  }
  out.push(`    ],
  },`);
}
out.push(`];

function line(
  origin: string,
  [flightNumber, airline, to, days, departs, arrives, aircraft]: Flight,
): TimetableLine {
  return {
    from: Cities[origin] ?? origin,
    to: Cities[to] ?? to,
    fromIdent: origin,
    toIdent: to,
    flightNumber,
    aircraft,
    days,
    departs,
    arrives,
    fare: null,
    remarks: airline,
    reading: LineReading.sure,
  };
}

/** The timetables that come with the app: by airport, the latest season first. */
export const BuiltInTimetables: readonly Timetable[] = Seasons.map((season) => ({
  format: TimetableFormat.name,
  formatVersion: TimetableFormat.version,
  id: season.id,
  title: \`\${Cities[season.origin] ?? season.origin} (\${season.origin}) departures, \${season.season} \${season.year}\`,
  issuer: Issuer,
  validFrom: null,
  validTo: null,
  timeBasis: TimeBasis.utc,
  currency: null,
  layout: TimetableLayout.airportBoard,
  pictureName: null,
  lines: season.flights.map((flight) => line(season.origin, flight)),
  createdAt: Stamp,
  updatedAt: Stamp,
}));

const BuiltInIds = new Set(BuiltInTimetables.map((timetable) => timetable.id));

/** Whether a timetable is one that comes with the app. */
export function isBuiltInTimetable(id: string): boolean {
  return BuiltInIds.has(id);
}
`);
writeFileSync(output, out.join('\n'), 'utf8');
console.log(
  `${ordered.length} timetables, ${flights.length} flights: ${path.relative(root, output)}`,
);
