import { describe, expect, it } from 'vitest';
import { airTime, cardStamps, flightImageName, rampColor } from '../flight-card';

describe('rampColor', () => {
  it('runs from the lowest colour to the highest', () => {
    expect(rampColor(0)).toBe('#2a9d8f');
    expect(rampColor(1)).toBe('#e76f51');
    expect(rampColor(2)).toBe('#e76f51');
  });

  it('blends between two stops', () => {
    expect(rampColor(0.175)).toBe('#5aa786');
  });
});

describe('airTime', () => {
  it('writes hours and minutes', () => {
    expect(airTime(5100)).toBe('1:25');
    expect(airTime(240)).toBe('0:04');
  });
});

describe('flightImageName', () => {
  it('names the image by the airports and the day', () => {
    expect(flightImageName('UKKK', 'UKLL', '2026-12-11T09:00:00Z')).toBe(
      'flight-UKKK-UKLL-2026-12-11',
    );
    expect(flightImageName(null, 'U/K', '2026-12-11T09:00:00Z')).toBe('flight-UK-2026-12-11');
  });
});

describe('cardStamps', () => {
  it('keeps every stamp that fits', () => {
    expect(cardStamps(['UA', 'PL'], 3)).toEqual({ shown: ['UA', 'PL'], more: 0 });
  });

  it('leaves the last place for how many more there are', () => {
    expect(cardStamps(['UA', 'PL', 'DE', 'FR'], 3)).toEqual({ shown: ['UA', 'PL'], more: 2 });
  });
});
