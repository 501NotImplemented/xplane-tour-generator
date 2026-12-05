/**
 * Test-fly (plan, section 13, "Tour Editor"): the author flies the tour
 * with validation on before publishing, to see that its rules judge a
 * fair flight fairly. A test flight is recorded and validated like any
 * other, but its result goes to the tour's `testFly`, never to its
 * progress: the tour stays unflown, and the results never travel in a
 * package.
 *
 * Any leg may be test-flown at any time and again: the last flight of a
 * leg stands, good or bad, since the author is trying the rules out.
 */
import { LegOrder } from '../tour/tour.constants';
import type { TestFlight, Tour } from '../tour/tour-types';
import type { LegProgress } from './flight-types';

/** The tour as a test flight sees it: nothing flown yet, legs in any order. */
export function testFlyView(tour: Tour): Tour {
  return {
    ...tour,
    rules: { ...tour.rules, legOrder: LegOrder.anyOrder },
    progress: { ...tour.progress, completedLegs: [], legs: [] },
  };
}

/** The test result of a leg, the last one standing. */
export function recordTestResult(tour: Tour, entry: LegProgress, now: Date): Tour {
  const previous = tour.testFly ?? null;
  const testFly: TestFlight = {
    startedAt: previous?.startedAt ?? now.toISOString(),
    legs: [
      ...(previous?.legs ?? []).filter((existing) => existing.index !== entry.index),
      entry,
    ].sort((a, b) => a.index - b.index),
  };
  return { ...tour, testFly };
}

/** The test results that still fit the legs: an edit that changed a leg's airports drops its result. */
export function testFlightResults(tour: Pick<Tour, 'testFly' | 'legs'>): LegProgress[] {
  return (tour.testFly?.legs ?? []).filter(
    (entry) =>
      tour.legs[entry.index]?.from === entry.from && tour.legs[entry.index]?.to === entry.to,
  );
}

/** The tour without its test results: for a package, or when the author starts over. */
export function withoutTestFlight(tour: Tour): Tour {
  if (tour.testFly === undefined) return tour;
  const rest: Tour = { ...tour };
  delete (rest as { testFly?: unknown }).testFly;
  return rest;
}
