/**
 * Which airports an aircraft class can use, and which count as hubs.
 *
 * Hub rule (plan, section 5, rule 1): `large_airport`, or `medium_airport`
 * with scheduled service and a class C/D control zone. Until airspace data
 * arrives (Phase 7) the control zone cannot be checked, so a medium airport
 * with scheduled service counts as a hub; runway length alone never does.
 */
import { HubType, RunwayKindName, runwayKindsOf, type AircraftClass } from './generator.constants';
import type { GeneratorAirport } from './generator-types';

/**
 * The longest runway this class can use: of a kind it lands on (a seaplane
 * on water, a helicopter on a helipad or a runway) and a surface it takes.
 */
export function usableRunwayMeters(airport: GeneratorAirport, aircraft: AircraftClass): number {
  const kinds = runwayKindsOf(aircraft);
  let longest = 0;
  for (const runway of airport.runways) {
    const kind = runway.kind ?? RunwayKindName.land;
    if (
      kinds.includes(kind) &&
      aircraft.surfaces.includes(runway.surface) &&
      runway.lengthMeters > longest
    ) {
      longest = runway.lengthMeters;
    }
  }
  return longest;
}

/** The class has a runway there long enough (Phase 5: water runways and helipads too). */
export function fitsAircraft(airport: GeneratorAirport, aircraft: AircraftClass): boolean {
  return usableRunwayMeters(airport, aircraft) >= aircraft.minRunwayMeters;
}

export function isHub(airport: GeneratorAirport): boolean {
  return (
    airport.airportType === HubType.large ||
    (airport.airportType === HubType.medium && airport.scheduledService)
  );
}
