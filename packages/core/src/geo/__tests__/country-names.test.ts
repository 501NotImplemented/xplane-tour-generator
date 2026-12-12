import { describe, expect, it } from 'vitest';
import {
  countryCodeOfName,
  englishCountryName,
  localCountryName,
  normalCountryName,
} from '../country-names';

describe('country names', () => {
  it('normalises case, accents, "&" and "St."', () => {
    expect(normalCountryName('Côte d’Ivoire')).toBe('cote d ivoire');
    expect(normalCountryName('St. Kitts & Nevis')).toBe('saint kitts and nevis');
  });

  it('finds the ISO code however the data spells the country', () => {
    expect(countryCodeOfName('Ukraine')).toBe('UA');
    expect(countryCodeOfName('UNited Kingdom')).toBe('GB');
    expect(countryCodeOfName('Russian Federation')).toBe('RU');
    expect(countryCodeOfName('Russia]]')).toBe('RU');
    expect(countryCodeOfName('Congo (Kinshasa)')).toBe('CD');
    expect(countryCodeOfName('Saint Kitts and Nevis')).toBe('KN');
    expect(countryCodeOfName('AIRPAC')).toBeUndefined();
  });

  it('names a country in the UI language, else keeps the name', () => {
    expect(localCountryName('Ukraine', 'uk')).toBe('Україна');
    expect(localCountryName('Germany', 'uk')).toBe('Німеччина');
    expect(localCountryName('Netherlands Antilles', 'uk')).toBe('Netherlands Antilles');
  });

  it('gives one English name to the spellings of a country', () => {
    expect(englishCountryName('Russian Federation')).toBe(englishCountryName('Russia'));
    expect(englishCountryName('Netherland')).toBe('Netherlands');
  });
});
