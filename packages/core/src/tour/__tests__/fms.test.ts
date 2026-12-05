import { describe, expect, it } from 'vitest';
import { airacCycle, legFms, tourFms } from '../fms';
import type { Tour, TourLeg, TourStop } from '../tour-types';

const stop = (ident: string, latitude: number, longitude: number, elevation: number | null) =>
  ({ ident, latitude, longitude, elevationFeet: elevation }) as TourStop;
const leg = { waypoints: [] } as unknown as TourLeg;

describe('FMS plans', () => {
  it('writes a touch and go as an airport, a waypoint as a point', () => {
    const text = legFms(
      stop('EDFE', 49.96125, 8.643611, 364),
      stop('EDFM', 49.4725, 8.514167, null),
      {
        waypoints: [
          {
            ident: 'EDFZ',
            name: 'Mainz',
            latitude: 49.969,
            longitude: 8.147,
            radiusNm: null,
            action: 'touch-and-go' as const,
          },
          { ident: null, name: null, latitude: 49.7, longitude: 8.4, radiusNm: 2 },
        ],
      } as unknown as TourLeg,
      new Date('2026-12-04T00:00:00Z'),
    );
    expect(text).toContain('1 EDFZ DRCT 0.000000 49.969000 8.147000');
    expect(text).toContain('28 WP2 DRCT 0.000000 49.700000 8.400000');
  });

  it('names the AIRAC cycle in effect', () => {
    expect(airacCycle(new Date('2025-01-23T00:00:00Z'))).toBe('2501');
    expect(airacCycle(new Date('2025-01-22T23:59:00Z'))).toBe('2413');
    expect(airacCycle(new Date('2026-01-22T00:00:00Z'))).toBe('2601');
    expect(airacCycle(new Date('2026-12-04T12:00:00Z'))).toBe('2612');
    // 2020 had fourteen cycles: 2014 began on 17 December.
    expect(airacCycle(new Date('2020-12-31T00:00:00Z'))).toBe('2014');
  });

  it('writes a version 11 plan from airport to airport', () => {
    const text = legFms(
      stop('EDFE', 49.96125, 8.643611, 364),
      stop('EDFM', 49.4725, 8.514167, null),
      leg,
      new Date('2026-12-04T00:00:00Z'),
    );
    expect(text).toBe(
      [
        'I',
        '1100 Version',
        'CYCLE 2612',
        'ADEP EDFE',
        'ADES EDFM',
        'NUMENR 2',
        '1 EDFE ADEP 364.000000 49.961250 8.643611',
        '1 EDFM ADES 0.000000 49.472500 8.514167',
        '',
      ].join('\n'),
    );
  });

  it('makes one file per leg, numbered', () => {
    const tour = {
      stops: [
        stop('UKKK', 50.4, 30.45, 584),
        stop('ZF30', 50.6, 30.9, 400),
        stop('UKKK', 50.4, 30.45, 584),
      ],
      legs: [leg, leg],
    } as unknown as Tour;
    const files = tourFms(tour, 'kyiv-loop', new Date('2027-06-15T00:00:00Z'));
    expect(files.map((file) => file.name)).toEqual([
      'kyiv-loop-01-UKKK-ZF30.fms',
      'kyiv-loop-02-ZF30-UKKK.fms',
    ]);
  });
});
