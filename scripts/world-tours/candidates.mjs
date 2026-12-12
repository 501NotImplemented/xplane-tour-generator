// Lists what a World VFR tour of a country can be built from: the airports
// X-Plane 12 has there that suit a light piston aircraft, and the well-known
// sights, from the working index of build-index.mjs.
//
//   node scripts/world-tours/candidates.mjs <work folder> <CC>[,<CC>...]
//        [--bbox w,s,e,n] [--airports 300] [--sights 150]
//
// A country with more airports than --airports is thinned on a grid, keeping
// the better field of each cell, so the list still covers all of it.
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const args = process.argv.slice(2);
const work = args[0];
const codes = (args[1] ?? '').toUpperCase().split(',').filter(Boolean);
const option = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i === -1 ? fallback : args[i + 1];
};
if (work === undefined || codes.length === 0) {
  console.error(
    'usage: candidates.mjs <work> <CC[,CC]> [--bbox w,s,e,n] [--airports N] [--sights N]',
  );
  process.exit(1);
}
const bbox = option('bbox', null)?.split(',').map(Number) ?? null;
const maxAirports = Number(option('airports', 300));
const maxSights = Number(option('sights', 150));
const inBox = (p) =>
  bbox === null || (p.lon >= bbox[0] && p.lat >= bbox[1] && p.lon <= bbox[2] && p.lat <= bbox[3]);

const airports = JSON.parse(await readFile(path.join(work, 'airports.json'), 'utf8'));
const sights = JSON.parse(await readFile(path.join(work, 'sights.json'), 'utf8'));

const suitable = airports.filter(
  (a) => codes.includes(a.cc) && inBox(a) && a.kind === 'land' && !a.closed && a.rwyM >= 500,
);
const score = (a) =>
  (a.type === 'small_airport'
    ? 3
    : a.type === 'medium_airport'
      ? 2
      : a.type === 'large_airport'
        ? 0
        : 1) *
    10000 +
  Math.min(a.rwyM, 2500) +
  (a.surface === 'paved' ? 500 : 0) +
  (/^[A-Z]{4}$/.test(a.id) ? 300 : 0);
let shown = suitable;
if (suitable.length > maxAirports) {
  let cell = 0.1;
  for (;;) {
    const best = new Map();
    for (const a of suitable) {
      const key = `${Math.floor(a.lat / cell)},${Math.floor(a.lon / cell)}`;
      const old = best.get(key);
      if (old === undefined || score(a) > score(old)) best.set(key, a);
    }
    shown = [...best.values()];
    if (shown.length <= maxAirports) break;
    cell *= 1.3;
  }
}
const all = airports.filter((a) => codes.includes(a.cc));
console.log(
  `# ${codes.join(',')}: ${all.length} airports in X-Plane, ${suitable.length} suitable ` +
    `(land, open, runway >= 500 m)${shown.length < suitable.length ? `, ${shown.length} shown (grid-thinned)` : ''}` +
    `; seaplane bases ${all.filter((a) => a.kind === 'sea').length}, heliports ${all.filter((a) => a.kind === 'heli').length}`,
);
console.log('# ident | name | lat,lon | runway m surface | type | scheduled');
for (const a of shown.sort((x, y) => y.lat - x.lat))
  console.log(
    `${a.id} | ${a.name} | ${a.lat.toFixed(4)},${a.lon.toFixed(4)} | ${a.rwyM} ${a.surface} | ${a.type ?? '-'}${a.scheduled ? ' | sched' : ''}`,
  );
const ClassName = {
  Q23413: 'castle',
  Q17715832: 'castle ruin',
  Q57821: 'fortress',
  Q16560: 'palace',
  Q109607: 'ruins',
  Q2977: 'cathedral',
  Q44613: 'monastery',
  Q160742: 'abbey',
  Q4989906: 'monument',
  Q12518: 'tower',
  Q39715: 'lighthouse',
  Q12280: 'bridge',
  Q12323: 'dam',
  Q134447: 'nuclear plant',
  Q23397: 'lake',
  Q131681: 'reservoir',
  Q34038: 'waterfall',
  Q8502: 'mountain',
  Q8072: 'volcano',
  Q23442: 'island',
  Q46169: 'national park',
};
for (const s of sights) s.class = ClassName[s.class] ?? s.class;
const near = sights
  .filter((s) => codes.includes(s.cc) && inBox(s) && s.en)
  .sort((x, y) => y.sitelinks - x.sitelinks)
  .slice(0, maxSights);
console.log(`\n# sights (Wikidata, most known first): ${near.length}`);
console.log('# Q-id | English | Ukrainian | lat,lon | class | sitelinks');
for (const s of near)
  console.log(
    `${s.q} | ${s.en} | ${s.uk ?? '-'} | ${s.lat.toFixed(4)},${s.lon.toFixed(4)} | ${s.class} | ${s.sitelinks}`,
  );
