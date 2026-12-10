import { describe, expect, it } from 'vitest';
import { AircraftClassId, AircraftClasses } from '../../generator/generator.constants';
import type { GeneratorAirport } from '../../generator/generator-types';
import {
  RouteGap,
  airlineFacts,
  airlineHubs,
  airlinePairs,
  airlineRoutes,
  routeFleetClass,
  parseRouteList,
  parseVrsAirlines,
  parseVrsRoutes,
  vrsRoutePaths,
} from '../airline-network';

const routesCsv = [
  `${String.fromCharCode(0xfeff)}Callsign,Code,Number,AirlineCode,AirportCodes`,
  'LOT1,LOT,1,LOT,EPWA-KORD',
  'LOT2,LOT,2,LOT,KORD-EPWA',
  'LOT3,LOT,3,LOT,EPWA-EPKK-EPGD',
  'LOT4,LOT,4,LOT,epwa-EPRZ',
  'LOT5,LOT,5,LOT,EPWA-EPWR',
  'LOT6,LOT,6,LOT,EPWA-LKPR',
  'LOT7,LOT,7,LOT,CYHM-KJFK',
  'LOT8,LOT,8,LOT,EPWA',
  '',
].join('\r\n');

function airport(
  ident: string,
  latitude: number,
  longitude: number,
  metres = 2500,
): GeneratorAirport {
  return {
    ident,
    name: ident,
    latitude,
    longitude,
    kind: 'land',
    closed: false,
    isoCountry: 'PL',
    airportType: 'large_airport',
    scheduledService: true,
    installedScenery: false,
    military: false,
    runways: [{ lengthMeters: metres, surface: 'asphalt' }],
  };
}

const airports = new Map(
  [
    airport('EPWA', 52.17, 20.97),
    airport('EPKK', 50.08, 19.78),
    airport('EPGD', 54.38, 18.47),
    airport('EPRZ', 50.11, 22.02),
    airport('EPWR', 51.1, 16.89, 600),
    airport('KORD', 41.98, -87.9),
    airport('CYHM', 43.17, -79.93),
    airport('KJFK', 40.64, -73.78),
  ].map((entry) => [entry.ident, entry]),
);

describe('airline networks from VRS standing-data', () => {
  it('reads airlines and flights, upper-casing airports and skipping one-airport rows', () => {
    expect(
      parseVrsAirlines(
        'Code,Name,ICAO,IATA,PositioningFlightPattern\nLOT,LOT Polish Airlines,LOT,LO,\n',
      ),
    ).toEqual([{ code: 'LOT', name: 'LOT Polish Airlines', icao: 'LOT', iata: 'LO' }]);
    const flights = parseVrsRoutes(routesCsv);
    expect(flights).toHaveLength(7);
    expect(flights.find((flight) => flight.callsign === 'LOT4')?.airports).toEqual([
      'EPWA',
      'EPRZ',
    ]);
  });

  it('counts a route once in either direction, and each leg of a multi-stop flight', () => {
    const pairs = airlinePairs(parseVrsRoutes(routesCsv));
    expect(pairs.find((pair) => pair.from === 'EPWA' && pair.to === 'KORD')?.flights).toEqual([
      'LOT1',
      'LOT2',
    ]);
    expect(pairs.map((pair) => `${pair.from}-${pair.to}`)).toContain('EPGD-EPKK');
    expect(pairs).toHaveLength(7);
  });

  it('finds the hubs and keeps only routes through them when asked', () => {
    const pairs = airlinePairs(parseVrsRoutes(routesCsv));
    const hubs = airlineHubs(pairs);
    expect(hubs).toEqual(['EPWA']);
    const routes = airlineRoutes(pairs, {
      airport: (ident) => airports.get(ident),
      aircraft: AircraftClasses[AircraftClassId.jet],
      hubs,
      hubsOnly: true,
    });
    expect(routes.every((route) => route.viaHub)).toBe(true);
    expect(routes.map((route) => `${route.from}-${route.to}`)).not.toContain('CYHM-KJFK');
    const all = airlineRoutes(pairs, {
      airport: (ident) => airports.get(ident),
      aircraft: AircraftClasses[AircraftClassId.jet],
      hubs,
      hubsOnly: false,
    });
    expect(all).toHaveLength(pairs.length);
  });

  it('says why the class cannot fly a route', () => {
    const pairs = airlinePairs(parseVrsRoutes(routesCsv));
    const routes = airlineRoutes(pairs, {
      airport: (ident) => airports.get(ident),
      aircraft: AircraftClasses[AircraftClassId.regionalTurboprop],
      hubs: ['EPWA'],
      hubsOnly: true,
    });
    const gap = (to: string) => routes.find((route) => route.to === to || route.from === to)?.gap;
    expect(gap('LKPR')).toBe(RouteGap.unknownAirport);
    expect(gap('EPWR')).toBe(RouteGap.unsuitable);
    expect(gap('KORD')).toBe(RouteGap.tooLong);
    expect(gap('EPRZ')).toBeNull();
  });

  it('names the files of an airline', () => {
    expect(vrsRoutePaths('LOT').all).toBe('routes/schema-01/L/LOT-all.csv');
    expect(vrsRoutePaths('AAL').split[3]).toBe('routes/schema-01/A/AAL-3.csv');
  });
});

describe("the pilot's own route list", () => {
  it('reads pairs and multi-stop lines, skipping a header and notes', () => {
    const list = parseRouteList(
      [
        'From,To',
        'epwa,EPKK',
        'EPWA - EPGD - EPRZ',
        '# summer',
        '',
        'EPWA → LKPR',
        'nonsense',
      ].join('\n'),
    );
    expect(list.routes).toEqual([
      ['EPWA', 'EPKK'],
      ['EPWA', 'EPGD'],
      ['EPGD', 'EPRZ'],
      ['EPWA', 'LKPR'],
    ]);
    expect(list.skippedLines).toEqual([1, 7]);
  });
});

describe('airlineFacts', () => {
  it('gives the busiest airport as the base and counts the routes', () => {
    expect(airlineFacts(parseVrsRoutes(routesCsv))).toEqual({ base: 'EPWA', routes: 7 });
  });

  it('has no base without routes', () => {
    expect(airlineFacts([])).toEqual({ base: undefined, routes: 0 });
  });
});

describe('parseVrsAirlines', () => {
  it('keeps a quoted name with a comma whole', () => {
    expect(
      parseVrsAirlines(
        [
          'Code,Name,ICAO,IATA',
          'EVY,"34 Squadron, RAAF",EVY,',
          'LOT,LOT Polish Airlines,LOT,LO',
        ].join('\n'),
      ),
    ).toEqual([
      { code: 'EVY', name: '34 Squadron, RAAF', icao: 'EVY', iata: '' },
      { code: 'LOT', name: 'LOT Polish Airlines', icao: 'LOT', iata: 'LO' },
    ]);
  });
});

describe('routeFleetClass', () => {
  const at = (ident: string) => airports.get(ident);

  it('gives an airliner route a jet, a short one a regional turboprop', () => {
    const london = airport('EGLL', 51.47, -0.45, 3900);
    expect(routeFleetClass(at('EPWA'), london)).toBe(AircraftClassId.jet);
    expect(routeFleetClass(at('EPWA'), at('EPKK'))).toBe(AircraftClassId.regionalTurboprop);
  });

  it('takes a smaller aircraft where the runway is short', () => {
    const strip = airport('EPXX', 52.4, 21.3, 700);
    expect(routeFleetClass(at('EPWA'), strip)).toBe(AircraftClassId.lightPiston);
  });

  it('flies what the airline flew on it, when the types are known', () => {
    expect(routeFleetClass(at('EPWA'), at('EPKK'), ['320'])).toBe(AircraftClassId.jet);
    // Over 200 NM a jet by length; the airline flew an ATR.
    expect(routeFleetClass(at('EPGD'), at('EPKK'))).toBe(AircraftClassId.jet);
    expect(routeFleetClass(at('EPGD'), at('EPKK'), ['AT7'])).toBe(
      AircraftClassId.regionalTurboprop,
    );
    // A type that cannot use the runway: the class by leg length and runway.
    const strip = airport('EPXX', 52.4, 21.3, 700);
    expect(routeFleetClass(at('EPWA'), strip, ['320'])).toBe(AircraftClassId.lightPiston);
  });

  it('flies long-haul with a jet, past its usual longest leg', () => {
    expect(routeFleetClass(at('EPWA'), at('KJFK'), ['788'])).toBe(AircraftClassId.jet);
    expect(routeFleetClass(at('EPWA'), at('KJFK'))).toBe(AircraftClassId.jet);
  });

  it('has none for an airport not in the database', () => {
    expect(routeFleetClass(at('EPWA'), undefined)).toBeNull();
  });
});
