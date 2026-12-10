import { describe, expect, it } from 'vitest';
import { Evidence, LegOutcome } from '../../flight/flight.constants';
import type { LegProgress } from '../../flight/flight-types';
import { TourStatus } from '../../tour/tour.constants';
import type { Tour } from '../../tour/tour-types';
import { awardEvidence, AwardEvidence, awardOf, withNewAwards } from '../tour-award';

const leg = (index: number, evidence: Evidence): LegProgress => ({
  index,
  from: ['AAAA', 'BBBB'][index] ?? 'AAAA',
  to: ['BBBB', 'CCCC'][index] ?? 'BBBB',
  outcome: LegOutcome.completed,
  evidence,
  diversionTo: null,
  flightId: null,
  at: '2027-06-15T10:00:00.000Z',
});

function tour(legs: LegProgress[], completed = true, version = '1.0.0'): Tour {
  return {
    id: '0b7c1c1e-7c1a-4d2e-9c55-1f8e2a3b4c5d',
    version,
    name: 'Two legs',
    stops: [{ ident: 'AAAA' }, { ident: 'BBBB' }, { ident: 'CCCC' }],
    legs: [{}, {}],
    aircraft: { classId: 'ga-single' },
    totals: { totalNm: 123.4, flightMinutes: 60, days: 1 },
    progress: {
      status: completed ? TourStatus.completed : TourStatus.inProgress,
      completedLegs: legs.map((entry) => entry.index),
      legs,
      startedAt: '2027-06-14T08:00:00.000Z',
      completedAt: completed ? '2027-06-15T10:00:00.000Z' : null,
    },
  } as unknown as Tour;
}

describe('tour awards', () => {
  it('gives an award for a finished tour, with its evidence', () => {
    const award = awardOf(tour([leg(0, Evidence.verified), leg(1, Evidence.verified)]));
    expect(award).toMatchObject({
      from: 'AAAA',
      to: 'CCCC',
      legs: 2,
      distanceNm: 123,
      evidence: { verified: 2, matched: 0, selfReported: 0 },
    });
    expect(award === undefined ? undefined : awardEvidence(award)).toBe(AwardEvidence.track);
    expect(awardOf(tour([leg(0, Evidence.verified)], false))).toBeUndefined();
  });

  it('counts a leg by its strongest evidence, and marks hand-marked legs', () => {
    const award = awardOf(
      tour([
        leg(0, Evidence.selfReported),
        leg(0, Evidence.matched),
        leg(1, Evidence.selfReported),
      ]),
    );
    expect(award?.evidence).toEqual({ verified: 0, matched: 1, selfReported: 1 });
    expect(award === undefined ? undefined : awardEvidence(award)).toBe(AwardEvidence.mixed);
  });

  it('adds one award per version and keeps the old ones', () => {
    const first = withNewAwards([], [tour([leg(0, Evidence.matched), leg(1, Evidence.verified)])]);
    expect(first.added).toBe(1);
    const again = withNewAwards(first.awards, [
      tour([leg(0, Evidence.matched), leg(1, Evidence.verified)]),
    ]);
    expect(again.added).toBe(0);
    const newer = withNewAwards(again.awards, [
      tour([leg(0, Evidence.verified), leg(1, Evidence.verified)], true, '2.0.0'),
    ]);
    expect(newer.awards.map((award) => award.tourVersion).sort()).toEqual(['1.0.0', '2.0.0']);
  });
});
