// Checks World VFR tour files (data/world-tours/*.json) against the working
// index of build-index.mjs: the airports X-Plane 12 has, the leg lengths, the
// sights on the way and the texts in both languages.
//
//   node scripts/world-tours/validate.mjs <work folder> [file.json ...]
//
// With no files, checks every tour in data/world-tours. Prints one line per
// error (ERR) and warning (WARN) and a summary line per tour; exits 1 on an error.
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

const [work, ...given] = process.argv.slice(2);
if (work === undefined) {
  console.error('usage: validate.mjs <work folder> [file.json ...]');
  process.exit(1);
}
const root = path.resolve(import.meta.dirname, '..', '..');
const folder = path.join(root, 'data', 'world-tours');
const files =
  given.length > 0
    ? given
    : (await readdir(folder)).filter((f) => f.endsWith('.json')).map((f) => path.join(folder, f));

const airports = new Map(
  JSON.parse(await readFile(path.join(work, 'airports.json'), 'utf8')).map((a) => [a.id, a]),
);
const sights = new Map(
  JSON.parse(await readFile(path.join(work, 'sights.json'), 'utf8')).map((s) => [s.q, s]),
);

const Rules = {
  languages: ['en', 'uk'],
  excludedCountries: ['RU', 'BY'],
  minLegs: 5,
  maxLegs: 60,
  // Shortest runway at a stop, m, by class: a STOL aircraft lands on short
  // strips, a helicopter on pads.
  minRunwayM: { helicopter: 0, stol: 150, 'light-piston': 500, turboprop: 500 },
  // Leg lengths along the points on the way, NM, by the tour's aircraft class:
  // outside min-max a warning, outside hardMin-hardMax an error. A helicopter
  // hops between pads under 30 NM; a turboprop flies legs up to 200 NM.
  legNm: {
    helicopter: { min: 5, max: 80, hardMin: 2, hardMax: 100 },
    stol: { min: 15, max: 130, hardMin: 8, hardMax: 180 },
    'light-piston': { min: 30, max: 130, hardMin: 12, hardMax: 180 },
    turboprop: { min: 30, max: 200, hardMin: 12, hardMax: 250 },
  },
  /** Island hops: sea legs longer than any class's land legs. */
  oceanicLegNm: { max: 250, hardMax: 1300 },
  detour: { warn: 1.4, max: 1.7 },
  viaPerLeg: { min: 1, max: 60 }, // the app's TourLimit.maxWaypoints
  sightMatchKm: 3,
  poiRadiusNm: 1.5,
  maxNameLength: 100,
  maxDescriptionLength: 4000,
  maxBookletLength: 20000,
};

const toRad = Math.PI / 180;
const nm = (a, b) => {
  const dLa = (b.lat - a.lat) * toRad;
  const dLo = (b.lon - a.lon) * toRad;
  const h =
    Math.sin(dLa / 2) ** 2 +
    Math.cos(a.lat * toRad) * Math.cos(b.lat * toRad) * Math.sin(dLo / 2) ** 2;
  return (6371 / 1.852) * 2 * Math.asin(Math.sqrt(h));
};

let failed = false;
for (const file of files) {
  const errors = [];
  const warnings = [];
  const err = (m) => errors.push(m);
  const warn = (m) => warnings.push(m);
  let tour;
  try {
    tour = JSON.parse(await readFile(file, 'utf8'));
  } catch (error) {
    console.log(`ERR ${path.basename(file)}: not JSON (${error.message})`);
    failed = true;
    continue;
  }
  const base = path.basename(file, '.json');
  if (tour.id !== base) err(`id "${tour.id}" is not the file name "${base}"`);
  if (!/^world-vfr-[a-z0-9-]+$/.test(tour.id ?? '')) err('id must be world-vfr-<code or name>');
  if (!Array.isArray(tour.countries) || tour.countries.length === 0) err('countries missing');
  for (const cc of tour.countries ?? []) {
    if (!/^[A-Z]{2}$/.test(cc)) err(`country "${cc}" is not ISO alpha-2`);
    if (Rules.excludedCountries.includes(cc)) err(`country ${cc} is excluded`);
  }
  const oceanic = tour.oceanic === true;
  const classes = Object.keys(Rules.legNm);
  if (!classes.includes(tour.aircraftClass))
    err(`aircraftClass ${tour.aircraftClass} (${classes.join(', ')})`);
  const helicopter = tour.aircraftClass === 'helicopter';
  const minRunwayM = Rules.minRunwayM[tour.aircraftClass] ?? 500;
  for (const lang of Rules.languages) {
    const title = tour.title?.[lang];
    if (!title) err(`title.${lang} missing`);
    else if (title.length > Rules.maxNameLength)
      err(`title.${lang} longer than ${Rules.maxNameLength}`);
    const summary = tour.summary?.[lang];
    if (!summary) err(`summary.${lang} missing`);
    else if (summary.length > Rules.maxDescriptionLength) err(`summary.${lang} too long`);
    const story = tour.story?.[lang];
    if (!story) err(`story.${lang} missing`);
    else if (story.length > Rules.maxBookletLength) err(`story.${lang} too long`);
    else if (story.split(/\s+/).length < 120)
      warn(`story.${lang} short (${story.split(/\s+/).length} words)`);
  }
  const legs = Array.isArray(tour.legs) ? tour.legs : [];
  if (legs.length < Rules.minLegs || legs.length > Rules.maxLegs)
    err(`${legs.length} legs (allowed ${Rules.minLegs}-${Rules.maxLegs})`);
  let total = 0;
  const visits = new Map();
  const homeCountries = new Set();
  legs.forEach((leg, i) => {
    const tag = `leg ${i + 1} ${leg.from}-${leg.to}`;
    if (i > 0 && legs[i - 1].to !== leg.from) err(`${tag}: does not start where leg ${i} ends`);
    if (leg.from === leg.to) err(`${tag}: same airport at both ends`);
    const ends = [leg.from, leg.to].map((id) => {
      const a = airports.get(id);
      if (a === undefined) {
        err(`${tag}: ${id} is not in X-Plane 12's apt.dat`);
        return undefined;
      }
      if (a.closed) err(`${tag}: ${id} is closed`);
      if (a.kind === 'heli') {
        if (!helicopter) err(`${tag}: ${id} is a heliport (aircraftClass helicopter only)`);
      } else if (a.kind === 'sea') warn(`${tag}: ${id} is a seaplane base`);
      else if (a.rwyM < minRunwayM) err(`${tag}: ${id} runway ${a.rwyM} m < ${minRunwayM} m`);
      if (Rules.excludedCountries.includes(a.cc)) err(`${tag}: ${id} is in excluded ${a.cc}`);
      if (a.cc) homeCountries.add(a.cc);
      return a;
    });
    for (const id of [leg.from, leg.to]) visits.set(id, (visits.get(id) ?? 0) + 1);
    const via = Array.isArray(leg.via) ? leg.via : [];
    if (via.length < Rules.viaPerLeg.min || via.length > Rules.viaPerLeg.max)
      err(
        `${tag}: ${via.length} points on the way (allowed ${Rules.viaPerLeg.min}-${Rules.viaPerLeg.max})`,
      );
    const points = [];
    for (const point of via) {
      if (point.airport !== undefined) {
        const a = airports.get(point.airport);
        if (a === undefined) err(`${tag}: via airport ${point.airport} not in apt.dat`);
        else {
          if (!['touch-and-go', 'low-pass'].includes(point.action))
            err(`${tag}: via airport ${point.airport} needs action touch-and-go or low-pass`);
          if (
            point.action === 'touch-and-go' &&
            (a.closed || (helicopter ? a.kind === 'sea' : a.kind !== 'land' || a.rwyM < minRunwayM))
          )
            err(`${tag}: touch-and-go at ${point.airport} not possible`);
          points.push(a);
        }
        continue;
      }
      if (!point.name || typeof point.lat !== 'number' || typeof point.lon !== 'number') {
        err(`${tag}: point on the way needs name, lat, lon`);
        continue;
      }
      if (!point.name.en || !point.name.uk) err(`${tag}: point name needs en and uk`);
      if (point.q !== undefined) {
        const sight = sights.get(point.q);
        if (sight === undefined) warn(`${tag}: ${point.q} is not among the shipped sights`);
        else if (nm(point, sight) * 1.852 > Rules.sightMatchKm)
          err(
            `${tag}: ${point.q} is ${(nm(point, sight) * 1.852).toFixed(1)} km from the given position`,
          );
      }
      points.push(point);
    }
    if (ends[0] && ends[1]) {
      const path = [ends[0], ...points, ends[1]];
      let length = 0;
      for (let k = 1; k < path.length; k++) length += nm(path[k - 1], path[k]);
      const direct = nm(ends[0], ends[1]);
      total += length;
      const byClass = Rules.legNm[tour.aircraftClass] ?? Rules.legNm['light-piston'];
      const r = oceanic ? { ...byClass, ...Rules.oceanicLegNm } : byClass;
      if (length < r.hardMin || length > r.hardMax) err(`${tag}: ${length.toFixed(0)} NM`);
      else if (length < r.min || length > r.max) warn(`${tag}: ${length.toFixed(0)} NM`);
      if (direct > 5) {
        const ratio = length / direct;
        if (ratio > Rules.detour.max) err(`${tag}: detour x${ratio.toFixed(2)}`);
        else if (ratio > Rules.detour.warn) warn(`${tag}: detour x${ratio.toFixed(2)}`);
      }
    }
    for (const lang of Rules.languages) {
      const text = leg.briefing?.[lang];
      if (!text) err(`${tag}: briefing.${lang} missing`);
      else if (text.length > Rules.maxBookletLength) err(`${tag}: briefing.${lang} too long`);
      else if (text.split(/\s+/).length < 60) warn(`${tag}: briefing.${lang} short`);
    }
  });
  for (const [id, count] of visits) {
    const isLoopEnd = legs.length > 0 && id === legs[0].from && id === legs.at(-1).to;
    const expected = isLoopEnd
      ? 2
      : legs.length > 0 && (id === legs[0].from || id === legs.at(-1).to)
        ? 1
        : 2;
    if (count > expected) warn(`${id} visited more than once`);
  }
  for (const cc of homeCountries)
    if (!(tour.countries ?? []).includes(cc)) warn(`stops in ${cc}, not listed in countries`);
  for (const cc of tour.countries ?? [])
    if (!homeCountries.has(cc) && !(tour.coversWithoutStop ?? []).includes(cc))
      warn(`country ${cc} listed but no stop there (list it in coversWithoutStop if overflown)`);
  for (const e of errors) console.log(`ERR  ${tour.id}: ${e}`);
  for (const w of warnings) console.log(`WARN ${tour.id}: ${w}`);
  console.log(
    `${errors.length === 0 ? 'OK  ' : 'FAIL'} ${tour.id}: ${legs.length} legs, ${total.toFixed(0)} NM, ` +
      `${errors.length} errors, ${warnings.length} warnings`,
  );
  if (errors.length > 0) failed = true;
}
process.exit(failed ? 1 : 0);
