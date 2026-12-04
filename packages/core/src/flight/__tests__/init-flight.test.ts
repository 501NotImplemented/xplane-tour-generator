import { describe, expect, it } from 'vitest';
import {
  defaultStart,
  initFlightOutcome,
  initFlightSpec,
  rampAircraftType,
  utcDayOfYear,
  type AirportStarts,
} from '../init-flight';

const starts: AirportStarts = {
  ident: 'EDFE',
  ramps: [
    { name: 'Gate 1', type: 'gate', aircraftTypes: 'jets|turboprops' },
    { name: 'GA Parking 3', type: 'tie_down', aircraftTypes: 'props' },
    { name: 'Hangar', type: 'hangar', aircraftTypes: 'all' },
  ],
  runways: ['07', '25'],
};

describe('rampAircraftType', () => {
  it('sorts aircraft by weight, a light aircraft when unknown', () => {
    expect(rampAircraftType(1100)).toBe('props');
    expect(rampAircraftType(null)).toBe('props');
    expect(rampAircraftType(22000)).toBe('turboprops');
    expect(rampAircraftType(79000)).toBe('jets');
  });
});

describe('defaultStart', () => {
  it('parks a light aircraft at a tie-down and a jet at a gate', () => {
    expect(defaultStart(starts, 1100)).toEqual({ kind: 'ramp', name: 'GA Parking 3' });
    expect(defaultStart(starts, 79000)).toEqual({ kind: 'ramp', name: 'Gate 1' });
  });

  it('takes any ramp when none suits, then the longest runway', () => {
    const jetsOnly = { ...starts, ramps: [starts.ramps[0]] } as AirportStarts;
    expect(defaultStart(jetsOnly, 1100)).toEqual({ kind: 'ramp', name: 'Gate 1' });
    expect(defaultStart({ ...starts, ramps: [] }, 1100)).toEqual({ kind: 'runway', name: '07' });
    expect(defaultStart({ ident: 'H', ramps: [], runways: [] }, 1100)).toBeUndefined();
  });
});

describe('initFlightSpec', () => {
  it('describes a ramp start at the planned time with real weather', () => {
    expect(
      initFlightSpec({
        aircraftPath: String.raw`Aircraft\Laminar Research\Cessna 172 SP\Cessna_172SP.acf`,
        airport: 'EDFE',
        start: { kind: 'ramp', name: 'GA Parking 3' },
        at: new Date('2026-02-01T09:45:00Z'),
      }),
    ).toEqual({
      aircraft: { path: 'Aircraft/Laminar Research/Cessna 172 SP/Cessna_172SP.acf' },
      ramp_start: { airport_id: 'EDFE', ramp: 'GA Parking 3' },
      gmt_time: { day_of_year: 31, time_in_24_hours: 9.75 },
      weather: 'use_real_weather',
    });
  });

  it('starts on a runway at the computer time', () => {
    expect(
      initFlightSpec({
        aircraftPath: 'a.acf',
        airport: 'EDFE',
        start: { kind: 'runway', name: '25' },
        at: null,
      }),
    ).toMatchObject({ runway_start: { airport_id: 'EDFE', runway: '25' }, use_system_time: true });
  });
});

describe('utcDayOfYear and initFlightOutcome', () => {
  it('count 1 January as day 0', () => {
    expect(utcDayOfYear(new Date('2026-01-01T23:00:00Z'))).toBe(0);
    expect(utcDayOfYear(new Date('2026-12-31T00:00:00Z'))).toBe(364);
  });

  it('name XPLMInitResult codes', () => {
    expect(initFlightOutcome(0)).toBe('success');
    expect(initFlightOutcome(5)).toBe('missing-ramp');
    expect(initFlightOutcome(42)).toBe('unknown');
  });
});
