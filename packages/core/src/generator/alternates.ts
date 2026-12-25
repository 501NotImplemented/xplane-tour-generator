/**
 * Alternate aerodromes (plan, section 4, "Alternate aerodromes per leg"):
 * the airports nearest to a destination within the diversion radius, closest
 * first, with distance and true and magnetic bearing from the destination.
 * Never the destination itself; the generator also leaves out the leg's
 * departure. The generator and the `get_alternates` tool share this, so an
 * alternate is chosen by one rule wherever it is asked for.
 */
import { greatCircleDistanceNm, initialCourseTrue } from '../geo/great-circle';
import { toMagnetic } from '../geo/magnetic';
import { fitsAircraft, isHub, usableRunwayMeters } from './airport-suitability';
import type { AircraftClass } from './generator.constants';
import type { Alternate, GeneratorAirport } from './generator-types';

/** Who may be an alternate at all (the same rules as for stops). */
export interface AlternateRules {
  readonly aircraft: AircraftClass;
  readonly avoidHubs: boolean;
  readonly allowClosed?: boolean;
  readonly allowMilitary?: boolean;
  /** ISO alpha-2; empty or absent: any country. */
  readonly countries?: readonly string[];
}

export function canBeAlternate(airport: GeneratorAirport, rules: AlternateRules): boolean {
  const countries = rules.countries;
  return (
    airport.notInXPlane !== true &&
    fitsAircraft(airport, rules.aircraft) &&
    (rules.allowClosed === true || !airport.closed) &&
    (rules.allowMilitary === true || !airport.military) &&
    !(rules.avoidHubs && isHub(airport)) &&
    (countries === undefined ||
      countries.length === 0 ||
      (airport.isoCountry !== null && countries.includes(airport.isoCountry)))
  );
}

/**
 * Every airport of `pool` within `radiusNm` of `destination`, closest first
 * (ties by ident). `variation` is the magnetic variation at the destination.
 */
export function alternatesNear(
  destination: GeneratorAirport,
  pool: readonly GeneratorAirport[],
  aircraft: AircraftClass,
  radiusNm: number,
  variation: number,
): Alternate[] {
  const list: Alternate[] = [];
  for (const airport of pool) {
    if (airport.ident === destination.ident) continue;
    const distanceNm = greatCircleDistanceNm(destination, airport);
    if (distanceNm > radiusNm) continue;
    const bearingTrue = initialCourseTrue(destination, airport);
    list.push({
      ident: airport.ident,
      name: airport.name,
      latitude: airport.latitude,
      longitude: airport.longitude,
      distanceNm,
      bearingTrue,
      bearingMagnetic: toMagnetic(bearingTrue, variation),
      longestRunwayMeters: usableRunwayMeters(airport, aircraft),
    });
  }
  return list.sort((a, b) => a.distanceNm - b.distanceNm || a.ident.localeCompare(b.ident));
}
