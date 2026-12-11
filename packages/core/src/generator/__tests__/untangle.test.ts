import { describe, expect, it } from 'vitest';
import { untangle } from '../untangle';

const at = (name: string, latitude: number, longitude: number) => ({ name, latitude, longitude });

describe('untangle', () => {
  // A square flown corner to corner crosses itself: S, NE, SE, NW, S.
  const crossed = [at('S', 0, 0), at('NE', 1, 1), at('SE', 0, 1), at('NW', 1, 0), at('S', 0, 0)];

  it('takes the crossing out and keeps the ends', () => {
    const names = untangle(crossed, () => true).map((stop) => stop.name);
    expect(names[0]).toBe('S');
    expect(names.at(-1)).toBe('S');
    expect(names.slice(1, -1).sort()).toEqual(['NE', 'NW', 'SE']);
    expect(names).not.toEqual(crossed.map((stop) => stop.name));
  });

  it('leaves it when a new leg would not fit the aircraft', () => {
    expect(untangle(crossed, (leg) => leg > 61)).toEqual(crossed);
  });
});
