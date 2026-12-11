import { describe, expect, it } from 'vitest';
import {
  checkCustomsLeg,
  customsData,
  customsStopIndexes,
  CustomsStatus,
  inSchengen,
  isAirportOfEntry,
  needsCustoms,
  withCustomsStops,
} from '../customs';

const data = customsData([
  {
    country: 'UA',
    source: 'test',
    sourceUrl: 'https://example.org/ua',
    checkedOn: '2026-12-07',
    airports: [
      { ident: 'UKLL', name: 'Lviv' },
      { ident: 'UKLU', name: 'Uzhhorod' },
    ],
  },
  {
    country: 'PL',
    source: 'test',
    sourceUrl: 'https://example.org/pl',
    checkedOn: '2026-12-07',
    airports: [{ ident: 'EPRZ', name: 'Rzeszów' }],
  },
]);

const at = new Date('2027-05-01T08:00:00Z');
const airport = (ident: string, isoCountry: string, latitude: number, longitude: number) => ({
  ident,
  isoCountry,
  latitude,
  longitude,
});
const krosno = airport('EPKR', 'PL', 49.68, 21.75);
const rzeszow = airport('EPRZ', 'PL', 50.11, 22.02);
const lviv = airport('UKLL', 'UA', 49.81, 23.96);
const uzhhorod = airport('UKLU', 'UA', 48.63, 22.26);
const smallField = airport('UA-0001', 'UA', 49.52, 25.7);
const kosice = airport('LZKZ', 'SK', 48.66, 21.24);

describe('Schengen', () => {
  it('counts a member from the day its air borders opened', () => {
    expect(inSchengen('RO', new Date('2024-03-30T12:00:00Z'))).toBe(false);
    expect(inSchengen('RO', new Date('2024-03-31T12:00:00Z'))).toBe(true);
    expect(inSchengen('UA', at)).toBe(false);
    expect(inSchengen(null, at)).toBe(false);
  });

  it('needs customs between countries unless both are members', () => {
    expect(needsCustoms('PL', 'SK', at)).toBe(false);
    expect(needsCustoms('PL', 'UA', at)).toBe(true);
    expect(needsCustoms('UA', 'UA', at)).toBe(false);
    expect(needsCustoms('PL', 'RO', new Date('2024-01-01T00:00:00Z'))).toBe(true);
    expect(needsCustoms(null, 'UA', at)).toBe(false);
  });
});

describe('checkCustomsLeg', () => {
  it('passes a leg between two airports of entry and names the ones that are not', () => {
    expect(checkCustomsLeg(rzeszow, lviv, at, data).status).toBe(CustomsStatus.ok);
    expect(checkCustomsLeg(krosno, smallField, at, data)).toEqual({
      status: CustomsStatus.missing,
      missing: ['EPKR', 'UA-0001'],
      notCovered: [],
    });
    expect(checkCustomsLeg(krosno, kosice, at, data).status).toBe(CustomsStatus.none);
  });

  it('says a country without a list is not covered', () => {
    expect(checkCustomsLeg(kosice, uzhhorod, at, data)).toEqual({
      status: CustomsStatus.notCovered,
      missing: [],
      notCovered: ['SK'],
    });
  });
});

describe('withCustomsStops', () => {
  const pool = [krosno, rzeszow, lviv, uzhhorod, smallField, kosice];

  it('puts in an airport of entry on each side of the border', () => {
    const result = withCustomsStops([krosno, smallField], pool, at, data);
    expect(result.airports.map((stop) => stop.ident)).toEqual(['EPKR', 'EPRZ', 'UKLL', 'UA-0001']);
    expect(result.inserted).toEqual(['EPRZ', 'UKLL']);
  });

  it('leaves a route that already clears customs alone', () => {
    const result = withCustomsStops([rzeszow, lviv, smallField], pool, at, data);
    expect(result.inserted).toEqual([]);
  });

  it('enters where an exit has no airport of entry in the pool', () => {
    const result = withCustomsStops([krosno, smallField], [krosno, lviv, smallField], at, data);
    expect(result.airports.map((stop) => stop.ident)).toEqual(['EPKR', 'UKLL', 'UA-0001']);
  });

  it('clears only the covered side of a leg from a country without a list', () => {
    const result = withCustomsStops([kosice, smallField], pool, at, data);
    expect(result.airports.map((stop) => stop.ident)).toEqual(['LZKZ', 'UKLU', 'UA-0001']);
  });
});

describe('customsStopIndexes', () => {
  it('marks the stops that are there for customs', () => {
    expect(customsStopIndexes([krosno, rzeszow, lviv, smallField], at, data)).toEqual([1, 2]);
    expect(customsStopIndexes([rzeszow, lviv, smallField], at, data)).toEqual([1]);
  });
});

describe('the shipped lists', () => {
  it('cover a Channel crossing: the UK is outside Schengen, France inside', () => {
    const at = new Date('2027-06-15T10:00:00Z');
    expect(needsCustoms('GB', 'FR', at)).toBe(true);
    expect(isAirportOfEntry('EGKA')).toBe(true);
    expect(isAirportOfEntry('LFAT')).toBe(true);
    // Isle of Man is a Crown Dependency, not the UK: left out of the UK's list.
    expect(isAirportOfEntry('EGNS')).toBe(false);
  });
});
