import { describe, expect, it } from 'vitest';
import { airacCycle, airportFmsCode, fmsPlanName, legFms, sameFmsPlan, tourFms } from '../fms';
import type { Tour, TourLeg, TourStop } from '../tour-types';
import { IfrRouteFixture } from './ifr-route.fixture';

const stop = (ident: string, latitude: number, longitude: number, elevation: number | null) =>
  ({ ident, latitude, longitude, elevationFeet: elevation }) as TourStop;
const leg = { waypoints: [] } as unknown as TourLeg;

describe('FMS plans', () => {
  it('names the procedures of an IFR route and lists its airways', () => {
    const text = legFms(
      stop('AAAA', 50, 10, 500),
      stop('BBBB', 50, 13, 400),
      { waypoints: [], ifr: IfrRouteFixture } as unknown as TourLeg,
      new Date('2026-12-04T00:00:00Z'),
    );
    expect(text).toBe(
      [
        'I',
        '1100 Version',
        'CYCLE 2612',
        'ADEP AAAA',
        'DEPRWY RW25',
        'SID DEP1A',
        'ADES BBBB',
        'DESRWY RW27L',
        'STAR ARR1A',
        'STARTRANS EAST1',
        'APP I27L-Y',
        'APPTRANS BB002',
        'NUMENR 4',
        '1 AAAA ADEP 500.000000 50.000000 10.000000',
        // The SID's last fix (WEST1) is the SID's own.
        '3 VOR UL1 25000.000000 50.000000 11.800000',
        '11 EAST1 UM2 25000.000000 50.000000 12.700000',
        '1 BBBB ADES 400.000000 50.000000 13.000000',
        '',
      ].join('\n'),
    );
  });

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

  it("names a field without an ICAO ident by its ICAO code, which X-Plane's FMS knows", () => {
    const icao = new Map([
      ['XPA000B', 'PAUT'],
      ['XUK0012', null],
    ]);
    const text = legFms(
      stop('PADU', 53.9, -166.54, 22),
      stop('XPA000B', 54.1446, -165.6041, 128),
      { waypoints: [] } as unknown as TourLeg,
      new Date('2026-12-04T00:00:00Z'),
      (ident) => icao.get(ident),
    );
    expect(text).toContain('ADES PAUT');
    expect(text).toContain('1 PAUT ADES 128.000000');
    // No ICAO code: the ident as apt.dat has it.
    expect(
      legFms(
        stop('UKKK', 50.4, 30.45, 584),
        stop('XUK0012', 50.43, 30.29, 600),
        { waypoints: [] } as unknown as TourLeg,
        new Date('2026-12-04T00:00:00Z'),
        (ident) => icao.get(ident),
      ),
    ).toContain('ADES XUK0012');
  });

  it('takes the ICAO code, else the FAA code', () => {
    // Alaska by Air leaves icao_code empty: Akutan has faa_code PAUT, Cold Bay CDB.
    expect(airportFmsCode({ icaoCode: null, faaCode: 'PAUT' })).toBe('PAUT');
    expect(airportFmsCode({ icaoCode: '', faaCode: 'A79' })).toBe('A79');
    expect(airportFmsCode({ icaoCode: null, faaCode: null })).toBeUndefined();
    expect(airportFmsCode({ icaoCode: 'PACD', faaCode: 'CDB' })).toBe('PACD');
    expect(airportFmsCode(undefined)).toBeUndefined();
  });

  it('names a US field by its FAA code, and one with an ICAO ident by that', () => {
    const codes = new Map([
      ['AK79', 'A79'],
      ['PACD', 'CDB'],
    ]);
    const text = legFms(
      stop('PACD', 55.2, -162.72, 75),
      stop('AK79', 56.2554, -158.7779, 49),
      leg,
      new Date('2026-12-04T00:00:00Z'),
      (ident) => codes.get(ident),
    );
    expect(text).toContain('ADEP PACD');
    expect(text).toContain('ADES A79');
    expect(text).toContain('1 A79 ADES 49.000000');
  });

  it('names an airport by its other ICAO code, unless the navdata has the ident', () => {
    const khartoum = { ident: 'HSSS', icaoCode: 'HSSK', faaCode: null };
    const tashkent = { ident: 'UTTT', icaoCode: 'UZTT', faaCode: null };
    expect(airportFmsCode(khartoum)).toBe('HSSK');
    expect(airportFmsCode(khartoum, new Set(['HSSK']))).toBe('HSSK');
    expect(airportFmsCode(tashkent, new Set(['UTTT']))).toBe('UTTT');
    expect(airportFmsCode(tashkent, new Set(['UZTT']))).toBe('UZTT');
    const text = legFms(
      stop('HELX', 25.67, 32.7, 293),
      stop('HSSS', 15.59, 32.55, 1265),
      leg,
      new Date('2026-12-04T00:00:00Z'),
      (ident) => (ident === 'HSSS' ? 'HSSK' : undefined),
    );
    expect(text).toContain('ADES HSSK');
    expect(text).toContain('1 HSSK ADES 1265.000000');
    expect(fmsPlanName({ name: 'tour-01-HELX-HSSS.fms', content: text })).toBe('HELX-HSSK.fms');
  });

  it('knows a plan again in another AIRAC cycle', () => {
    expect(sameFmsPlan('I\nCYCLE 2612\nADEP A\n', 'I\r\nCYCLE 2613\r\nADEP A\r\n')).toBe(true);
    expect(sameFmsPlan('CYCLE 2612\nADEP A\n', 'CYCLE 2612\nADEP B\n')).toBe(false);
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
