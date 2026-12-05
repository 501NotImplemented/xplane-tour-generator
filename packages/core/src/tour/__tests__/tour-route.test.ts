import { describe, expect, it } from 'vitest';
import { applyEdits, nextVersion, TourEditKind, TourEditProblem, tourMatches } from '../tour-route';
import { fileSlug } from '../file-slug';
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
        Array.from({ length: 60 }, (_, index) => `A${index}`),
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
      stops: [{ ident: 'UKKK', name: 'Kyiv Zhuliany' }],
    } as unknown as Tour;
    expect(tourMatches(tour, 'києва ukkk')).toBe(true);
    expect(tourMatches(tour, 'an-2 zhuliany')).toBe(true);
    expect(tourMatches(tour, 'lviv')).toBe(false);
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
