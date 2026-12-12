import { describe, expect, it } from 'vitest';
import { airlineFacts, airlinePairs } from '../airline-network';
import { AirlineRouteAdditions, addedAirlineFlights } from '../airline-route-additions';

describe('added airline routes', () => {
  it('gives Lviv Airlines its routes from Lviv, with Lviv as its base', () => {
    const flights = addedAirlineFlights('ukw');
    expect(flights.length).toBe(AirlineRouteAdditions[0]?.routes.length);
    const pairs = airlinePairs(flights);
    expect(pairs.some((pair) => pair.from === 'LIRN' && pair.to === 'UKLL')).toBe(true);
    // A multi-stop charter gives each of its legs.
    expect(pairs.some((pair) => pair.from === 'LIPE' && pair.to === 'LIRN')).toBe(true);
    expect(airlineFacts(flights).base).toBe('UKLL');
  });

  it('adds nothing to other airlines', () => {
    expect(addedAirlineFlights('AUI')).toEqual([]);
  });

  it('names its source and airports as ICAO idents', () => {
    for (const addition of AirlineRouteAdditions) {
      expect(addition.source.url).toMatch(/^https:\/\//u);
      for (const route of addition.routes) {
        expect(route.length).toBeGreaterThanOrEqual(2);
        for (const ident of route) expect(ident).toMatch(/^[A-Z]{4}$/u);
      }
    }
  });
});
