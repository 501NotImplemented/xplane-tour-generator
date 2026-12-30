import { describe, expect, it } from 'vitest';
import type { TourWaypoint } from '../tour-types';
import {
  isUnnamedWaypoint,
  namedWaypoints,
  placeIdent,
  planIdents,
  uniqueWaypoints,
  waypointKey,
} from '../waypoint-names';

const at = (ident: string | null, latitude: number, name: string | null = null): TourWaypoint => ({
  ident,
  name,
  latitude,
  longitude: -160,
  radiusNm: null,
});
const idents = (legs: readonly (readonly TourWaypoint[])[]) =>
  legs.map((leg) => leg.map((point) => point.ident));

describe('unique waypoint idents', () => {
  it('numbers points all called POI through the whole tour', () => {
    expect(idents(uniqueWaypoints([[at('POI', 1), at('POI', 2)], [], [at('POI', 3)]]))).toEqual([
      ['POI1', 'POI2'],
      [],
      ['POI3'],
    ]);
  });

  it('numbers on where each leg starts again at POI1', () => {
    const legs = [
      [at('POI1', 1), at('POI2', 2)],
      [at('POI1', 3), at('POI2', 4)],
    ];
    expect(idents(uniqueWaypoints(legs))).toEqual([
      ['POI1', 'POI2'],
      ['POI3', 'POI4'],
    ]);
  });

  it('leaves idents that already differ, and a place passed twice', () => {
    const legs = [[at('POI1', 1), at('POI7', 2), at('LAKE', 3)], [at('LAKE', 3)]];
    expect(uniqueWaypoints(legs)).toEqual(legs);
  });

  it('numbers another ident met again elsewhere, within the length', () => {
    const legs = [[at('LAKE', 1), at('LAKE', 2), at('LAKE2', 3), at('ABCDEFGHIJKL', 4)]];
    expect(idents(uniqueWaypoints([...legs, [at('ABCDEFGHIJKL', 5)]]))).toEqual([
      ['LAKE', 'LAKE2', 'LAKE22', 'ABCDEFGHIJKL'],
      ['ABCDEFGHIJK2'],
    ]);
  });

  it('keeps the airport of a touch and go', () => {
    const touch: TourWaypoint = { ...at('EDFZ', 1), action: 'touch-and-go' };
    expect(idents(uniqueWaypoints([[at('EDFZ', 2), touch]]))).toEqual([['EDFZ2', 'EDFZ']]);
  });
});

describe('place names as idents', () => {
  it('cuts a long name between words', () => {
    expect(placeIdent('Kaligagan Island')).toBe('Kaligagan');
    expect(placeIdent('Old Castle')).toBe('Old-Castle');
    expect(placeIdent('Lac Léman')).toBe('Lac-Leman');
    expect(placeIdent('Neuschwanstein')).toBe('Neuschwanste');
    expect(placeIdent('Озеро')).toBe('');
  });

  it('gives points of a plan their names, else WP and a number', () => {
    expect(
      planIdents([at(null, 1, 'Old Castle'), at(null, 2), at('POI', 3), at('POI', 4)]),
    ).toEqual(['Old-Castle', 'WP2', 'POI1', 'POI2']);
    expect(planIdents([at(null, 1, 'Lake'), at(null, 2, 'Lake')])).toEqual(['Lake', 'Lake2']);
  });
});

describe('naming unnamed points', () => {
  it('takes the closest place once, and numbers the rest', () => {
    const legs = [
      [at('POI', 1), at('POI', 2)],
      [at('POI', 3), at('SAM', 4), at('X', 5, 'Mine')],
    ];
    const bay = (distanceKm: number) => ({ name: 'Summer Bay', distanceKm });
    const named = namedWaypoints(
      legs,
      new Map([
        [waypointKey({ latitude: 1, longitude: -160 }), [bay(1.2)]],
        [
          waypointKey({ latitude: 2, longitude: -160 }),
          [bay(0.4), { name: 'Cape', distanceKm: 1 }],
        ],
        [waypointKey({ latitude: 3, longitude: -160 }), [{ name: 'mine', distanceKm: 0.1 }]],
      ]),
    );
    expect(named.flat().map((point) => [point.ident, point.name])).toEqual([
      ['POI1', null],
      ['Summer-Bay', 'Summer Bay'],
      ['POI2', null],
      ['SAM', null],
      ['X', 'Mine'],
    ]);
  });

  it('knows a point nothing is said about', () => {
    expect(isUnnamedWaypoint(at('POI12', 1))).toBe(true);
    expect(isUnnamedWaypoint(at(null, 1))).toBe(true);
    expect(isUnnamedWaypoint(at('POI', 1, 'Castle'))).toBe(false);
    expect(isUnnamedWaypoint(at('POINT', 1))).toBe(false);
  });
});
