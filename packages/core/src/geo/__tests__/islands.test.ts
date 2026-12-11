import { describe, expect, it } from 'vitest';
import { capitalCountriesNear, islandAt, type Island } from '../islands';

const square: Island = {
  areaKm2: 100,
  bbox: [10, 10, 10.1, 10.1],
  ring: [
    [10, 10],
    [10.1, 10],
    [10.1, 10.1],
    [10, 10.1],
    [10, 10],
  ],
};

describe('islandAt', () => {
  it('finds a position on an island, or just off its coast', () => {
    expect(islandAt([square], 10.05, 10.05)).toBe(0);
    // About 1 km out to sea: a runway built out into it.
    expect(islandAt([square], 10.05, 10.109)).toBe(0);
    expect(islandAt([square], 10.05, 10.2)).toBeUndefined();
  });
});

describe('capitalCountriesNear', () => {
  it('names the country of a capital within 25 NM', () => {
    // Kyiv Boryspil, about 16 NM out.
    expect(capitalCountriesNear(50.345, 30.8947)).toEqual(['UA']);
    expect(capitalCountriesNear(49.8125, 23.9561)).toEqual([]);
  });
});
