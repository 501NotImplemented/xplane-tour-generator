/**
 * Tour awards (plan, section 12 "Tour awards", Phase 13 slice 1): a
 * finished tour gives an award, kept apart from the tour so it stays when
 * the tour is changed, flown again in a newer version or deleted. Each
 * version of a tour gives its own award. The badge is drawn by the app
 * from the award (no images are stored).
 */
import { Evidence } from '../flight/flight.constants';
import { TourStatus } from '../tour/tour.constants';
import type { Tour } from '../tour/tour-types';
import type { AircraftClassId } from '../generator/generator.constants';

export interface TourAward {
  readonly tourId: string;
  readonly tourVersion: string;
  readonly tourName: string;
  /** When the last leg was flown (the tour's completion). */
  readonly completedAt: string;
  readonly startedAt: string | null;
  readonly aircraftClass: AircraftClassId;
  /** The pilot's aircraft the tour was planned for, when it named one. */
  readonly aircraft: string | null;
  /** The tour's airports in order, the first and last kept for the badge. */
  readonly from: string;
  readonly to: string;
  readonly legs: number;
  readonly distanceNm: number;
  /** How the legs were shown flown: legs by evidence level. */
  readonly evidence: {
    readonly verified: number;
    readonly matched: number;
    readonly selfReported: number;
  };
}

/** How the whole tour was shown flown, for the award's mark. */
export const AwardEvidence = {
  /** Every leg recorded by the app. */
  track: 'track',
  /** Every leg recorded or found in a logbook. */
  logbook: 'logbook',
  /** Some legs only marked flown by the pilot. */
  mixed: 'mixed',
} as const;
export type AwardEvidence = (typeof AwardEvidence)[keyof typeof AwardEvidence];

/** The award of a finished tour; undefined while it is not finished. */
export function awardOf(tour: Tour): TourAward | undefined {
  const { progress } = tour;
  if (progress.status !== TourStatus.completed || progress.completedAt === null) return undefined;
  const first = tour.stops[0];
  const last = tour.stops.at(-1);
  if (first === undefined || last === undefined) return undefined;
  const counted = new Map<number, Evidence>();
  for (const entry of progress.legs) {
    if (!progress.completedLegs.includes(entry.index)) continue;
    const known = counted.get(entry.index);
    // A leg's strongest evidence counts.
    if (known === undefined || rank(entry.evidence) < rank(known)) {
      counted.set(entry.index, entry.evidence);
    }
  }
  const levels = [...counted.values()];
  const count = (level: Evidence) => levels.filter((entry) => entry === level).length;
  return {
    tourId: tour.id,
    tourVersion: tour.version,
    tourName: tour.name,
    completedAt: progress.completedAt,
    startedAt: progress.startedAt,
    aircraftClass: tour.aircraft.classId,
    aircraft: tour.aircraft.performance?.name ?? null,
    from: first.ident,
    to: last.ident,
    legs: tour.legs.length,
    distanceNm: Math.round(tour.totals.totalNm),
    evidence: {
      verified: count(Evidence.verified),
      matched: count(Evidence.matched),
      // Legs completed without a result of their own count as marked by hand.
      selfReported: count(Evidence.selfReported) + (tour.legs.length - levels.length),
    },
  };
}

const EvidenceOrder: readonly Evidence[] = [
  Evidence.verified,
  Evidence.matched,
  Evidence.selfReported,
];
const rank = (evidence: Evidence): number => EvidenceOrder.indexOf(evidence);

export function awardEvidence(award: TourAward): AwardEvidence {
  if (award.evidence.selfReported > 0) return AwardEvidence.mixed;
  return award.evidence.matched > 0 ? AwardEvidence.logbook : AwardEvidence.track;
}

/** The same tour version's award: one per version. */
export const sameAward = (a: TourAward, b: TourAward): boolean =>
  a.tourId === b.tourId && a.tourVersion === b.tourVersion;

/**
 * The awards with those of the finished tours added that are not kept
 * yet, the newest first. Kept awards are never changed or dropped here.
 */
export function withNewAwards(
  kept: readonly TourAward[],
  tours: readonly Tour[],
): { awards: TourAward[]; added: number } {
  const awards = [...kept];
  let added = 0;
  for (const tour of tours) {
    const award = awardOf(tour);
    if (award === undefined || awards.some((entry) => sameAward(entry, award))) continue;
    awards.push(award);
    added += 1;
  }
  awards.sort((a, b) => b.completedAt.localeCompare(a.completedAt));
  return { awards, added };
}
