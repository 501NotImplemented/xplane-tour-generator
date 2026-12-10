import { describe, expect, it } from 'vitest';
import type { AreaOutline } from '@xtour/core';
import {
  framedPoints,
  insideRing,
  labelledStops,
  posterLine,
  posterTitle,
  roughDuration,
  wrapWords,
} from '../tour-poster';

describe('tour poster', () => {
  it('sets the first word large and the rest below it', () => {
    expect(posterTitle('Hungary VFR Grand Tour')).toEqual({
      lead: 'Hungary',
      rest: ['VFR Grand Tour'],
    });
    expect(posterTitle('[ICE333] World Tour 2021 -2024').lead).toBe('World');
    expect(posterTitle('Alps').rest).toEqual([]);
    expect(posterTitle('Ukraine: An-2 strips').lead).toBe('Ukraine');
  });

  it('wraps words and cuts the last line', () => {
    expect(wrapWords('one two three four', 9, 2)).toEqual(['one two', 'three…']);
    expect(wrapWords('one two', 9, 2)).toEqual(['one two']);
  });

  it('takes the first sentence of the description, without Markdown', () => {
    expect(posterLine('From the **Danube** Bend to Lake Balaton. Then more.')).toEqual([
      'From the Danube Bend to Lake Balaton.',
    ]);
    expect(posterLine('Discover Australia', 'Discover Australia')).toEqual([]);
  });

  it('rounds the flying time the way the covers do', () => {
    expect(roughDuration(470)).toBe('~8 h');
    expect(roughDuration(45)).toBe('~45 min');
  });

  it('frames the country around the route, or the route alone', () => {
    const square: AreaOutline = {
      code: 'HU',
      name: 'Hungary',
      polygons: [
        [
          [
            [16, 46],
            [22, 46],
            [22, 48],
            [16, 48],
            [16, 46],
          ],
        ],
      ],
    };
    const stops = [
      { latitude: 46.5, longitude: 17 },
      { latitude: 47.5, longitude: 21 },
    ];
    expect(insideRing(square.polygons[0]?.[0] ?? [], 19, 47)).toBe(true);
    expect(framedPoints(stops, [square])).toHaveLength(7);
    const strips = [
      { latitude: 47, longitude: 19 },
      { latitude: 47.2, longitude: 19.3 },
    ];
    expect(framedPoints(strips, [square])).toEqual(strips);
    expect(framedPoints(stops, [])).toEqual(stops);
  });

  it('names every stop of a short tour and some of a long one', () => {
    const stops = ['A', 'B', 'C', 'A'].map((ident) => ({ ident }));
    expect(labelledStops(stops, 5).map((stop) => stop.ident)).toEqual(['A', 'B', 'C']);
    expect(labelledStops(stops, 2)).toHaveLength(2);
  });
});
