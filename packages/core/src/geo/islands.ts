/**
 * Islands and capitals for the badges (plan, awards slice 3, part 3). The
 * islands come from data/areas/islands.json.gz (scripts/build-islands.mjs);
 * the capitals from Wikidata (capitals.constants.ts).
 */
import { CapitalRadiusNm, Capitals } from './capitals.constants';
import { greatCircleDistanceNm } from './great-circle';

/** One island: a land polygon under 25,000 km² with an airport on it. */
export interface Island {
  readonly areaKm2: number;
  /** [west, south, east, north], degrees. */
  readonly bbox: readonly [number, number, number, number];
  /** The coast, [longitude, latitude] points. */
  readonly ring: readonly (readonly [number, number])[];
}

/** An airport this close to an island's coast is on it (runways built out to sea), degrees (~1.5 km). */
export const IslandCoastDegrees = 0.0135;
const DegreesPerHalfTurn = 180;

function inside(ring: Island['ring'], longitude: number, latitude: number): boolean {
  let result = false;
  for (let index = 0, previous = ring.length - 1; index < ring.length; previous = index++) {
    const here = ring[index];
    const before = ring[previous];
    if (here === undefined || before === undefined) continue;
    const [xi, yi] = here;
    const [xj, yj] = before;
    if (
      yi > latitude !== yj > latitude &&
      longitude < ((xj - xi) * (latitude - yi)) / (yj - yi) + xi
    )
      result = !result;
  }
  return result;
}

/** Distance from the point to the ring, degrees of latitude (longitude scaled). */
function distanceToRing(ring: Island['ring'], longitude: number, latitude: number): number {
  const scale = Math.cos((latitude * Math.PI) / DegreesPerHalfTurn);
  let nearest = Number.POSITIVE_INFINITY;
  for (let index = 0; index + 1 < ring.length; index += 1) {
    const from = ring[index];
    const to = ring[index + 1];
    if (from === undefined || to === undefined) continue;
    const ax = from[0] * scale;
    const ay = from[1];
    const dx = to[0] * scale - ax;
    const dy = to[1] - ay;
    const px = longitude * scale;
    const length = dx * dx + dy * dy;
    const along =
      length === 0 ? 0 : Math.min(1, Math.max(0, ((px - ax) * dx + (latitude - ay) * dy) / length));
    nearest = Math.min(nearest, Math.hypot(px - ax - along * dx, latitude - ay - along * dy));
  }
  return nearest;
}

/** The island at a position (its index in the list), or undefined. */
export function islandAt(
  islands: readonly Island[],
  latitude: number,
  longitude: number,
): number | undefined {
  const margin = IslandCoastDegrees;
  let coastal: number | undefined;
  for (const [index, island] of islands.entries()) {
    const [west, south, east, north] = island.bbox;
    if (
      longitude < west - margin ||
      longitude > east + margin ||
      latitude < south - margin ||
      latitude > north + margin
    )
      continue;
    if (inside(island.ring, longitude, latitude)) return index;
    if (coastal === undefined && distanceToRing(island.ring, longitude, latitude) <= margin)
      coastal = index;
  }
  return coastal;
}

/** The countries with a capital within 25 NM of the position. */
export function capitalCountriesNear(latitude: number, longitude: number): string[] {
  const countries = new Set<string>();
  for (const [country, , capitalLatitude, capitalLongitude] of Capitals) {
    if (
      greatCircleDistanceNm(
        { latitude, longitude },
        { latitude: capitalLatitude, longitude: capitalLongitude },
      ) <= CapitalRadiusNm
    )
      countries.add(country);
  }
  return [...countries];
}
