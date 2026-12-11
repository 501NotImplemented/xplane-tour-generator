// Builds the world's well-known sights the generator scores routes by
// (data/areas/README.md, "Sights"): every Wikidata item of the classes in
// packages/core/src/sights/sights.constants.ts (SightClasses) with
// coordinates and at least MinSitelinks Wikipedia articles.
//
//   node scripts/build-sights.mjs
//
// Asks the Wikidata Query Service one class at a time, with a pause between
// queries, and writes data/areas/sights.json.gz:
// { builtOn, minSitelinks, classes, sights: [[id, longitude, latitude, sitelinks, class]] }
// with the id as a number (Q151510 → 151510) and the class as its index in
// `classes`. An item of two classes keeps the first in SightClasses' order.
// Wikidata is CC0.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const output = path.join(root, 'data', 'areas', 'sights.json.gz');
const Sparql = 'https://query.wikidata.org/sparql';
const UserAgent = 'XTourGenerator/0.1 (X-Plane tour planner; build script)';
const MinSitelinks = 10;
const PauseMs = 2000;
const Attempts = 3;
const Decimals = 4;

// The classes, in order, read from the constants so the two never differ.
const constants = readFileSync(
  path.join(root, 'packages', 'core', 'src', 'sights', 'sights.constants.ts'),
  'utf8',
);
const block = constants.slice(constants.indexOf('export const SightClasses'));
const classes = [...block.slice(0, block.indexOf('};')).matchAll(/^\s+(Q\d+):/gm)].map(
  (match) => match[1],
);
if (classes.length === 0) throw new Error('No SightClasses found');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function ask(id) {
  const query =
    `SELECT ?item ?coord ?links WHERE { ?item wdt:P31 wd:${id} ; ` +
    `wikibase:sitelinks ?links ; wdt:P625 ?coord . FILTER(?links >= ${MinSitelinks}) }`;
  for (let attempt = 1; ; attempt += 1) {
    const response = await fetch(`${Sparql}?${new URLSearchParams({ query })}`, {
      headers: { 'User-Agent': UserAgent, Accept: 'application/sparql-results+json' },
    });
    if (response.ok) return (await response.json()).results.bindings;
    if (attempt >= Attempts) throw new Error(`${id}: HTTP ${response.status}`);
    await sleep(PauseMs * attempt * 2);
  }
}

const Point = /^Point\((-?[\d.]+) (-?[\d.]+)\)$/;
const seen = new Set();
const sights = [];
for (const [index, id] of classes.entries()) {
  const rows = await ask(id);
  let kept = 0;
  for (const row of rows) {
    const item = Number(row.item.value.replace('http://www.wikidata.org/entity/Q', ''));
    const point = Point.exec(row.coord.value);
    if (!Number.isInteger(item) || point === null || seen.has(item)) continue;
    const longitude = Number(point[1]);
    const latitude = Number(point[2]);
    if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) continue;
    seen.add(item);
    sights.push([
      item,
      Number(longitude.toFixed(Decimals)),
      Number(latitude.toFixed(Decimals)),
      Number(row.links.value),
      index,
    ]);
    kept += 1;
  }
  console.log(`${id}: ${kept}`);
  await sleep(PauseMs);
}

mkdirSync(path.dirname(output), { recursive: true });
const builtOn = new Date().toISOString().slice(0, 10);
writeFileSync(
  output,
  gzipSync(JSON.stringify({ builtOn, minSitelinks: MinSitelinks, classes, sights })),
);
console.log(`${sights.length} sights → ${path.relative(root, output)}`);
