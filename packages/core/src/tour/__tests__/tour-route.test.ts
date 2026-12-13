import { describe, expect, it } from 'vitest';
import {
  cheapestInsertion,
  legSpokes,
  applyEdits,
  applyEditsWithOrigins,
  legOrigins,
  nextVersion,
  reversedLegExtras,
  reversedRoute,
  TourEditKind,
  TourEditProblem,
  tourMatches,
} from '../tour-route';
import { TourLimit } from '../tour.constants';
import type { TourLeg } from '../tour-types';
import { fileSlug } from '../file-slug';
import { reindexResults } from '../../flight/leg-validation';
import type { LegProgress } from '../../flight/flight-types';
import type { Tour } from '../tour-types';

const failsWith = (problem: string, work: () => unknown) =>
  expect(work).toThrow(expect.objectContaining({ problem }));

describe('route edits', () => {
  it('adds, removes, moves and replaces stops of a point-to-point route', () => {
    const route = applyEdits(['A', 'B', 'C'], false, [
      { kind: TourEditKind.add, index: 3, ident: 'd' },
      { kind: TourEditKind.remove, index: 1 },
      { kind: TourEditKind.move, from: 0, to: 2 },
      { kind: TourEditKind.replace, index: 0, ident: 'x' },
    ]);
    expect(route).toEqual(['X', 'D', 'A']);
  });

  it('keeps a loop closed: its return follows the departure', () => {
    expect(
      applyEdits(['A', 'B', 'C'], true, [{ kind: TourEditKind.replace, index: 0, ident: 'Z' }]),
    ).toEqual(['Z', 'B', 'C', 'Z']);
  });

  it('knows where each stop of the edited route was before', () => {
    expect(
      applyEditsWithOrigins(['A', 'B', 'C', 'D'], false, [
        { kind: TourEditKind.add, index: 1, ident: 'x' },
      ]),
    ).toEqual({ route: ['A', 'X', 'B', 'C', 'D'], origins: [0, undefined, 1, 2, 3] });
    expect(
      applyEditsWithOrigins(['A', 'B', 'C'], false, [
        { kind: TourEditKind.move, from: 2, to: 0 },
        { kind: TourEditKind.replace, index: 1, ident: 'Z' },
      ]).origins,
    ).toEqual([2, undefined, 1]);
    // A loop's return is the old return while the base stays the base.
    expect(
      applyEditsWithOrigins(['A', 'B', 'C'], true, [{ kind: TourEditKind.remove, index: 1 }]),
    ).toEqual({ route: ['A', 'C', 'A'], origins: [0, 2, 3] });
    expect(
      applyEditsWithOrigins(['A', 'B', 'C'], true, [{ kind: TourEditKind.move, from: 0, to: 2 }])
        .origins,
    ).toEqual([1, 2, 0, undefined]);
  });

  it('keeps flown legs and their words with the same legs after an edit', () => {
    const legs = (route: string[]) =>
      route.slice(1).map((to, index) => ({ from: route[index] ?? '', to }));
    // A stop added at the front: every old leg moves one place on.
    const added = applyEditsWithOrigins(['A', 'B', 'C', 'D', 'E'], false, [
      { kind: TourEditKind.add, index: 1, ident: 'X' },
    ]);
    const before = legs(['A', 'B', 'C', 'D', 'E']);
    const origins = legOrigins(before, legs(added.route), added.origins);
    expect(origins).toEqual([undefined, undefined, 1, 2, 3]);
    const result = (index: number, from: string, to: string) =>
      ({ index, from, to, outcome: 'completed' }) as unknown as LegProgress;
    const after = legs(added.route) as unknown as Parameters<typeof reindexResults>[2];
    expect(
      reindexResults(
        [result(0, 'A', 'B'), result(2, 'C', 'D'), result(3, 'D', 'E')],
        origins,
        after,
      ),
    ).toEqual([result(3, 'C', 'D'), result(4, 'D', 'E')]);

    // The same two airports twice: removing the first stop keeps the second A-B its own.
    const twice = legs(['A', 'B', 'A', 'B', 'C']);
    const removed = applyEditsWithOrigins(['A', 'B', 'A', 'B', 'C'], false, [
      { kind: TourEditKind.remove, index: 0 },
    ]);
    expect(legOrigins(twice, legs(removed.route), removed.origins)).toEqual([1, 2, 3]);
    // Without the stops' origins (a route read from files) each old leg is taken once.
    expect(legOrigins(twice, legs(['A', 'B', 'A', 'B', 'C']))).toEqual([0, 1, 2, 3]);
  });

  it('refuses routes that cannot be flown', () => {
    failsWith(TourEditProblem.badIndex, () =>
      applyEdits(['A', 'B'], false, [{ kind: TourEditKind.remove, index: 2 }]),
    );
    failsWith(TourEditProblem.tooFewStops, () =>
      applyEdits(['A', 'B'], false, [{ kind: TourEditKind.remove, index: 1 }]),
    );
    failsWith(TourEditProblem.tooFewStops, () =>
      applyEdits(['A', 'B'], true, [{ kind: TourEditKind.remove, index: 1 }]),
    );
    failsWith(TourEditProblem.repeatedStop, () =>
      applyEdits(['A', 'B', 'C'], false, [{ kind: TourEditKind.replace, index: 1, ident: 'A' }]),
    );
    failsWith(TourEditProblem.tooManyStops, () =>
      applyEdits(
        Array.from({ length: TourLimit.maxStops }, (_, index) => `A${index}`),
        false,
        [{ kind: TourEditKind.add, index: 0, ident: 'B' }],
      ),
    );
  });
});

describe('tour helpers', () => {
  it('counts versions up', () => {
    expect(nextVersion('1.0.0')).toBe('1.0.1');
    expect(nextVersion('2.3.9')).toBe('2.3.10');
    expect(nextVersion('nonsense')).toBe('1.0.0');
  });

  it('finds tours by any word of name, tags, idents and airport names', () => {
    const tour = {
      name: 'Коло від Києва',
      description: 'Short hops',
      tags: ['An-2'],
      author: { name: 'Olena' },
      stops: [{ ident: 'UKKK', name: 'Kyiv Zhuliany' }],
    } as unknown as Tour;
    expect(tourMatches(tour, 'києва ukkk')).toBe(true);
    expect(tourMatches(tour, 'an-2 zhuliany')).toBe(true);
    expect(tourMatches(tour, 'lviv')).toBe(false);
    expect(tourMatches(tour, 'olena')).toBe(true);
    const imported = {
      ...tour,
      origin: { author: 'EgemenYILMAZ', site: 'flightsim.to', title: 'Hungary VFR' },
    } as unknown as Tour;
    expect(tourMatches(imported, 'egemen flightsim')).toBe(true);
    expect(tourMatches(tour, '  ')).toBe(true);
    const briefed = {
      ...tour,
      briefings: { en: { title: 'Around Kyiv', text: 'Watch the **Dnipro** bends.' } },
    } as unknown as Tour;
    expect(tourMatches(briefed, 'around dnipro')).toBe(true);
  });

  it('makes file names from any script', () => {
    expect(fileSlug('Alaska in January')).toBe('alaska-in-january');
    expect(fileSlug('Коло від Києва!')).toBe('коло-від-києва');
    expect(fileSlug('***')).toBe('tour');
  });
});

describe('a tour flown the other way round', () => {
  it('reverses the stops; a loop keeps its base at both ends', () => {
    const stops = ['A', 'B', 'C', 'A'].map((ident) => ({ ident }));
    expect(reversedRoute({ stops } as unknown as Tour)).toEqual(['A', 'C', 'B', 'A']);
  });

  it('carries leg rules and waypoints to the mirrored leg, not the time or briefing', () => {
    const leg = (from: string, to: string, extra: Partial<TourLeg> = {}) =>
      ({ from, to, waypoints: [], rules: null, booklet: null, ...extra }) as unknown as TourLeg;
    const wp = (ident: string) => ({ ident, name: null, latitude: 0, longitude: 0, radiusNm: 1 });
    const original = [
      leg('A', 'B', {
        rules: { maxTouchdownFpm: 300, departureWindow: { from: '06:00', to: '08:00' } },
        waypoints: [wp('ONE'), wp('TWO')],
        booklet: { en: 'Follow the river.' },
      }),
      leg('B', 'C', { rules: { routeString: 'DCT' } }),
    ];
    const [cb, ba] = reversedLegExtras(original, [leg('C', 'B'), leg('B', 'A')]);
    expect(cb?.rules).toBeNull();
    expect(ba?.rules).toEqual({ maxTouchdownFpm: 300 });
    expect(ba?.waypoints.map((point) => point.ident)).toEqual(['TWO', 'ONE']);
    expect(ba?.booklet).toBeNull();
  });

  it('takes each leg from its mirrored position when the same two airports repeat', () => {
    const leg = (from: string, to: string, name: string) =>
      ({
        from,
        to,
        waypoints: [{ ident: name, name: null, latitude: 0, longitude: 0, radiusNm: 1 }],
        rules: null,
        booklet: null,
      }) as unknown as TourLeg;
    const original = [leg('A', 'B', 'W1'), leg('B', 'A', 'W2'), leg('A', 'B', 'W3')];
    const reversed = reversedLegExtras(original, [
      leg('B', 'A', ''),
      leg('A', 'B', ''),
      leg('B', 'A', ''),
    ]);
    expect(reversed.map((item) => item.waypoints[0]?.ident)).toEqual(['W3', 'W2', 'W1']);
  });
});

describe('hub and spoke tours', () => {
  it('numbers the spokes by each leg that leaves the base', () => {
    expect(legSpokes(['B', 'X', 'B', 'Y', 'Z', 'B', 'W', 'B'])).toEqual([1, 1, 2, 2, 2, 3, 3]);
    expect(legSpokes(['B'])).toEqual([]);
  });
});

describe('cheapestInsertion', () => {
  // Made-up places on a line of latitude, one degree apart.
  const at = (longitude: number) => ({ latitude: 50, longitude });

  it('puts an airport between the stops it lies between', () => {
    expect(cheapestInsertion([at(0), at(2), at(4)], false, at(3))).toBe(2);
  });

  it('lets a point-to-point route start or end at the new airport', () => {
    expect(cheapestInsertion([at(1), at(2)], false, at(0))).toBe(0);
    expect(cheapestInsertion([at(1), at(2)], false, at(3))).toBe(2);
  });

  it('keeps a loop starting at its base, closing back to it', () => {
    expect(cheapestInsertion([at(0), at(2), at(4)], true, at(-1))).toBe(3);
    expect(cheapestInsertion([], true, at(1))).toBe(0);
  });
});
