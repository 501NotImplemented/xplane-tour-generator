import { describe, expect, it } from 'vitest';
import { tourInView } from '../tour-list-view';

const ukraine = { area: { south: 46, west: 24, north: 51, east: 37 } };
const alaska = { area: { south: 55, west: -170, north: 65, east: -140 } };

describe('tourInView', () => {
  it('keeps a tour whose airports reach into the view', () => {
    expect(tourInView(ukraine, { south: 49, west: 30, north: 52, east: 40 })).toBe(true);
  });

  it('drops a tour outside the view', () => {
    expect(tourInView(ukraine, { south: 40, west: -10, north: 60, east: 10 })).toBe(false);
    expect(tourInView(ukraine, { south: 0, west: 20, north: 30, east: 40 })).toBe(false);
  });

  it('follows a view that runs past 180 degrees', () => {
    expect(tourInView(alaska, { south: 50, west: 150, north: 70, east: 200 })).toBe(true);
  });

  it('keeps everything in a view all round the world', () => {
    expect(tourInView(ukraine, { south: -80, west: -300, north: 80, east: 300 })).toBe(true);
  });

  it('keeps a tour with no box', () => {
    expect(tourInView({}, { south: 0, west: 0, north: 1, east: 1 })).toBe(true);
  });
});
