import { describe, expect, it } from 'vitest';
import { Continent, ContinentCountries } from '../country-continents';
import { continentTally } from '../passport-view';

describe('continentTally', () => {
  it('counts the stamped countries of each continent, most first', () => {
    expect(
      continentTally([{ country: 'UA' }, { country: 'PL' }, { country: 'US' }, { country: 'Q1' }]),
    ).toEqual([
      {
        continent: Continent.europe,
        stamped: 2,
        total: ContinentCountries[Continent.europe].length,
      },
      {
        continent: Continent.northAmerica,
        stamped: 1,
        total: ContinentCountries[Continent.northAmerica].length,
      },
    ]);
  });
});
