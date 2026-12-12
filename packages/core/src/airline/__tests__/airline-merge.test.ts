import { describe, expect, it } from 'vitest';

import { flightAirlineCode, mergeAirlineLists, sameAirlineName } from '../airline-merge';

const airline = (code: string, name: string, icao: string, iata: string, more = {}) => ({
  code,
  name,
  icao,
  iata,
  ...more,
});

describe('sameAirlineName', () => {
  it('agrees on a word besides the common ones', () => {
    expect(sameAirlineName('Ukraine International Airlines', 'Ukraine Intl')).toBe(true);
    expect(sameAirlineName('Air Berlin', 'Air France')).toBe(false);
    expect(sameAirlineName('Malév Hungarian Airlines', 'Malev')).toBe(true);
  });
});

describe('mergeAirlineLists', () => {
  it('joins the sources by ICAO and keeps each code', () => {
    const [row, ...rest] = mergeAirlineLists({
      current: [airline('AUI', 'Ukraine International', 'AUI', 'PS', { country: 'Ukraine' })],
      schedules: [airline('AUI', 'UIA', 'AUI', 'PS', { base: 'UKBB', routes: 40 })],
      historic: [airline('PS', 'Ukraine International Airlines', 'AUI', 'PS', { routes: 90 })],
    });
    expect(rest).toEqual([]);
    expect(row).toMatchObject({
      name: 'Ukraine International',
      sources: { current: 'AUI', schedules: 'AUI', historic: 'PS' },
      country: 'Ukraine',
      base: 'UKBB',
      routes: 40,
    });
  });

  it('keeps an airline gone since 2014 apart when its code went to another', () => {
    const rows = mergeAirlineLists({
      current: [airline('BER', 'Berniq Airways', 'BER', '')],
      historic: [airline('AB', 'Air Berlin', 'BER', 'AB', { routes: 300, base: 'EDDT' })],
    });
    expect(rows).toHaveLength(2);
    expect(rows[1]).toMatchObject({
      name: 'Air Berlin',
      sources: { historic: 'AB' },
      base: 'EDDT',
      factsOf2014: true,
    });
  });

  it('joins airlines without a code by exactly the name only', () => {
    const rows = mergeAirlineLists({
      current: [airline('EGF', 'American Eagle', 'EGF', 'MQ')],
      schedules: [airline('X1', 'american eagle', '', ''), airline('X2', 'Eagle Air', '', '')],
    });
    expect(rows).toHaveLength(2);
    expect(rows[0]?.sources).toEqual({ current: 'EGF', schedules: 'X1' });
  });

  it('joins by IATA when there is no ICAO', () => {
    const rows = mergeAirlineLists({
      current: [airline('7W', 'Wind Rose', '', '7W')],
      historic: [airline('7W', 'Wind Rose Aviation', '', '7W')],
    });
    expect(rows).toHaveLength(1);
  });
});

describe('flightAirlineCode', () => {
  it('reads the ICAO or IATA code a flight number begins with', () => {
    expect(flightAirlineCode('PS 101')).toBe('PS');
    expect(flightAirlineCode('ps101')).toBe('PS');
    expect(flightAirlineCode('AUI101')).toBe('AUI');
    expect(flightAirlineCode('S7 2501')).toBe('S7');
    expect(flightAirlineCode('7W 131')).toBe('7W');
    expect(flightAirlineCode('12 345')).toBeUndefined();
    expect(flightAirlineCode('Рейс 5')).toBeUndefined();
  });
});

describe('mergeAirlineLists with boards', () => {
  it('joins the boards to airlines already listed, by IATA or ICAO', () => {
    const rows = mergeAirlineLists({
      current: [airline('AUI', 'Ukraine International', 'AUI', 'PS')],
      boards: [
        { code: 'PS', routes: 5 },
        { code: 'ZZ', routes: 2 },
      ],
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]?.sources).toEqual({ current: 'AUI', board: 'PS' });
  });
});
