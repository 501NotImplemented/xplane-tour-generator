/**
 * The coverage map (plan, section 22.1, item 3, slice 3): every airport
 * the pilot has departed from or landed at, every pair flown between, in
 * the flown colour, and the countries visited outlined.
 */
import type { PilotStatistics } from '@xtour/core';
import type { DrawnRoute } from './map/route-layers';

export function coverageRoute(
  statistics: Pick<PilotStatistics, 'places' | 'routes' | 'countries'>,
): DrawnRoute | undefined {
  if (statistics.places.length === 0) return undefined;
  return {
    key: 'coverage',
    airports: statistics.places.map((place) => ({ ...place, name: place.ident })),
    legs: [],
    segments: statistics.routes,
    doneSegments: statistics.routes,
    areas: statistics.countries.map((country) => country.code),
  };
}
