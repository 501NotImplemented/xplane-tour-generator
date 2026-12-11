import { describe, expect, it } from 'vitest';
import type { TourWaypoint } from '@xtour/core';
import { isSightWaypoint, sightWaypoint, toggledWaypoints } from '../sight-waypoint';

const departure = { latitude: 49.81, longitude: 23.96 };
const castle = { name: 'Olesko Castle', latitude: 49.96, longitude: 24.89 };
const near: TourWaypoint = {
  ident: null,
  name: null,
  latitude: 49.85,
  longitude: 24.2,
  radiusNm: 1,
};
const far: TourWaypoint = { ...near, latitude: 49.6, longitude: 25.5 };

describe('sight waypoints', () => {
  it('adds a sight where it is passed, with the usual radius', () => {
    const waypoints = toggledWaypoints([near, far], castle, departure);
    expect(waypoints).toEqual([near, sightWaypoint(castle), far]);
    expect(sightWaypoint(castle)).toEqual({
      ident: null,
      name: 'Olesko Castle',
      latitude: 49.96,
      longitude: 24.89,
      radiusNm: null,
    });
    expect(isSightWaypoint(waypoints, castle)).toBe(true);
  });

  it('takes it away again, and leaves the other waypoints', () => {
    const added = toggledWaypoints([near], castle, departure);
    expect(toggledWaypoints(added, castle, departure)).toEqual([near]);
    expect(isSightWaypoint([near], castle)).toBe(false);
  });

  it('puts a sight farther than every waypoint last', () => {
    expect(toggledWaypoints([near], castle, departure).at(-1)?.name).toBe('Olesko Castle');
  });
});
