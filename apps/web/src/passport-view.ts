/**
 * The pilot's passport (plan, section 22.1, item 4, slice 4): how many
 * countries of each continent have a stamp, of how many there are.
 */
import { ContinentCountries, continentOf, type Continent } from './country-continents';

export interface ContinentTally {
  readonly continent: Continent;
  readonly stamped: number;
  readonly total: number;
}

/** The continents with a stamp, most stamps first. */
export function continentTally(stamps: readonly { readonly country: string }[]): ContinentTally[] {
  const counts = new Map<Continent, number>();
  for (const stamp of stamps) {
    const continent = continentOf(stamp.country);
    if (continent !== undefined) counts.set(continent, (counts.get(continent) ?? 0) + 1);
  }
  return [...counts]
    .map(([continent, stamped]) => ({
      continent,
      stamped,
      total: ContinentCountries[continent].length,
    }))
    .sort((a, b) => b.stamped - a.stamped || a.continent.localeCompare(b.continent));
}
