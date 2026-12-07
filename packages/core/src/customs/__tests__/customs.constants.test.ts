import { describe, expect, it } from 'vitest';
import { CustomsCountries, SchengenAirBorders } from '../customs.constants';

/** The ICAO prefix of each covered country's location indicators. */
const Prefixes: Readonly<Record<string, string>> = {
  UA: 'UK',
  PL: 'EP',
  SK: 'LZ',
  HU: 'LH',
  RO: 'LR',
  MD: 'LU',
};

describe('the shipped customs data', () => {
  it('lists each airport once, under its own country, with a source', () => {
    const idents = CustomsCountries.flatMap((country) => country.airports.map((a) => a.ident));
    expect(new Set(idents).size).toBe(idents.length);
    for (const country of CustomsCountries) {
      expect(country.sourceUrl).toMatch(/^https?:\/\//);
      expect(country.airports.length).toBeGreaterThan(0);
      const prefix = Prefixes[country.country];
      expect(prefix, country.country).toBeDefined();
      for (const airport of country.airports) {
        expect(airport.ident).toMatch(/^[A-Z]{4}$/);
        expect(airport.ident.startsWith(prefix ?? '')).toBe(true);
      }
    }
  });

  it('dates every Schengen member', () => {
    for (const day of Object.values(SchengenAirBorders)) expect(day).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
