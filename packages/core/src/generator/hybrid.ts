/**
 * The Hybrid Tour Builder (plan, section 4, "Hybrid Tour Builder"): a route
 * made of pieces of candidates, for example the first third of candidate 1,
 * the middle of candidate 2 and the end of candidate 3. The pieces may come
 * from several runs of the generator (requests); the first run's request
 * is the hybrid's own, and the route is scored in its context.
 *
 * Pieces are joined in the order given. Where a piece starts at the airport
 * the previous one ended at, they simply meet; otherwise a direct leg joins
 * them and the join is noted. A loop that does not end at its base gets a
 * leg back to it. An airport used twice as a stop is noted, not refused: the
 * user decides. The joined route is then built and scored like a generated
 * candidate (route-builder.ts), so its leg-length, aircraft and hub warnings
 * are the generator's own.
 */
import { RouteTopology } from './generator.constants';
import type { GeneratorAirport, GeneratorRequest, RouteCandidate } from './generator-types';

/** A piece of a candidate: its airports `from` to `to` (indices, inclusive). */
export interface HybridSection {
  /** The run the candidate comes from: 0 (or absent) is the hybrid's own request. */
  readonly run?: number | undefined;
  /** The candidate's rank, 1 for the best. */
  readonly rank: number;
  readonly from: number;
  readonly to: number;
}

export const HybridLimit = {
  maxSections: 10,
  /** Runs besides the hybrid's own request that pieces may come from. */
  maxOtherRuns: 9,
  /** A route has a departure and at least one more airport. */
  minAirports: 2,
} as const;

export const HybridNoteCode = {
  /** A direct leg joins two pieces that did not meet; `leg` is its index. */
  joined: 'joined',
  /** The loop did not end at its base: a leg back to it was added. */
  returned: 'returned',
  /** An airport is a stop more than once. */
  repeated: 'repeated',
  /** The route starts somewhere else than the request's departure. */
  otherStart: 'other-start',
  /** A point-to-point route ends somewhere else than the request's destination. */
  otherEnd: 'other-end',
} as const;
export type HybridNoteCode = (typeof HybridNoteCode)[keyof typeof HybridNoteCode];

export interface HybridNote {
  readonly code: HybridNoteCode;
  readonly leg?: number;
  readonly ident?: string;
}

export const HybridErrorCode = {
  noSection: 'no-section',
  /** A run or rank no candidate has, or airports outside the candidate. */
  badSection: 'bad-section',
  /** A run for another aircraft class than the hybrid's request. */
  otherAircraft: 'other-aircraft',
  /** The pieces leave fewer than two airports. */
  tooShort: 'too-short',
} as const;
export type HybridErrorCode = (typeof HybridErrorCode)[keyof typeof HybridErrorCode];

export class HybridError extends Error {
  constructor(
    readonly code: HybridErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'HybridError';
  }
}

export interface HybridRoute {
  readonly airports: readonly GeneratorAirport[];
  readonly notes: readonly HybridNote[];
}

/** A hybrid built and scored, and the candidates it came from to compare it with. */
export interface HybridPreview {
  readonly request: GeneratorRequest;
  readonly candidate: RouteCandidate;
  readonly notes: readonly HybridNote[];
  readonly sources: readonly {
    /** 0 is the hybrid's own request. */
    readonly run: number;
    readonly rank: number;
    readonly total: number;
    readonly totalNm: number;
  }[];
}

/** The run a section comes from: 0 when it names none. */
export function sectionRun(section: HybridSection): number {
  return section.run ?? 0;
}

/**
 * The airports of a hybrid. `runs` holds the candidates of each run, the
 * hybrid's own request first; a section's `run` picks one of them.
 */
export function hybridAirports(
  runs: readonly (readonly RouteCandidate[])[],
  sections: readonly HybridSection[],
  topology: RouteTopology,
  ends: { readonly departure: string; readonly destination?: string | undefined },
): HybridRoute {
  if (sections.length === 0) throw new HybridError(HybridErrorCode.noSection, 'No pieces given.');
  const route: GeneratorAirport[] = [];
  const notes: HybridNote[] = [];
  for (const section of sections) {
    const run = sectionRun(section);
    const candidate = Number.isInteger(run) ? runs[run]?.[section.rank - 1] : undefined;
    if (
      candidate === undefined ||
      !Number.isInteger(section.from) ||
      !Number.isInteger(section.to) ||
      section.from < 0 ||
      section.to <= section.from ||
      section.to >= candidate.airports.length
    ) {
      throw new HybridError(
        HybridErrorCode.badSection,
        run === 0
          ? `Candidate ${section.rank} has no airports ${section.from} to ${section.to}.`
          : `Candidate ${section.rank} of run ${run} has no airports ${section.from} to ${section.to}.`,
      );
    }
    const piece = candidate.airports.slice(section.from, section.to + 1);
    const last = route.at(-1);
    if (last !== undefined && last.ident === piece[0]?.ident) piece.shift();
    else if (last !== undefined) notes.push({ code: HybridNoteCode.joined, leg: route.length - 1 });
    route.push(...piece);
  }
  const first = route[0];
  if (first === undefined || route.length < HybridLimit.minAirports) {
    throw new HybridError(HybridErrorCode.tooShort, 'The pieces leave fewer than two airports.');
  }
  const loop = topology !== RouteTopology.pointToPoint;
  if (loop && route.at(-1)?.ident !== first.ident) {
    notes.push({ code: HybridNoteCode.returned, leg: route.length - 1 });
    route.push(first);
  }
  if (first.ident !== ends.departure.toUpperCase()) {
    notes.push({ code: HybridNoteCode.otherStart, ident: first.ident });
  }
  const end = route.at(-1)?.ident;
  if (!loop && ends.destination !== undefined && end !== ends.destination.toUpperCase()) {
    notes.push({ code: HybridNoteCode.otherEnd, ...(end === undefined ? {} : { ident: end }) });
  }
  // A loop's base, and a hub and spoke's base between spokes, come back by design.
  const base = loop ? first.ident : undefined;
  const seen = new Set<string>();
  const repeated = new Set<string>();
  for (const airport of route) {
    if (airport.ident === base) continue;
    if (seen.has(airport.ident)) repeated.add(airport.ident);
    seen.add(airport.ident);
  }
  for (const ident of repeated) notes.push({ code: HybridNoteCode.repeated, ident });
  return { airports: route, notes };
}
