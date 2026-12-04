import { describe, expect, it } from 'vitest';
import { aircraftLabel, formatXPlaneVersion } from '../simulator-view';

describe('simulator view', () => {
  it('reads the packed X-Plane version', () => {
    expect(formatXPlaneVersion(12441)).toBe('12.4.4');
    expect(formatXPlaneVersion(11550)).toBe('11.5.5');
  });

  it('names the aircraft by type and tail number, or by its file', () => {
    const aircraft = {
      icao: 'C172',
      tailNumber: 'N172SP',
      relativePath: 'Aircraft/Laminar Research/Cessna 172 SP/Cessna_172SP.acf',
      maxWeightKg: 1111,
    };
    expect(aircraftLabel(aircraft)).toBe('C172 · N172SP');
    expect(aircraftLabel({ ...aircraft, icao: ' ', tailNumber: '' })).toBe('Cessna_172SP');
    expect(aircraftLabel({ ...aircraft, icao: '', relativePath: 'Aircraft\\An-2\\An2.acf' })).toBe(
      'An2 · N172SP',
    );
  });
});
