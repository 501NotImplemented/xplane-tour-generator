/**
 * Ferry flight routing (plan, section 3.8 and Phase 9, slice 2; decided
 * 2026-12-07): the legs from a departure to a destination that each fit the
 * aircraft's fuel with the reserve on top, with the fewest stops first and
 * then the shortest distance. Stops prefer paved runways at controlled
 * airports or airports of entry, and every stop is "fuel not verified":
 * the data has no fuel availability. Each leg gets alternates within the
 * reserve's reach, and the legs are split into days by flying hours.
 *
 * Still air and cruise speed and fuel flow from takeoff to landing: the
 * briefing says so. Fuel is in the profile's unit.
 */
import { airportsInXPlane } from '../generator/folder-scenery';
import { greatCircleDistanceNm } from '../geo/great-circle';
import { magneticVariation } from '../geo/magnetic';
import {
  checkCustomsLeg,
  CustomsStatus,
  isAirportOfEntry,
  ShippedCustoms,
  type CustomsData,
} from '../customs/customs';
import { alternatesNear, canBeAlternate } from '../generator/alternates';
import { usableRunwayMeters } from '../generator/airport-suitability';
import { HubType, RunwaySurfaces, type AircraftClass } from '../generator/generator.constants';
import type { Alternate, GeneratorAirport } from '../generator/generator-types';
import type { AircraftPerformance } from '../aircraft/aircraft-performance';
import { missingPerformance, type RequiredPerformance } from '../aircraft/aircraft-performance';
import { FeetPerMeter } from '../units.constants';

const MinutesPerHour = 60;
const Percent = 100;

/** The reserve and crew-day defaults (decided 2026-12-07), changeable per plan. */
export const FerryDefaults = {
  reserveMinutes: 45,
  reservePercent: 10,
  /** Flying hours a day before an overnight stop. */
  crewDayHours: 8,
  alternatesPerLeg: 3,
} as const;

export const FerryLimit = {
  maxReserveMinutes: 240,
  maxReservePercent: 50,
  minCrewDayHours: 1,
  maxCrewDayHours: 16,
  /** Legs at most: a longer ferry is a typo in the aircraft data. */
  maxLegs: 40,
  /** A stop's detour: the way through it at most this times the direct distance. */
  maxDetour: 1.6,
  /** Alternates further than this from the destination are not listed. */
  maxAlternateNm: 150,
} as const;

/** Why a stop is made; several at once. */
export const StopPurpose = {
  fuel: 'fuel',
  customs: 'customs',
  overnight: 'overnight',
} as const;
export type StopPurpose = (typeof StopPurpose)[keyof typeof StopPurpose];

/** How well an airport suits a fuel stop, from what the data knows. */
export const StopClass = {
  /** Paved runway and a large or medium airport, or an airport of entry. */
  preferred: 'preferred',
  /** Any airport the aircraft fits: fuel is even less likely. */
  other: 'other',
} as const;
export type StopClass = (typeof StopClass)[keyof typeof StopClass];

export interface FerryOptions {
  readonly reserveMinutes?: number;
  readonly reservePercent?: number;
  readonly crewDayHours?: number;
  /** When the ferry starts: magnetic variation and Schengen rules. */
  readonly at?: Date;
  readonly customs?: CustomsData;
}

export interface FerryLeg {
  readonly from: string;
  readonly to: string;
  readonly distanceNm: number;
  /** Still air at cruise speed. */
  readonly hours: number;
  /** 1-based flying day. */
  readonly day: number;
  readonly tripFuel: number;
  /** Final reserve plus the contingency share of the trip fuel. */
  readonly reserveFuel: number;
  /** Taxi plus trip plus reserve: what the tanks must hold at the start. */
  readonly requiredFuel: number;
  /** Fuel left on landing with full tanks. */
  readonly landingFuel: number;
  readonly alternates: readonly Alternate[];
  readonly customs: CustomsStatus;
}

export interface FerryStop {
  readonly ident: string;
  readonly name: string;
  readonly latitude: number;
  readonly longitude: number;
  readonly isoCountry: string | null;
  readonly stopClass: StopClass;
  readonly purposes: readonly StopPurpose[];
  /** Always false: no source says which airports sell fuel. */
  readonly fuelVerified: false;
}

export const FerryWarning = {
  /** A leg has no alternate within the reserve's reach. */
  noAlternate: 'no-alternate',
  /** A stop is not of the preferred class. */
  otherStop: 'other-stop',
  /** A border leg starts or ends at an airport that is not an airport of entry. */
  customsMissing: 'customs-missing',
  /** A border leg's country has no airport-of-entry list. */
  customsNotCovered: 'customs-not-covered',
} as const;
export type FerryWarning = (typeof FerryWarning)[keyof typeof FerryWarning];

export interface FerryPlan {
  readonly legs: readonly FerryLeg[];
  /** The airports between departure and destination, in order. */
  readonly stops: readonly FerryStop[];
  readonly distanceNm: number;
  /** The great-circle distance without stops. */
  readonly directNm: number;
  readonly hours: number;
  readonly days: number;
  /** The longest leg the fuel allows, still air. */
  readonly rangeNm: number;
  readonly reserveMinutes: number;
  readonly reservePercent: number;
  readonly crewDayHours: number;
  /** Taxi fuel used; 0 when the profile does not give it. */
  readonly taxiFuel: number;
  /** The shortest runway used: the profile's minimum or the class's. */
  readonly runwayMeters: number;
  readonly warnings: readonly { readonly code: FerryWarning; readonly ident: string }[];
}

export class FerryError extends Error {
  constructor(
    readonly reason: 'missing-performance' | 'no-range' | 'no-route' | 'unusable-airport',
    message: string,
    readonly missing: readonly RequiredPerformance[] = [],
  ) {
    super(message);
  }
}

interface Fuel {
  readonly usable: number;
  readonly taxi: number;
  readonly speedKts: number;
  readonly flowPerHour: number;
}

/**
 * The longest still-air leg: taxi, trip, the trip's contingency share and
 * the final reserve fit in the usable fuel.
 */
export function ferryRangeNm(fuel: Fuel, reserveMinutes: number, reservePercent: number): number {
  const hours =
    ((fuel.usable - fuel.taxi) / fuel.flowPerHour - reserveMinutes / MinutesPerHour) /
    (1 + reservePercent / Percent);
  return Math.max(0, hours * fuel.speedKts);
}

/** The runway this profile needs: its own minimum or the class's, the longer. */
function minRunwayMeters(performance: AircraftPerformance, aircraft: AircraftClass): number {
  const own = performance.minRunwayFeet === null ? 0 : performance.minRunwayFeet / FeetPerMeter;
  return Math.max(aircraft.minRunwayMeters, own);
}

export function stopClassOf(
  airport: GeneratorAirport,
  aircraft: AircraftClass,
  customs: CustomsData,
): StopClass {
  const paved = airport.runways.some(
    (runway) =>
      (RunwaySurfaces.paved as readonly string[]).includes(runway.surface) &&
      aircraft.surfaces.includes(runway.surface),
  );
  const controlled =
    airport.airportType === HubType.large || airport.airportType === HubType.medium;
  return paved && (controlled || isAirportOfEntry(airport.ident, customs))
    ? StopClass.preferred
    : StopClass.other;
}

interface Reached {
  readonly airport: GeneratorAirport;
  readonly distanceNm: number;
  readonly previous: Reached | undefined;
}

/**
 * The fewest legs, then the shortest way, through `stops`. Every leg is at
 * most `rangeNm`. A prefix of a fewest-legs route is itself a fewest-legs
 * route, so breadth-first layers with the shortest distance per airport
 * give the answer.
 */
function shortestFewestLegs(
  departure: GeneratorAirport,
  destination: GeneratorAirport,
  stops: readonly GeneratorAirport[],
  rangeNm: number,
): GeneratorAirport[] | undefined {
  const directNm = greatCircleDistanceNm(departure, destination);
  const toDestination = new Map<string, number>();
  const candidates = stops.filter((airport) => {
    if (airport.ident === departure.ident || airport.ident === destination.ident) return false;
    const rest = greatCircleDistanceNm(airport, destination);
    toDestination.set(airport.ident, rest);
    return greatCircleDistanceNm(departure, airport) + rest <= directNm * FerryLimit.maxDetour;
  });
  const seen = new Set<string>([departure.ident]);
  let layer: Reached[] = [{ airport: departure, distanceNm: 0, previous: undefined }];
  for (let legs = 1; legs <= FerryLimit.maxLegs && layer.length > 0; legs += 1) {
    // The destination, if this layer reaches it.
    let best: Reached | undefined;
    for (const reached of layer) {
      const last = greatCircleDistanceNm(reached.airport, destination);
      if (last > rangeNm) continue;
      const total = reached.distanceNm + last;
      if (best === undefined || total < best.distanceNm) {
        best = { airport: destination, distanceNm: total, previous: reached };
      }
    }
    if (best !== undefined) {
      const route: GeneratorAirport[] = [];
      for (let at: Reached | undefined = best; at !== undefined; at = at.previous) {
        route.unshift(at.airport);
      }
      return route;
    }
    const next = new Map<string, Reached>();
    for (const reached of layer) {
      for (const airport of candidates) {
        if (seen.has(airport.ident)) continue;
        const legNm = greatCircleDistanceNm(reached.airport, airport);
        if (legNm > rangeNm) continue;
        const distanceNm = reached.distanceNm + legNm;
        const known = next.get(airport.ident);
        if (known === undefined || distanceNm < known.distanceNm) {
          next.set(airport.ident, { airport, distanceNm, previous: reached });
        }
      }
    }
    for (const ident of next.keys()) seen.add(ident);
    layer = [...next.values()];
  }
  return undefined;
}

/**
 * The ferry plan from `departure` to `destination` through airports of
 * `pool`, or a FerryError saying why there is none.
 */
export function planFerry(
  departure: GeneratorAirport,
  destination: GeneratorAirport,
  pool: readonly GeneratorAirport[],
  performance: AircraftPerformance,
  aircraft: AircraftClass,
  options: FerryOptions = {},
): FerryPlan {
  const missing = missingPerformance(performance);
  if (missing.length > 0) {
    throw new FerryError(
      'missing-performance',
      `The profile does not give ${missing.join(', ')}.`,
      missing,
    );
  }
  const fuel: Fuel = {
    usable: performance.usableFuel ?? 0,
    taxi: performance.taxiFuel ?? 0,
    speedKts: performance.cruise.speedKts ?? 0,
    flowPerHour: performance.cruise.fuelFlowPerHour ?? 0,
  };
  const reserveMinutes = options.reserveMinutes ?? FerryDefaults.reserveMinutes;
  const reservePercent = options.reservePercent ?? FerryDefaults.reservePercent;
  const crewDayHours = options.crewDayHours ?? FerryDefaults.crewDayHours;
  const at = options.at ?? new Date();
  const customs = options.customs ?? ShippedCustoms;
  const rangeNm = ferryRangeNm(fuel, reserveMinutes, reservePercent);
  if (rangeNm <= 0) {
    throw new FerryError('no-range', 'The fuel does not cover the reserve: no leg is possible.');
  }

  const runwayMeters = minRunwayMeters(performance, aircraft);
  const fits = (airport: GeneratorAirport): boolean =>
    usableRunwayMeters(airport, aircraft) >= runwayMeters;
  for (const end of [departure, destination]) {
    if (!fits(end)) {
      throw new FerryError(
        'unusable-airport',
        `${end.ident} has no runway this aircraft can use (${Math.round(runwayMeters)} m).`,
      );
    }
  }
  const usable = airportsInXPlane(pool).filter(
    (airport) => fits(airport) && !airport.closed && !airport.military,
  );
  const preferred = usable.filter(
    (airport) => stopClassOf(airport, aircraft, customs) === StopClass.preferred,
  );
  const route =
    shortestFewestLegs(departure, destination, preferred, rangeNm) ??
    shortestFewestLegs(departure, destination, usable, rangeNm);
  if (route === undefined) {
    throw new FerryError(
      'no-route',
      `No way from ${departure.ident} to ${destination.ident} with legs of at most ${Math.round(rangeNm)} NM.`,
    );
  }

  const alternatePool = usable.filter((airport) =>
    canBeAlternate(airport, { aircraft, avoidHubs: false }),
  );
  const alternateNm = Math.min(
    FerryLimit.maxAlternateNm,
    (reserveMinutes / MinutesPerHour) * fuel.speedKts,
  );
  const warnings: { code: FerryWarning; ident: string }[] = [];
  const legs: FerryLeg[] = [];
  const overnights = new Set<string>();
  let day = 1;
  let dayHours = 0;
  for (let index = 0; index < route.length - 1; index += 1) {
    const from = route[index] as GeneratorAirport;
    const to = route[index + 1] as GeneratorAirport;
    const distanceNm = greatCircleDistanceNm(from, to);
    const hours = distanceNm / fuel.speedKts;
    if (dayHours > 0 && dayHours + hours > crewDayHours) {
      day += 1;
      dayHours = 0;
      overnights.add(from.ident);
    }
    dayHours += hours;
    const tripFuel = hours * fuel.flowPerHour;
    const reserveFuel =
      (reserveMinutes / MinutesPerHour) * fuel.flowPerHour + (tripFuel * reservePercent) / Percent;
    const alternates = alternatesNear(
      to,
      alternatePool.filter((airport) => airport.ident !== from.ident),
      aircraft,
      alternateNm,
      magneticVariation(to, at),
    ).slice(0, FerryDefaults.alternatesPerLeg);
    if (alternates.length === 0) warnings.push({ code: FerryWarning.noAlternate, ident: to.ident });
    const check = checkCustomsLeg(from, to, at, customs);
    for (const ident of check.missing) warnings.push({ code: FerryWarning.customsMissing, ident });
    for (const country of check.notCovered) {
      warnings.push({ code: FerryWarning.customsNotCovered, ident: country });
    }
    legs.push({
      from: from.ident,
      to: to.ident,
      distanceNm,
      hours,
      day,
      tripFuel,
      reserveFuel,
      requiredFuel: fuel.taxi + tripFuel + reserveFuel,
      landingFuel: fuel.usable - fuel.taxi - tripFuel,
      alternates,
      customs: check.status,
    });
  }

  const stops: FerryStop[] = route.slice(1, -1).map((airport, index) => {
    const stopClass = stopClassOf(airport, aircraft, customs);
    if (stopClass === StopClass.other) {
      warnings.push({ code: FerryWarning.otherStop, ident: airport.ident });
    }
    const purposes: StopPurpose[] = [StopPurpose.fuel];
    const arriving = legs[index];
    if (arriving !== undefined && arriving.customs !== CustomsStatus.none) {
      purposes.push(StopPurpose.customs);
    }
    if (overnights.has(airport.ident)) purposes.push(StopPurpose.overnight);
    return {
      ident: airport.ident,
      name: airport.name,
      latitude: airport.latitude,
      longitude: airport.longitude,
      isoCountry: airport.isoCountry,
      stopClass,
      purposes,
      fuelVerified: false,
    };
  });

  const seen = new Set<string>();
  const unique = warnings.filter((warning) => {
    const key = `${warning.code}:${warning.ident}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  return {
    legs,
    stops,
    distanceNm: legs.reduce((sum, leg) => sum + leg.distanceNm, 0),
    directNm: greatCircleDistanceNm(departure, destination),
    hours: legs.reduce((sum, leg) => sum + leg.hours, 0),
    days: day,
    rangeNm,
    reserveMinutes,
    reservePercent,
    crewDayHours,
    taxiFuel: fuel.taxi,
    runwayMeters,
    // Each warning once.
    warnings: unique,
  };
}
