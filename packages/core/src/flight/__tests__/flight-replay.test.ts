import { describe, expect, it } from 'vitest';
import type { TrackPoint } from '../flight-types';
import { replayAt, replayDuration, trackGaps } from '../flight-replay';

// [seconds, latitude, longitude, altitude ft, ground speed kt, heading, on ground, IAS kt]
const track: TrackPoint[] = [
  [0, 50, 179.9, 1000, 100, 350, 0, 90],
  [2, 50.2, -179.9, 1200, 110, 10, 0, 100],
  [60, 51, -179, 3000, 120, 20, 0, 110],
  [61, 51.1, -178.9, 3100, 120, 20, 1],
];

describe('route replay', () => {
  it('knows how long the track runs and where it has no data', () => {
    expect(replayDuration(track)).toBe(61);
    expect(replayDuration([])).toBe(0);
    expect(trackGaps(track)).toEqual([{ fromSeconds: 2, toSeconds: 60 }]);
  });

  it('mixes two close points, heading and longitude the short way round', () => {
    const point = replayAt(track, 1);
    expect(point?.latitude).toBeCloseTo(50.1);
    // On the date line: -180 and 180 are the same.
    expect(Math.abs(point?.longitude ?? 0)).toBeCloseTo(180, 5);
    expect(point?.altitudeFeet).toBe(1100);
    expect(point?.groundSpeedKnots).toBe(105);
    expect(point?.headingTrue).toBeCloseTo(0, 5);
    expect(point?.indicatedAirspeedKnots).toBe(95);
    expect(point?.gap).toBe(false);
  });

  it('keeps the last point inside a gap, and says so', () => {
    expect(replayAt(track, 30)).toMatchObject({ seconds: 30, latitude: 50.2, gap: true });
  });

  it('holds the ends, and has no airspeed where older points lack it', () => {
    expect(replayAt(track, -5)?.seconds).toBe(0);
    expect(replayAt(track, 99)).toMatchObject({ seconds: 61, onGround: true });
    expect(replayAt(track, 60.5)?.indicatedAirspeedKnots).toBeNull();
    expect(replayAt([], 1)).toBeUndefined();
  });
});
