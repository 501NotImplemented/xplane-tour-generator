import { describe, expect, it } from 'vitest';
import type { TFunction } from 'i18next';
import { CourseSide, SightKind } from '@xtour/core';
import { formatCoordinates, reportingPointPlace, sightKind } from '../sight-view';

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
