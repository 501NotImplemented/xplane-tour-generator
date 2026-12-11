import { describe, expect, it } from 'vitest';
import { headwindKts, metarWind, runwayHeading, runwaysIntoWind } from '../runway-wind';
import type { ProcedureRunway } from '../navdata-types';

// Two crossing runways, 11/29 and 15/33, as CIFP gives their thresholds.
const runways: ProcedureRunway[] = [
  { id: 'RW11', latitude: 52.0, longitude: 20.0 },
  { id: 'RW29', latitude: 51.99, longitude: 20.05 },
  { id: 'RW15', latitude: 52.02, longitude: 20.01 },
  { id: 'RW33', latitude: 51.98, longitude: 20.03 },
];

describe('runways by the wind', () => {
  it('reads the wind group of a METAR', () => {
    expect(metarWind('METAR EPWA 101230Z 29008KT 9999 FEW030 05/01 Q1018')).toEqual({
      fromDegrees: 290,
      speedKts: 8,
      gustKts: null,
      text: '29008KT',
    });
    expect(metarWind('UUEE 101230Z 27005G10MPS CAVOK')).toMatchObject({
      fromDegrees: 270,
      speedKts: 10,
      gustKts: 19,
    });
    expect(metarWind('EPKK 101230Z VRB02KT CAVOK')?.fromDegrees).toBeNull();
    expect(metarWind('EPKK 101230Z CAVOK')).toBeUndefined();
  });

  it('takes the heading from the other end of the runway', () => {
    const heading = runwayHeading(runways[1] as ProcedureRunway, runways) ?? 0;
    expect(heading).toBeGreaterThan(285);
    expect(heading).toBeLessThan(300);
    expect(runwayHeading({ id: 'RW04', latitude: 0, longitude: 0 }, [])).toBe(40);
  });

  it('prefers the runways the wind blows down, none in a calm', () => {
    const wind = metarWind('EPWA 101230Z 29012KT') ?? {
      fromDegrees: 0,
      speedKts: 0,
      gustKts: null,
      text: '',
    };
    expect(runwaysIntoWind(runways, wind)).toEqual(['RW29']);
    expect(headwindKts(290, wind)).toBeCloseTo(12);
    const calm = metarWind('EPWA 101230Z 00000KT');
    expect(calm === undefined ? [] : runwaysIntoWind(runways, calm)).toEqual([]);
    const variable = metarWind('EPWA 101230Z VRB05KT');
    expect(variable === undefined ? [] : runwaysIntoWind(runways, variable)).toEqual([]);
  });
});
