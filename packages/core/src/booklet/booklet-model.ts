/**
 * The calculated parts of the tour booklet (docs/features/tour-booklet.md,
 * "Booklet lite"): what makes a leg harder, a one-line advice from that,
 * which aircraft classes suit the tour, and the completion checklist.
 *
 * Everything here is worked out from the tour and the airport database;
 * nothing is generated text. Difficulty is 1 plus one point for each factor
 * found, at most 5, so the reader can see why a leg scores what it does.
 */
import type { AircraftClass } from '../generator/generator.constants';
import {
  AircraftClasses,
  RunwayKindName,
  RunwaySurfaces,
  runwayKindsOf,
} from '../generator/generator.constants';
import type { RouteLeg } from '../generator/generator-types';
import { legMinutes } from '../generator/schedule';
import type { Tour } from '../tour/tour-types';
import type { LegOutcome } from '../flight/flight.constants';

/** A runway as the booklet weighs it. */
export interface BookletRunway {
  readonly kind: string;
  readonly name: string;
  readonly lengthMeters: number;
  readonly surface: string;
}

/** An airport as the booklet weighs it: from the airport database. */
export interface BookletAirport {
  readonly ident: string;
  readonly elevationFeet: number | null;
  readonly runways: readonly BookletRunway[];
}

export const DifficultyFactor = {
  /** Most of the class's longest leg. */
  longLeg: 'longLeg',
  /** No runway at the destination the class can use. */
  noSuitableRunway: 'noSuitableRunway',
  /** The best usable runway has little margin over the class minimum. */
  shortRunway: 'shortRunway',
  /** The best usable runway is grass, gravel, dirt… */
  unpavedRunway: 'unpavedRunway',
  /** A high field: less engine power and lift, longer take-off and landing. */
  highField: 'highField',
  /** No alternate was found near the destination. */
  noAlternate: 'noAlternate',
} as const;
export type DifficultyFactor = (typeof DifficultyFactor)[keyof typeof DifficultyFactor];

export const BookletThresholds = {
  /** A leg longer than this share of the class's longest leg is long. */
  longLegShare: 0.8,
  /** A runway shorter than the class minimum times this is short. */
  shortRunwayMargin: 1.5,
  highFieldFeet: 3000,
  minDifficulty: 1,
  maxDifficulty: 5,
} as const;

const Paved: readonly string[] = RunwaySurfaces.paved;

/** The longest runway the class can use, or undefined. */
export function bestRunway(
  airport: BookletAirport,
  profile: AircraftClass,
): BookletRunway | undefined {
  const usable = airport.runways.filter(
    (runway) =>
      (runwayKindsOf(profile) as readonly string[]).includes(runway.kind) &&
      profile.surfaces.includes(runway.surface as never) &&
      runway.lengthMeters >= profile.minRunwayMeters,
  );
  return usable.reduce<BookletRunway | undefined>(
    (best, runway) =>
      best === undefined || runway.lengthMeters > best.lengthMeters ? runway : best,
    undefined,
  );
}

/** What makes a leg harder for the class, most telling first. */
export function legFactors(
  leg: RouteLeg,
  destination: BookletAirport | undefined,
  profile: AircraftClass,
): DifficultyFactor[] {
  const factors: DifficultyFactor[] = [];
  if (leg.distanceNm > profile.legNm.max * BookletThresholds.longLegShare)
    factors.push(DifficultyFactor.longLeg);
  if (destination !== undefined) {
    const runway = bestRunway(destination, profile);
    if (runway === undefined) factors.push(DifficultyFactor.noSuitableRunway);
    else {
      if (runway.lengthMeters < profile.minRunwayMeters * BookletThresholds.shortRunwayMargin)
        factors.push(DifficultyFactor.shortRunway);
      // Water and helipads are what a seaplane or a helicopter is made for.
      if (runway.kind === RunwayKindName.land && !Paved.includes(runway.surface))
        factors.push(DifficultyFactor.unpavedRunway);
    }
    if ((destination.elevationFeet ?? 0) >= BookletThresholds.highFieldFeet)
      factors.push(DifficultyFactor.highField);
  }
  if (leg.alternates.length === 0) factors.push(DifficultyFactor.noAlternate);
  return factors;
}

/** 1 (easy) to 5: one point per factor. */
export function legDifficulty(factors: readonly DifficultyFactor[]): number {
  return Math.min(
    BookletThresholds.maxDifficulty,
    BookletThresholds.minDifficulty + factors.length,
  );
}

export const ClassMisfit = {
  /** A leg is longer than the class flies. */
  legTooLong: 'legTooLong',
  /** A leg is shorter than the class is worth flying. */
  legTooShort: 'legTooShort',
  /** An airport has no runway the class can use. */
  noRunway: 'noRunway',
} as const;
export type ClassMisfit = (typeof ClassMisfit)[keyof typeof ClassMisfit];

export interface ClassFit {
  readonly profile: AircraftClass;
  /** The tour's flying time at the class's cruise speed. */
  readonly minutes: number;
  readonly misfits: readonly { readonly misfit: ClassMisfit; readonly idents: readonly string[] }[];
}

/** How each aircraft class would do on this tour: time and what does not suit it. */
export function classFits(
  legs: readonly RouteLeg[],
  airports: readonly BookletAirport[],
): ClassFit[] {
  return Object.values(AircraftClasses).map((profile) => {
    const tooLong = legs.filter((leg) => leg.distanceNm > profile.legNm.max);
    const tooShort = legs.filter((leg) => leg.distanceNm < profile.legNm.min);
    const noRunway = airports.filter((airport) => bestRunway(airport, profile) === undefined);
    const misfits = [
      { misfit: ClassMisfit.legTooLong, idents: tooLong.map((leg) => `${leg.from}–${leg.to}`) },
      { misfit: ClassMisfit.legTooShort, idents: tooShort.map((leg) => `${leg.from}–${leg.to}`) },
      { misfit: ClassMisfit.noRunway, idents: noRunway.map((airport) => airport.ident) },
    ].filter((entry) => entry.idents.length > 0);
    return {
      profile,
      minutes: legs.reduce((sum, leg) => sum + legMinutes(leg.distanceNm, profile), 0),
      misfits,
    };
  });
}

export interface ChecklistLine {
  readonly index: number;
  readonly from: string;
  readonly to: string;
  /** How the leg was flown, or null while it is still to fly. */
  readonly outcome: LegOutcome | null;
}

/** One line per leg, ticked from the tour's progress. */
export function checklist(tour: Pick<Tour, 'legs' | 'progress'>): ChecklistLine[] {
  return tour.legs.map((leg, index) => {
    const result = tour.progress.legs.find(
      (progress) =>
        progress.index === index && progress.from === leg.from && progress.to === leg.to,
    );
    return { index, from: leg.from, to: leg.to, outcome: result?.outcome ?? null };
  });
}
