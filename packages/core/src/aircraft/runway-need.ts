/**
 * What runway the pilot's aircraft needs, from their Little Navmap
 * performance file (`MinRunwayLengthFt`, `RunwayType`). A tour checks its
 * airports' runways only against this: an aircraft class is a guess, and
 * a warning from a guess cannot say where it came from.
 */
import type { GeneratorAirport } from '../generator/generator-types';
import { RunwayKindName, RunwaySurfaces } from '../generator/generator.constants';
import type { AircraftPerformance } from './aircraft-performance';

/** Little Navmap's runway types (`RunwayType`: HARD, SOFT, WATER, AMPHIBIAN). */
export const LnmRunwayType = {
  hard: 'hard',
  soft: 'soft',
  water: 'water',
  amphibian: 'amphibian',
} as const;
export type LnmRunwayType = (typeof LnmRunwayType)[keyof typeof LnmRunwayType];

const FeetPerMeter = 3.28084;

/** A `RunwayType` value; null when missing or unknown. */
export function parseRunwayType(text: string | null | undefined): LnmRunwayType | null {
  const value = (text ?? '').trim().toLowerCase();
  return (Object.values(LnmRunwayType) as string[]).includes(value)
    ? (value as LnmRunwayType)
    : null;
}

/** The pilot's aircraft a tour is checked against, as read from Little Navmap. */
export interface TourAircraftPerformance {
  readonly name: string;
  readonly aircraftType: string | null;
  /** The `.lnmperf` file it was read from. */
  readonly fileName: string | null;
  /** Shortest runway it takes, meters; null: the file gives none. */
  readonly minRunwayMeters: number | null;
  readonly runwayType: LnmRunwayType | null;
  /** Cruise true airspeed, knots; null: the file gives none. */
  readonly cruiseKts: number | null;
  /** When it was read, ISO 8601. */
  readonly readAt: string;
}

export function tourAircraftPerformance(
  performance: AircraftPerformance,
  readAt: Date,
): TourAircraftPerformance {
  return {
    name: performance.name,
    aircraftType: performance.aircraftType,
    fileName: performance.fileName,
    minRunwayMeters:
      performance.minRunwayFeet === null
        ? null
        : Math.round(performance.minRunwayFeet / FeetPerMeter),
    runwayType: performance.runwayType ?? null,
    cruiseKts: performance.cruise.speedKts,
    readAt: readAt.toISOString(),
  };
}

/** The runways an aircraft of this runway type lands on: kind, and surfaces (null: any). */
function usable(type: LnmRunwayType | null): {
  readonly kinds: readonly string[];
  readonly surfaces: readonly string[] | null;
} {
  switch (type) {
    case LnmRunwayType.hard:
      return { kinds: [RunwayKindName.land], surfaces: RunwaySurfaces.paved };
    case LnmRunwayType.water:
      return { kinds: [RunwayKindName.water], surfaces: null };
    case LnmRunwayType.amphibian:
      return { kinds: [RunwayKindName.land, RunwayKindName.water], surfaces: null };
    case LnmRunwayType.soft:
    case null:
      return { kinds: [RunwayKindName.land], surfaces: null };
  }
}

export interface RunwayFit {
  readonly fits: boolean;
  /** The longest runway of a kind and surface the aircraft takes, meters; 0: none. */
  readonly longestMeters: number;
}

/** Whether the airport has a runway the aircraft takes, long enough. */
export function runwayFit(
  airport: Pick<GeneratorAirport, 'runways'>,
  need: Pick<TourAircraftPerformance, 'minRunwayMeters' | 'runwayType'>,
): RunwayFit {
  const { kinds, surfaces } = usable(need.runwayType);
  let longest = 0;
  for (const runway of airport.runways) {
    const kind = runway.kind ?? RunwayKindName.land;
    if (!kinds.includes(kind)) continue;
    if (surfaces !== null && !surfaces.includes(runway.surface)) continue;
    longest = Math.max(longest, runway.lengthMeters);
  }
  return { fits: longest > 0 && longest >= (need.minRunwayMeters ?? 0), longestMeters: longest };
}
