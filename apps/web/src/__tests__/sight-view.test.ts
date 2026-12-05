import { describe, expect, it } from 'vitest';
import type { TFunction } from 'i18next';
import { AirspaceKind, AltitudeDatum, AltitudeUnit, CourseSide, SightKind } from '@xtour/core';
import {
  airspaceAlong,
  airspaceKind,
  airspaceLimits,
  formatCoordinates,
  reportingPointPlace,
  sightKind,
} from '../sight-view';

// Echoes the key and its values, so the test reads what would be said.
const t = ((key: string, values?: Record<string, unknown>) =>
  values === undefined ? key : `${key}${JSON.stringify(values)}`) as unknown as TFunction;

describe('sights and reporting points in words', () => {
  it('tells a sight by its kind', () => {
    const text = sightKind(
      {
        id: 'Q1',
        name: 'Burg Querfurt',
        kind: SightKind.castle,
        latitude: 51.38,
        longitude: 11.6,
        alongNm: 75.6,
        offNm: 2.7,
        side: CourseSide.left,
        url: 'https://www.wikidata.org/wiki/Q1',
        sitelinks: 12,
      },
      t,
    );
    expect(text).toBe('sights.kind.castle');
  });

  it('tells a reporting point from its airport, and whether it is compulsory', () => {
    const point = {
      name: 'ECHO',
      latitude: 50,
      longitude: 8.6,
      compulsory: true,
      onTheWay: false,
      airport: 'EDFE',
      distanceNm: 6.2,
      direction: 'n' as const,
    };
    expect(reportingPointPlace(point, t)).toBe(
      'vrp.where{"distance":6,"direction":"vrp.direction.n","airport":"EDFE"}, vrp.compulsory',
    );
    expect(reportingPointPlace({ ...point, compulsory: false }, t)).not.toContain('compulsory');
    expect(reportingPointPlace({ ...point, onTheWay: true, distanceNm: 38.4 }, t)).toBe(
      'vrp.onTheWay{"distance":38,"airport":"EDFE"}, vrp.compulsory',
    );
  });

  it('writes coordinates in degrees and decimal minutes', () => {
    expect(formatCoordinates(49.983333, 8.601389)).toBe('N49°59.0′ E008°36.1′');
    expect(formatCoordinates(-33.9999, -70.5)).toBe('S34°00.0′ W070°30.0′');
  });
});

describe('airspaces in words', () => {
  const ctr = {
    name: 'CTR FRANKFURT',
    kind: AirspaceKind.ctr,
    icaoClass: 'D',
    lower: { value: 0, unit: AltitudeUnit.feet, datum: AltitudeDatum.ground },
    upper: { value: 2500, unit: AltitudeUnit.feet, datum: AltitudeDatum.sea },
    polygon: [],
    entryNm: 0,
    exitNm: 7.6,
  };

  it('names the kind, the class and the limits', () => {
    expect(airspaceKind(ctr, t)).toBe('airspace.kind.ctr, airspace.class{"class":"D"}');
    expect(airspaceKind({ ...ctr, icaoClass: null }, t)).toBe('airspace.kind.ctr');
    expect(airspaceLimits(ctr)).toBe('GND – 2500 ft MSL');
  });

  it('tells where on the leg, or that it is the whole leg', () => {
    expect(airspaceAlong(ctr, 30, 'EDFE', t)).toBe(
      'airspace.along{"entry":0,"exit":8,"airport":"EDFE"}',
    );
    expect(airspaceAlong({ ...ctr, exitNm: 29.8 }, 30, 'EDFE', t)).toBe('airspace.whole');
  });
});
