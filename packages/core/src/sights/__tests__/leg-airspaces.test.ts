import { describe, expect, it } from 'vitest';
import { AirspaceKind, AltitudeDatum, AltitudeUnit } from '../airspace.constants';
import {
  countriesOnTheWay,
  insidePolygon,
  legAirspaces,
  limitFeet,
  limitText,
  type AirspaceCandidate,
  type AltitudeLimit,
  type Corner,
} from '../leg-airspaces';

// A leg due north along 8°E, 60 NM: from 50°N to 51°N.
const from = { ident: 'AAAA', latitude: 50, longitude: 8 };
const to = { ident: 'BBBB', latitude: 51, longitude: 8 };

const ground: AltitudeLimit = { value: 0, unit: AltitudeUnit.feet, datum: AltitudeDatum.ground };
const feet = (value: number): AltitudeLimit => ({
  value,
  unit: AltitudeUnit.feet,
  datum: AltitudeDatum.sea,
});
const level = (value: number): AltitudeLimit => ({
  value,
  unit: AltitudeUnit.flightLevel,
  datum: AltitudeDatum.standard,
});

/** A box from south to north latitude, west to east longitude. */
const box = (south: number, north: number, west = 7.9, east = 8.1): Corner[] => [
  [west, south],
  [east, south],
  [east, north],
  [west, north],
  [west, south],
];

const airspace = (
  name: string,
  polygon: Corner[],
  lower: AltitudeLimit = ground,
): AirspaceCandidate => ({
  name,
  kind: AirspaceKind.ctr,
  icaoClass: 'D',
  lower,
  upper: feet(2500),
  polygon,
});

describe('airspaces on a leg', () => {
  it('tells inside from outside a polygon', () => {
    expect(insidePolygon({ latitude: 50.5, longitude: 8 }, box(50.4, 50.6))).toBe(true);
    expect(insidePolygon({ latitude: 50.7, longitude: 8 }, box(50.4, 50.6))).toBe(false);
  });

  it('lists the airspaces the course crosses, in the order met, with where', () => {
    const found = legAirspaces(from, to, [
      airspace('LATER', box(50.5, 50.6)),
      airspace('START', box(49.9, 50.1)),
      airspace('ASIDE', box(50.2, 50.3, 8.5, 8.7)),
    ]);
    expect(found.map((entry) => entry.name)).toEqual(['START', 'LATER']);
    const [start, later] = found;
    expect(start?.entryNm).toBe(0);
    expect(start?.exitNm).toBeCloseTo(6, 0);
    expect(later?.entryNm).toBeCloseTo(30, 0);
    expect(later?.exitNm).toBeCloseTo(36, 0);
  });

  it('leaves out country-wide areas: they are under every leg', () => {
    expect(legAirspaces(from, to, [airspace('AREA', box(47, 55, 5, 15))])).toEqual([]);
  });

  it('leaves out airspaces above the VFR ceiling', () => {
    expect(legAirspaces(from, to, [airspace('HIGH', box(50.4, 50.6), level(195))])).toEqual([]);
    expect(legAirspaces(from, to, [airspace('TMA', box(50.4, 50.6), level(65))])).toHaveLength(1);
  });

  it('puts limits in feet and words', () => {
    expect(limitFeet(level(65))).toBe(6500);
    expect(
      limitFeet({ value: 1000, unit: AltitudeUnit.meters, datum: AltitudeDatum.sea }),
    ).toBeCloseTo(3281, 0);
    expect(limitText(ground)).toBe('GND');
    expect(limitText(feet(2500))).toBe('2500 ft MSL');
    expect(limitText(level(65))).toBe('FL 065');
    expect(limitText({ value: 1000, unit: AltitudeUnit.feet, datum: AltitudeDatum.ground })).toBe(
      '1000 ft AGL',
    );
  });
});

describe('the countries a leg flies over', () => {
  const square = (code: string, west: number, south: number, size: number) => ({
    code,
    name: code,
    polygons: [
      [
        [
          [west, south],
          [west + size, south],
          [west + size, south + size],
          [west, south + size],
          [west, south],
        ] as [number, number][],
      ],
    ],
  });
  // West to east along 50°N: Poland, Slovakia, Hungary, side by side.
  const outlines = [square('PL', 20, 49, 2), square('SK', 22, 49, 2), square('HU', 24, 49, 2)];
  const from = { ident: 'AAAA', latitude: 50, longitude: 20.5, country: 'PL' };
  const to = { ident: 'BBBB', latitude: 50, longitude: 25.5, country: 'HU' };

  it('names the third country between the airports', () => {
    expect(countriesOnTheWay(from, to, outlines)).toEqual(['SK']);
  });

  it('names none when the leg stays at home', () => {
    expect(countriesOnTheWay(from, { ...to, longitude: 21.5, country: 'PL' }, outlines)).toEqual(
      [],
    );
  });
});
