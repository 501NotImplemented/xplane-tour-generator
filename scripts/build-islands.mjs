// Builds the islands the badges know (plan, awards slice 3, part 3) from
// Natural Earth GeoJSON files downloaded by hand (data/areas/README.md):
//
//   node scripts/build-islands.mjs <ne_10m_land.geojson> <ne_10m_minor_islands.geojson>
//
// An island is one land polygon smaller than 25,000 km² (Cyprus, Jamaica,
// Hawaiʻi and the like are in; Sri Lanka, Ireland and the continents are
// out) with at least one of OurAirports' airports on it. Writes
// data/areas/islands.json.gz (shipped with the outlines): each island's area, bounding box and outer
// ring, simplified to about 100 m.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const output = path.join(root, 'data', 'areas');

const MaxAreaKm2 = 25_000;
const ToleranceDegrees = 0.001;
const Decimals = 3;
const EarthRadiusKm = 6371.0088;
const AirportTypes = new Set([
  'small_airport',
  'medium_airport',
  'large_airport',
  'seaplane_base',
  'heliport',
]);

const [landFile, minorFile] = process.argv.slice(2);
if (landFile === undefined || minorFile === undefined) {
  throw new Error('Usage: build-islands.mjs <ne_10m_land.geojson> <ne_10m_minor_islands.geojson>');
}

const round = (value) => Number(value.toFixed(Decimals));
const radians = (degrees) => (degrees * Math.PI) / 180;

/** The area of a ring of [lon, lat] on the sphere, km². */
function areaKm2(ring) {
  let sum = 0;
  for (let index = 0; index + 1 < ring.length; index += 1) {
    const [lon1, lat1] = ring[index];
    const [lon2, lat2] = ring[index + 1];
    sum += radians(lon2 - lon1) * (2 + Math.sin(radians(lat1)) + Math.sin(radians(lat2)));
  }
  return Math.abs((sum * EarthRadiusKm * EarthRadiusKm) / 2);
}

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

function inside(ring, longitude, latitude) {
  let result = false;
  for (let index = 0, previous = ring.length - 1; index < ring.length; previous = index++) {
    const [xi, yi] = ring[index];
    const [xj, yj] = ring[previous];
    if (
      yi > latitude !== yj > latitude &&
      longitude < ((xj - xi) * (latitude - yi)) / (yj - yi) + xi
    )
      result = !result;
  }
  return result;
}

/** Outer rings of every polygon of both files. */
function outerRings(file) {
  const geojson = JSON.parse(readFileSync(file, 'utf8'));
  return geojson.features.flatMap((feature) => {
    const geometry = feature.geometry;
    if (geometry === null) return [];
    const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
    return polygons.map((polygon) => polygon[0]);
  });
}

const candidates = [...outerRings(landFile), ...outerRings(minorFile)]
  .map((ring) => {
    const longitudes = ring.map(([longitude]) => longitude);
    const latitudes = ring.map(([, latitude]) => latitude);
    return {
      ring,
      areaKm2: areaKm2(ring),
      bbox: [
        Math.min(...longitudes),
        Math.min(...latitudes),
        Math.max(...longitudes),
        Math.max(...latitudes),
      ],
    };
  })
  .filter((island) => island.areaKm2 < MaxAreaKm2);

/** Splits one CSV line (OurAirports quotes text fields). */
function csvFields(line) {
  const fields = [];
  let field = '';
  let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    if (quoted) {
      if (char === '"' && line[index + 1] === '"') {
        field += '"';
        index += 1;
      } else if (char === '"') quoted = false;
      else field += char;
    } else if (char === '"') quoted = true;
    else if (char === ',') {
      fields.push(field);
      field = '';
    } else field += char;
  }
  fields.push(field);
  return fields;
}

const csv = gunzipSync(readFileSync(path.join(root, 'data', 'ourairports', 'airports.csv.gz')))
  .toString('utf8')
  .split('\n');
const header = csvFields(csv[0]);
const column = (name) => header.indexOf(name);
const [typeColumn, latitudeColumn, longitudeColumn] = [
  column('type'),
  column('latitude_deg'),
  column('longitude_deg'),
];
const airports = csv
  .slice(1)
  .filter((line) => line.trim() !== '')
  .map(csvFields)
  .filter((fields) => AirportTypes.has(fields[typeColumn]))
  .map((fields) => [Number(fields[longitudeColumn]), Number(fields[latitudeColumn])]);

const islands = candidates
  .filter(({ ring, bbox: [west, south, east, north] }) =>
    airports.some(
      ([longitude, latitude]) =>
        longitude >= west &&
        longitude <= east &&
        latitude >= south &&
        latitude <= north &&
        inside(ring, longitude, latitude),
    ),
  )
  .map(({ ring, areaKm2: area, bbox }) => ({
    areaKm2: Math.round(area),
    bbox: bbox.map(round),
    ring: simplify(ring).map(([longitude, latitude]) => [round(longitude), round(latitude)]),
  }));

mkdirSync(output, { recursive: true });
const body = gzipSync(JSON.stringify({ islands }));
writeFileSync(path.join(output, 'islands.json.gz'), body);
console.log(
  `${islands.length} islands of ${candidates.length} under ${MaxAreaKm2} km², ${body.length} bytes`,
);
