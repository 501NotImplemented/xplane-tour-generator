import { describe, expect, it } from 'vitest';

import { matchingCountries } from '../CountryCombobox';

const options = [
  { country: 'Austria', name: 'Австрія', count: 23 },
  { country: 'Australia', name: 'Австралія', count: 35 },
  { country: 'Ukraine', name: 'Україна', count: 40 },
];

describe('matchingCountries', () => {
  it('keeps the countries whose name holds the text', () => {
    expect(matchingCountries(options, 'авст').map((option) => option.country)).toEqual([
      'Austria',
      'Australia',
    ]);
  });

  it('lists them all when empty or when a country is chosen', () => {
    expect(matchingCountries(options, '')).toHaveLength(3);
    expect(matchingCountries(options, 'Україна')).toHaveLength(3);
  });
});
