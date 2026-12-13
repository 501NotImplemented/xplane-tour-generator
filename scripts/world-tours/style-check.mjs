// Lists World VFR tours whose leg briefings do not yet use the factual
// headings ("**Leg N — …**" / "**Етап N — …**").
// Usage: node scripts/world-tours/style-check.mjs [files…]
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

const folder = path.join('data', 'world-tours');
const files =
  process.argv.length > 2
    ? process.argv.slice(2)
    : readdirSync(folder)
        .filter((name) => name.endsWith('.json'))
        .map((name) => path.join(folder, name));
let old = 0;
for (const file of files) {
  const tour = JSON.parse(readFileSync(file, 'utf8'));
  const bad = tour.legs.filter(
    (leg, index) =>
      !leg.briefing.en.startsWith(`**Leg ${index + 1} `) ||
      !leg.briefing.uk.startsWith(`**Етап ${index + 1} `),
  ).length;
  if (bad > 0) {
    old += 1;
    console.log(`${tour.id}: ${bad} of ${tour.legs.length} legs in the old style`);
  }
}
console.log(`${files.length - old} of ${files.length} tours in the factual style`);
