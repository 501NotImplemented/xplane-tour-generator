import { describe, expect, it } from 'vitest';
import { CourseSide, SightKind, type Sight } from '@xtour/core';
import { legSightOf, setLegMarks, sightWaypointsOf } from '../leg-marks';
import type { SightWaypointAction } from '../../sight-waypoint';

const sight = (id: string): Sight => ({
  id,
  name: id,
  kind: SightKind.castle,
  latitude: 49.9,
  longitude: 24.9,
  alongNm: 10,
  offNm: 1,
  side: CourseSide.left,
  url: `https://www.wikidata.org/wiki/${id}`,
  sitelinks: 20,
});

const action: SightWaypointAction = { isWaypoint: () => false, toggle: () => undefined };

describe('sights of the opened legs on the map', () => {
  it('names the legs a sight can be made a waypoint of', () => {
    const saved = Symbol('saved');
    const candidate = Symbol('candidate');
    setLegMarks(saved, {
      sights: [sight('Q1'), sight('Q2')],
      points: [],
      airspaces: [],
      waypoint: { leg: 'UKLL–UKLT', action },
    });
    setLegMarks(candidate, { sights: [sight('Q2')], points: [], airspaces: [] });
    expect(sightWaypointsOf('Q1').map((found) => found.leg)).toEqual(['UKLL–UKLT']);
    expect(sightWaypointsOf('Q2')).toHaveLength(1);
    expect(legSightOf('Q2')?.name).toBe('Q2');
    setLegMarks(saved, undefined);
    expect(sightWaypointsOf('Q1')).toEqual([]);
    expect(legSightOf('Q1')).toBeUndefined();
    setLegMarks(candidate, undefined);
  });
});
