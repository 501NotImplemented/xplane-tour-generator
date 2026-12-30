/**
 * The "$100 hamburger" (plan, backlog): fly from the home airport to a
 * nearby field, for lunch, and back the same day. It is a radial loop with
 * one stop, so the generator's own candidates are the choice of fields:
 * each candidate goes somewhere else.
 *
 * Each way stays within the reach of the "$100 Hamburger" badge
 * (`BadgeLimit.hamburgerNm`) and within the aircraft class's usual leg, so
 * a flown pair earns the badge. A class whose shortest leg is longer than
 * that (a jet) may still go, on a shorter leg than it usually flies.
 */
import { BadgeLimit } from '../badge/badge.constants';
import type { FolderScenery } from '../airports/scenery-folder';
import { AircraftClasses, RouteTopology, type AircraftClassId } from './generator.constants';
import type { GeneratorRequest } from './generator-types';

export const HamburgerLimit = {
  /** Fields offered: the candidates of one run. */
  candidates: 5,
  /** The shortest leg as a share of the longest, when the class's own minimum does not fit. */
  shortestShare: 0.25,
} as const;

export interface HamburgerRequest {
  /** The home airport: out from here and back. */
  readonly departure: string;
  readonly aircraftClass: AircraftClassId;
  readonly seed: number;
  /** ISO 8601 UTC. */
  readonly plannedAt: string;
  readonly candidates?: number;
  readonly allowClosed?: boolean;
  readonly allowMilitary?: boolean;
  /** Fields not to go to (visited ones, say). */
  readonly avoided?: readonly string[];
  readonly preferred?: readonly string[];
  /** Prefer a field the way to which passes sights. */
  readonly preferSights?: boolean;
  /** Fields whose scenery waits in a scenery folder; absent: preferred. */
  readonly folderScenery?: FolderScenery;
}

/** The longest leg each way, in nautical miles, for an aircraft class. */
export function hamburgerReachNm(aircraftClass: AircraftClassId): number {
  return Math.min(AircraftClasses[aircraftClass].legNm.max, BadgeLimit.hamburgerNm);
}

/** The generator request of a $100 hamburger: out to one field and back. */
export function hamburgerRequest(input: HamburgerRequest): GeneratorRequest {
  const reach = hamburgerReachNm(input.aircraftClass);
  const usual = AircraftClasses[input.aircraftClass].legNm.min;
  const shortest = usual < reach ? usual : Math.round(reach * HamburgerLimit.shortestShare);
  return {
    topology: RouteTopology.radialLoop,
    departure: input.departure.trim().toUpperCase(),
    stops: 1,
    aircraftClass: input.aircraftClass,
    legMinNm: shortest,
    legMaxNm: reach,
    candidates: input.candidates ?? HamburgerLimit.candidates,
    ...(input.allowClosed === undefined ? {} : { allowClosed: input.allowClosed }),
    ...(input.allowMilitary === undefined ? {} : { allowMilitary: input.allowMilitary }),
    ...(input.avoided?.length ? { avoided: [...input.avoided] } : {}),
    ...(input.preferred?.length ? { preferred: [...input.preferred] } : {}),
    ...(input.preferSights === true ? { preferSights: true } : {}),
    ...(input.folderScenery === undefined ? {} : { folderScenery: input.folderScenery }),
    seed: input.seed,
    plannedAt: input.plannedAt,
  };
}
