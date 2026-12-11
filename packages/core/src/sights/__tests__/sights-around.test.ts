import { describe, expect, it } from 'vitest';
import type { Sight } from '../leg-sights';
import { clockPosition, sightStars, sightsAround } from '../sights-around';
import { CourseSide } from '../sights.constants';

const sight = (id: string, latitude: number, longitude: number, sitelinks = 10): Sight => ({
  id,
  name: id,
  kind: 'castle',
  latitude,
  longitude,
  alongNm: 0,
  offNm: 0,
  side: CourseSide.left,
  url: '',
  sitelinks,
});

describe('sightStars', () => {
  it('gives 0 to 3 stars by the Wikipedias', () => {
    expect([3, 6, 15, 40, 120].map(sightStars)).toEqual([0, 1, 2, 3, 3]);
  });
});

describe('clockPosition', () => {
  it('turns a bearing from the nose into a clock hour', () => {
    expect([0, 10, 90, 180, 270, 350].map(clockPosition)).toEqual([12, 12, 3, 6, 9, 12]);
  });
});

describe('sightsAround', () => {
  // Heading north at 120 kt from 50°N 30°E.
  const position = { latitude: 50, longitude: 30, headingTrue: 0, groundSpeedKnots: 120 };

  it('lists the near ones, the nearest first, with clock and time when ahead', () => {
    const around = sightsAround(
      [
        sight('ahead', 50.1, 30),
        sight('right', 50, 30.1),
        sight('behind', 49.95, 30),
        sight('far', 51, 30),
      ],
      position,
    );
    expect(around.map((s) => s.id)).toEqual(['behind', 'right', 'ahead']);
    const ahead = around.find((s) => s.id === 'ahead');
    expect(ahead).toMatchObject({ clock: 12, distanceNm: 6, minutes: 3, over: false });
    expect(around.find((s) => s.id === 'right')).toMatchObject({ clock: 3, minutes: null });
    expect(around.find((s) => s.id === 'behind')).toMatchObject({ clock: 6, minutes: null });
  });

  it('says when the aircraft is over a sight', () => {
    const [over] = sightsAround([sight('here', 50.005, 30)], position);
    expect(over?.over).toBe(true);
  });
});
