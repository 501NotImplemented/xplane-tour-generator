import { describe, expect, it } from 'vitest';
import type { TFunction } from 'i18next';
import { CourseSide, SightKind } from '@xtour/core';
import { reportingPointPlace, sightPlace } from '../sight-view';

// Echoes the key and its values, so the test reads what would be said.
const t = ((key: string, values?: Record<string, unknown>) =>
  values === undefined ? key : `${key}${JSON.stringify(values)}`) as unknown as TFunction;

describe('sights and reporting points in words', () => {
  it('tells a sight by its kind, side and distance along', () => {
    const text = sightPlace(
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
      'EDOV',
      t,
    );
    expect(text).toBe(
      'sights.kind.castle, sights.left{"distance":3}, sights.along{"distance":76,"from":"EDOV"}',
    );
  });

  it('tells a reporting point from its airport, and whether it is compulsory', () => {
    const point = {
      name: 'ECHO',
      latitude: 50,
      longitude: 8.6,
      compulsory: true,
      airport: 'EDFE',
      distanceNm: 6.2,
      direction: 'n' as const,
    };
    expect(reportingPointPlace(point, t)).toBe(
      'vrp.where{"distance":6,"direction":"vrp.direction.n","airport":"EDFE"}, vrp.compulsory',
    );
    expect(reportingPointPlace({ ...point, compulsory: false }, t)).not.toContain('compulsory');
  });
});
