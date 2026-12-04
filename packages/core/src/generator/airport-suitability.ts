/**
 * Which airports an aircraft class can use, and which count as hubs.
 *
 * Hub rule (plan, section 5, rule 1): `large_airport`, or `medium_airport`
 * with scheduled service and a class C/D control zone. Until airspace data
 * arrives (Phase 7) the control zone cannot be checked, so a medium airport
 * with scheduled service counts as a hub; runway length alone never does.
 */
import { HubType, type AircraftClass } from './generator.constants';
import type { GeneratorAirport } from './generator-types';

const LandKind = 'land';

/** The longest runway this class can use: long enough and of a surface it takes. */
export function usableRunwayMeters(airport: GeneratorAirport, aircraft: AircraftClass): number {
  let longest = 0;
  for (const runway of airport.runways) {
    if (aircraft.surfaces.includes(runway.surface) && runway.lengthMeters > longest) {
      longest = runway.lengthMeters;
    }
  }
  return longest;
}

/** Land airports only in the MVP: water runways and helipads come with Phase 5 (section 8). */
export function fitsAircraft(airport: GeneratorAirport, aircraft: AircraftClass): boolean {
  return (
    airport.kind === LandKind && usableRunwayMeters(airport, aircraft) >= aircraft.minRunwayMeters
  );
}

export function isHub(airport: GeneratorAirport): boolean {
  return (
    airport.airportType === HubType.large ||
    (airport.airportType === HubType.medium && airport.scheduledService)
  );
}
