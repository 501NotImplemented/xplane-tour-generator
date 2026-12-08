import { describe, expect, it } from 'vitest';
import { clock, ReplaySpeeds } from '../FlightReplay';

describe('route replay controls', () => {
  it('shows a moment of the flight as hours, minutes and seconds', () => {
    expect(clock(0)).toBe('0:00:00');
    expect(clock(3725.4)).toBe('1:02:05');
    expect(clock(-3)).toBe('0:00:00');
  });

  it('offers real time and faster', () => {
    expect(ReplaySpeeds[0]).toBe(1);
    expect([...ReplaySpeeds].sort((a, b) => a - b)).toEqual(ReplaySpeeds);
  });
});
