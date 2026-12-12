// Reports which countries the World VFR tours cover: every OurAirports
// country must be in plan.json (or listed there as excluded or not
// coverable), and every planned tour should have its file in data/world-tours.
//
//   node scripts/world-tours/coverage.mjs
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';

const root = path.resolve(import.meta.dirname, '..', '..');
const plan = JSON.parse(readFileSync(path.join(import.meta.dirname, 'plan.json'), 'utf8'));
const countries = gunzipSync(
  readFileSync(path.join(root, 'data', 'ourairports', 'countries.csv.gz')),
)
  .toString('utf8')
  .split('\n')
  .slice(1)
  .filter(Boolean)
  .map((line) => line.split(',')[1].replaceAll('"', ''));

const planned = new Map();
const built = new Map();
for (const tour of plan.tours) {
  const file = path.join(root, 'data', 'world-tours', `${tour.id}.json`);
  const done = existsSync(file);
  const real = done ? JSON.parse(readFileSync(file, 'utf8')) : tour;
  for (const code of [...(real.countries ?? []), ...(real.coversWithoutStop ?? [])]) {
    planned.set(code, [...(planned.get(code) ?? []), tour.id]);
    if (done) built.set(code, [...(built.get(code) ?? []), tour.id]);
  }
}
const skipped = new Set([...plan.excluded, ...Object.keys(plan.notCoverable)]);
const unplanned = countries.filter((code) => !skipped.has(code) && !planned.has(code));
const waiting = countries.filter((code) => !skipped.has(code) && !built.has(code));
const files = plan.tours.filter((tour) =>
  existsSync(path.join(root, 'data', 'world-tours', `${tour.id}.json`)),
).length;
console.log(`tours: ${files}/${plan.tours.length} files`);
console.log(
  `countries: ${countries.length - skipped.size} to cover, ${built.size} covered by a file`,
);
console.log(`not in the plan: ${unplanned.join(' ') || 'none'}`);
console.log(`no tour file yet: ${waiting.join(' ') || 'none'}`);
console.log(
  `not coverable: ${Object.entries(plan.notCoverable)
    .map(([c, why]) => `${c} (${why})`)
    .join(', ')}`,
);
