// Builds the country and region outlines the map draws for an area limit
// (plan, M2: "country or admin-1 region, Natural Earth boundaries") from
// Natural Earth GeoJSON files downloaded by hand (data/areas/README.md):
//
//   node scripts/build-areas.mjs <ne_50m_admin_0_countries.geojson> <ne_10m_admin_1_states_provinces.geojson>
//
// Writes data/areas/countries.json.gz and data/areas/regions.json.gz: an
// object from ISO code (FR, UA-46) to { name, polygons }, the coordinates of
// a GeoJSON MultiPolygon, simplified and rounded so the files stay small.
// The server sends one outline at a time.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const output = path.join(root, 'data', 'areas');

// About 1 km: the outline is seen at country and region zooms, not on final.
const ToleranceDegrees = 0.01;
const Decimals = 2;
const MinRingPoints = 4;

const [countriesFile, regionsFile] = process.argv.slice(2);
if (countriesFile === undefined || regionsFile === undefined) {
  throw new Error(
    'Usage: build-areas.mjs <admin_0_countries.geojson> <admin_1_states_provinces.geojson>',
  );
}

const round = (value) => Number(value.toFixed(Decimals));

/** Douglas-Peucker on one ring, its first and last point kept. */
function simplify(points) {
  if (points.length <= 2) return points;
  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;
  const stack = [[0, points.length - 1]];
  while (stack.length > 0) {
    const [first, last] = stack.pop();
    const [ax, ay] = points[first];
    const [bx, by] = points[last];
    const dx = bx - ax;
    const dy = by - ay;
    const length = Math.hypot(dx, dy);
    let farthest = -1;
    let distance = 0;
    for (let index = first + 1; index < last; index += 1) {
      const [px, py] = points[index];
      const away =
        length === 0
          ? Math.hypot(px - ax, py - ay)
          : Math.abs(dy * px - dx * py + bx * ay - by * ax) / length;
      if (away > distance) {
        distance = away;
        farthest = index;
      }
    }
    if (farthest !== -1 && distance > ToleranceDegrees) {
      keep[farthest] = 1;
      stack.push([first, farthest], [farthest, last]);
    }
  }
  return points.filter((_, index) => keep[index] === 1);
}

/** The polygons of a Polygon or MultiPolygon, each its outer ring then its holes. */
function rawPolygons(geometry) {
  return geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
}

const key = ([x, y]) => `${x},${y}`;

/**
 * Several neighbouring polygons as one area: Natural Earth's neighbours share
 * their border vertices, so an edge used by two of them (either way round) is
 * inside the area and is dropped; the edges left are chained into rings.
 */
function dissolve(rings) {
  const count = new Map();
  const edges = [];
  for (const ring of rings) {
    for (let index = 0; index + 1 < ring.length; index += 1) {
      const from = ring[index];
      const to = ring[index + 1];
      if (key(from) === key(to)) continue;
      const undirected = [key(from), key(to)].sort().join('|');
      count.set(undirected, (count.get(undirected) ?? 0) + 1);
      edges.push({ from, to, undirected });
    }
  }
  const outgoing = new Map();
  for (const edge of edges) {
    if (count.get(edge.undirected) !== 1) continue;
    const list = outgoing.get(key(edge.from)) ?? [];
    list.push(edge);
    outgoing.set(key(edge.from), list);
  }
  const result = [];
  for (const list of outgoing.values()) {
    for (const start of list) {
      if (start.used) continue;
      const ring = [start.from];
      let edge = start;
      while (edge !== undefined && !edge.used) {
        edge.used = true;
        ring.push(edge.to);
        edge = (outgoing.get(key(edge.to)) ?? []).find((next) => !next.used);
      }
      if (key(ring[0]) === key(ring.at(-1))) result.push(ring);
    }
  }
  return result;
}

function signedArea(ring) {
  let sum = 0;
  for (let index = 0; index + 1 < ring.length; index += 1) {
    sum += ring[index][0] * ring[index + 1][1] - ring[index + 1][0] * ring[index][1];
  }
  return sum / 2;
}

function inside([x, y], ring) {
  let within = false;
  for (
    let index = 0, previous = ring.length - 1;
    index < ring.length;
    previous = index, index += 1
  ) {
    const [xi, yi] = ring[index];
    const [xj, yj] = ring[previous];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) within = !within;
  }
  return within;
}

/**
 * Dissolved rings back into polygons: the edges keep their direction, so
 * outer rings turn the way the largest ring does and holes the other way;
 * each hole goes to the smallest outer ring around it.
 */
function polygonsOf(rings) {
  if (rings.length === 0) return [];
  const largest = rings.reduce((best, ring) =>
    Math.abs(signedArea(ring)) > Math.abs(signedArea(best)) ? ring : best,
  );
  const outerSign = Math.sign(signedArea(largest));
  const outers = rings
    .filter((ring) => Math.sign(signedArea(ring)) === outerSign)
    .map((ring) => ({ ring, area: Math.abs(signedArea(ring)), holes: [] }))
    .sort((one, other) => one.area - other.area);
  for (const hole of rings.filter((ring) => Math.sign(signedArea(ring)) !== outerSign)) {
    outers.find((outer) => inside(hole[0], outer.ring))?.holes.push(hole);
  }
  return outers.map((outer) => [outer.ring, ...outer.holes]);
}

function finishRing(ring) {
  const points = simplify(ring).map(([x, y]) => [round(x), round(y)]);
  const distinct = points.filter(
    (point, index) =>
      index === 0 || point[0] !== points[index - 1][0] || point[1] !== points[index - 1][1],
  );
  return distinct.length >= MinRingPoints ? distinct : undefined;
}

/** Simplified and rounded; a polygon whose outer ring vanishes goes, a vanished hole goes. */
function finish(polygons) {
  const out = [];
  for (const [outer, ...holes] of polygons) {
    const ring = finishRing(outer);
    if (ring === undefined) continue;
    out.push([ring, ...holes.map(finishRing).filter((hole) => hole !== undefined)]);
  }
  return out;
}

const AreaCode = /^[A-Z]{2}(-[A-Z0-9]{1,3})?$/;

/**
 * Areas by code from the features, each feature counted under every code
 * codesOf gives it; an area of several features is dissolved into one.
 */
function areas(file, codesOf, nameOf) {
  const collection = JSON.parse(readFileSync(file, 'utf8'));
  const byCode = new Map();
  for (const feature of collection.features) {
    for (const [code, name] of codesOf(feature.properties, nameOf(feature.properties))) {
      if (!AreaCode.test(code ?? '')) continue;
      const area = byCode.get(code) ?? { name, parts: [] };
      area.parts.push(rawPolygons(feature.geometry));
      byCode.set(code, area);
    }
  }
  const out = {};
  for (const [code, area] of byCode) {
    const polygons = finish(
      area.parts.length === 1 ? area.parts[0] : polygonsOf(dissolve(area.parts.flat(2))),
    );
    if (polygons.length > 0) out[code] = { name: area.name, polygons };
  }
  return out;
}

// OurAirports gives some countries' airports a larger region than Natural
// Earth's admin-1 level: France's, Italy's and Spain's regions, England and
// the other home nations. Those regions are made from their provinces too.
const HomeNation = {
  England: 'GB-ENG',
  Scotland: 'GB-SCT',
  Wales: 'GB-WLS',
  'Northern Ireland': 'GB-NIR',
};

function regionCodes(properties, name) {
  const codes = [[properties.iso_3166_2, name]];
  const group = (properties.region_cod ?? '').replace('.', '-');
  if (AreaCode.test(group) && group !== properties.iso_3166_2)
    codes.push([group, properties.region]);
  const nation = properties.iso_a2 === 'GB' ? HomeNation[properties.geonunit] : undefined;
  if (nation !== undefined) codes.push([nation, properties.geonunit]);
  return codes;
}

const countries = areas(
  countriesFile,
  (properties, name) => [[properties.ISO_A2_EH, name]],
  (properties) => properties.NAME,
);
const regions = areas(regionsFile, regionCodes, (properties) => properties.name);

mkdirSync(output, { recursive: true });
for (const [name, data] of [
  ['countries.json.gz', countries],
  ['regions.json.gz', regions],
]) {
  const bytes = gzipSync(JSON.stringify(data), { level: 9 });
  writeFileSync(path.join(output, name), bytes);
  console.log(
    `${name}: ${Object.keys(data).length} areas, ${(bytes.length / 1024).toFixed(0)} KiB`,
  );
}
