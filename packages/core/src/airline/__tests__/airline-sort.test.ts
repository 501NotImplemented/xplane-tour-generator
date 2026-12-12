import { describe, expect, it } from 'vitest';
import { AirlineSort, shownAirlineCode, sortAirlines } from '../airline-sort';

const airlines = [
  {
    code: 'RYR',
    icao: 'RYR',
    iata: 'FR',
    name: 'Ryanair',
    country: 'Ireland',
    base: 'EGSS',
    routes: 2650,
  },
  { code: 'Z001', icao: '', iata: '', name: 'American Eagle', base: 'KDFW', routes: 646 },
  {
    code: 'AUI',
    icao: 'AUI',
    iata: 'PS',
    name: 'Ukraine International',
    country: 'Ukraine',
    routes: 169,
  },
  { code: 'W6', icao: '', iata: 'W6', name: 'Wizz Air', country: 'Hungary' },
];
const names = (list: readonly { name: string }[]) => list.map((airline) => airline.name);

describe('sortAirlines', () => {
  it('keeps the list as it is unsorted', () => {
    expect(names(sortAirlines(airlines, AirlineSort.none, false, 'en'))).toEqual(names(airlines));
  });

  it('sorts by the shown code, airlines with none last', () => {
    expect(names(sortAirlines(airlines, AirlineSort.code, false, 'en'))).toEqual([
      'Ukraine International',
      'Ryanair',
      'Wizz Air',
      'American Eagle',
    ]);
  });

  it('sorts countries by their name in the language, the missing last either way', () => {
    // Ірландія, Угорщина, Україна in the Ukrainian alphabet.
    expect(names(sortAirlines(airlines, AirlineSort.country, false, 'uk'))).toEqual([
      'Ryanair',
      'Wizz Air',
      'Ukraine International',
      'American Eagle',
    ]);
    expect(names(sortAirlines(airlines, AirlineSort.country, true, 'uk')).at(-1)).toBe(
      'American Eagle',
    );
  });

  it('sorts routes most first when descending, the airline with none last', () => {
    expect(names(sortAirlines(airlines, AirlineSort.routes, true, 'en'))).toEqual([
      'Ryanair',
      'American Eagle',
      'Ukraine International',
      'Wizz Air',
    ]);
  });

  it('shows the ICAO code, else the IATA one', () => {
    expect(shownAirlineCode({ icao: 'RYR', iata: 'FR' })).toBe('RYR');
    expect(shownAirlineCode({ icao: '', iata: 'W6' })).toBe('W6');
    expect(shownAirlineCode({ icao: '', iata: '' })).toBe('');
  });
});
