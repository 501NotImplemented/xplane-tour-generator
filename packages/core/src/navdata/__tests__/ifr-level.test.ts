import { describe, expect, it } from 'vitest';
import { ifrCruiseFeet } from '../ifr-level';

describe('IFR cruise level', () => {
  it('keeps the semicircular rule', () => {
    expect(ifrCruiseFeet('jet', 1000, 90, [0, 0])).toBe(39_000);
    expect(ifrCruiseFeet('jet', 1000, 270, [0, 0])).toBe(38_000);
  });

  it('stays low on a short leg and above the airports', () => {
    expect(ifrCruiseFeet('jet', 60, 90, [0, 0])).toBe(9000);
    expect(ifrCruiseFeet('light-piston', 20, 270, [5200, 0])).toBe(8000);
  });

  it('keeps to the class ceiling', () => {
    expect(ifrCruiseFeet('light-piston', 500, 90, [0])).toBe(11_000);
  });
});
