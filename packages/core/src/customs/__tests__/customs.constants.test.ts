import { describe, expect, it } from 'vitest';
import { CustomsCountries, SchengenAirBorders } from '../customs.constants';

/** The ICAO prefix of each covered country's location indicators. */
const Prefixes: Readonly<Record<string, readonly string[]>> = {
  UA: ['UK'],
  PL: ['EP'],
  SK: ['LZ'],
  HU: ['LH'],
  RO: ['LR'],
  MD: ['LU'],
  GB: ['EG'],
  IE: ['EI'],
  FR: ['LF'],
  IT: ['LI'],
  // The Canary Islands are GC.
  ES: ['LE', 'GC'],
  AT: ['LO'],
  CZ: ['LK'],
};

describe('the shipped customs data', () => {
  it('lists each airport once, under its own country, with a source', () => {
    const idents = CustomsCountries.flatMap((country) => country.airports.map((a) => a.ident));
    expect(new Set(idents).size).toBe(idents.length);
    for (const country of CustomsCountries) {
      expect(country.sourceUrl).toMatch(/^https?:\/\//);
      expect(country.airports.length).toBeGreaterThan(0);
      const prefixes = Prefixes[country.country];
      expect(prefixes, country.country).toBeDefined();
      for (const airport of country.airports) {
        expect(airport.ident).toMatch(/^[A-Z]{4}$/);
        expect(
          prefixes?.some((prefix) => airport.ident.startsWith(prefix)),
          airport.ident,
        ).toBe(true);
      }
    }
  });

  it('dates every Schengen member', () => {
    for (const day of Object.values(SchengenAirBorders)) expect(day).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
