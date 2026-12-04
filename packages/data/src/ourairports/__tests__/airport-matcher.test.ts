import { describe, expect, it } from 'vitest';
import {
  AirportMatcher,
  type MatchableAirport,
  type MatchableOurAirport,
} from '../airport-matcher';

function row(id: number, ident: string, extra: Partial<MatchableOurAirport> = {}) {
  return {
    id,
    ident,
    type: 'small_airport',
    latitude: 50,
    longitude: 30,
    isoCountry: 'UA',
    icaoCode: null,
    gpsCode: null,
    localCode: null,
    ...extra,
  };
}

function airport(ident: string, extra: Partial<MatchableAirport> = {}): MatchableAirport {
  return {
    ident,
    kind: 'land',
    latitude: 50,
    longitude: 30,
    icaoCode: null,
    faaCode: null,
    localCode: null,
    ...extra,
  };
}

describe('AirportMatcher', () => {
  it('matches by ident, ICAO or GPS code', () => {
    const matcher = new AirportMatcher([
      row(1, 'UKKK'),
      row(2, 'US-0042', { gpsCode: 'K2X', isoCountry: 'US', latitude: 40, longitude: -100 }),
    ]);
    expect(matcher.match(airport('UKKK'))).toEqual({ ourAirportId: 1, isoCountry: 'UA' });
    expect(matcher.match(airport('K2X', { latitude: 40, longitude: -100 }))).toEqual({
      ourAirportId: 2,
      isoCountry: 'US',
    });
    expect(matcher.match(airport('XPID', { icaoCode: 'UKKK' })).ourAirportId).toBe(1);
  });

  it('ignores a shared local code far away, as codes repeat across countries', () => {
    const matcher = new AirportMatcher([
      row(1, 'BR-0001', { localCode: 'SP01', latitude: -23, longitude: -46, isoCountry: 'BR' }),
      row(2, 'US-0001', { localCode: 'SP01', latitude: 40.001, longitude: -100, isoCountry: 'US' }),
    ]);
    expect(
      matcher.match(airport('XSP01', { localCode: 'SP01', latitude: 40, longitude: -100 })),
    ).toEqual({ ourAirportId: 2, isoCountry: 'US' });
  });

  it('falls back to the nearest airport of the same kind within 2 km', () => {
    const matcher = new AirportMatcher([
      row(1, 'XX-H', { type: 'heliport', latitude: 50.001 }),
      row(2, 'XX-A', { type: 'small_airport', latitude: 50.01 }),
    ]);
    expect(matcher.match(airport('XAP1')).ourAirportId).toBe(2);
    expect(matcher.match(airport('XHP1', { kind: 'heliport' })).ourAirportId).toBe(1);
  });

  it('gives an unmatched airport the country of the nearest entry within 30 km', () => {
    const matcher = new AirportMatcher([row(1, 'XX-H', { type: 'heliport', latitude: 50.2 })]);
    expect(matcher.match(airport('XAP1'))).toEqual({ ourAirportId: null, isoCountry: 'UA' });
    expect(matcher.match(airport('XFAR', { latitude: 52 }))).toEqual({
      ourAirportId: null,
      isoCountry: null,
    });
  });

  it('looks across the antimeridian', () => {
    const matcher = new AirportMatcher([
      row(1, 'FJ-01', { latitude: -17, longitude: 179.999, isoCountry: 'FJ' }),
    ]);
    expect(
      matcher.match(airport('XFJ1', { latitude: -17, longitude: -179.999 })).ourAirportId,
    ).toBe(1);
  });
});
