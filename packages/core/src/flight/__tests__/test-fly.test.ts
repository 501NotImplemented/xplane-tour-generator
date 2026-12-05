import { describe, expect, it } from 'vitest';
import { Evidence, LegOutcome } from '../flight.constants';
import type { LegProgress } from '../flight-types';
import { LegOrder, TourStatus } from '../../tour/tour.constants';
import type { Tour } from '../../tour/tour-types';
import { recordTestResult, testFlightResults, testFlyView, withoutTestFlight } from '../test-fly';

const tour = {
  legs: [
    { from: 'AAAA', to: 'BBBB' },
    { from: 'BBBB', to: 'CCCC' },
  ],
  rules: { legOrder: LegOrder.inOrder },
  progress: {
    status: TourStatus.inProgress,
    completedLegs: [0],
    legs: [{ index: 0, from: 'AAAA', to: 'BBBB', outcome: LegOutcome.completed }],
    startedAt: '2027-06-15T06:00:00.000Z',
    completedAt: null,
  },
} as unknown as Tour;

const result = (index: number, outcome: LegOutcome, from = 'BBBB', to = 'CCCC'): LegProgress => ({
  index,
  from,
  to,
  outcome,
  evidence: Evidence.verified,
  diversionTo: null,
  flightId: null,
  at: '2027-06-15T08:00:00.000Z',
});

describe('test-fly', () => {
  it('judges as if nothing were flown, in any order', () => {
    const view = testFlyView(tour);
    expect(view.rules.legOrder).toBe(LegOrder.anyOrder);
    expect(view.progress.legs).toEqual([]);
    expect(tour.progress.legs).toHaveLength(1);
  });

  it('keeps the last result of each leg, apart from the progress', () => {
    const now = new Date('2027-06-15T08:00:00Z');
    const first = recordTestResult(tour, result(1, LegOutcome.completed), now);
    const second = recordTestResult(first, result(1, LegOutcome.failed), now);
    expect(second.testFly?.legs.map((entry) => entry.outcome)).toEqual([LegOutcome.failed]);
    expect(second.progress).toBe(tour.progress);
    expect(testFlightResults(second)).toHaveLength(1);
  });

  it('drops results of legs whose airports changed, and can forget them all', () => {
    const now = new Date('2027-06-15T08:00:00Z');
    const stale = recordTestResult(tour, result(1, LegOutcome.completed, 'BBBB', 'ZZZZ'), now);
    expect(testFlightResults(stale)).toEqual([]);
    expect(withoutTestFlight(stale).testFly).toBeUndefined();
  });
});
