import { describe, expect, it } from 'vitest';
import type { GrandTourView } from '@xtour/core';
import { grandMapLegs } from '../GrandBooklet';

const target = (ident: string) => ({
  ident,
  name: ident,
  latitude: 50,
  longitude: 30,
  region: null,
  status: 'remaining' as const,
});

const stage = (number: number, idents: readonly string[]) => ({
  number,
  tourId: `tour-${number}`,
  name: `Part ${number}`,
  idents,
  legs: idents.length - 1,
  completedLegs: 0,
  status: null,
});

describe('the grand tour booklet map', () => {
  it('joins each part target to target, past connecting stops, numbered once in the middle', () => {
    const view = {
      start: target('HOME'),
      targets: ['AAAA', 'BBBB', 'CCCC', 'DDDD'].map(target),
      stages: [stage(1, ['HOME', 'AAAA', 'LINK', 'BBBB']), stage(2, ['BBBB', 'CCCC', 'DDDD'])],
    } as unknown as GrandTourView;
    const { legs, numbers } = grandMapLegs(view);
    expect(legs).toEqual([
      { from: 'HOME', to: 'AAAA' },
      { from: 'AAAA', to: 'BBBB' },
      { from: 'BBBB', to: 'CCCC' },
      { from: 'CCCC', to: 'DDDD' },
    ]);
    expect(numbers).toEqual([1, null, 2, null]);
  });

  it("draws an airline tour's network, each route flown or not, without part numbers", () => {
    const view = {
      start: target('HOME'),
      targets: ['AAAA', 'BBBB'].map(target),
      stages: [stage(1, ['HOME', 'AAAA', 'BBBB'])],
      airline: {
        total: 2,
        flown: 1,
        percent: 50,
        routes: [
          { from: 'AAAA', to: 'HOME', flown: true },
          { from: 'AAAA', to: 'BBBB', flown: false },
        ],
      },
    } as unknown as GrandTourView;
    const { legs, numbers } = grandMapLegs(view);
    expect(legs.map((leg) => leg.done)).toEqual([true, false]);
    expect(numbers).toEqual([null, null]);
  });
});
