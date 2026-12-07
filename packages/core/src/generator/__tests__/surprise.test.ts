import { describe, expect, it } from 'vitest';
import { AircraftClassId, RouteTopology } from '../generator.constants';
import { GeneratorProblem, type GeneratorAirport } from '../generator-types';
import { generateRoutes } from '../route-generator';
import { surpriseRoutes, type SurpriseRequest } from '../surprise';

function field(
  ident: string,
  latitude: number,
  longitude: number,
  country = 'UA',
): GeneratorAirport {
  return {
    ident,
    name: `Field ${ident}`,
    latitude,
    longitude,
    kind: 'land',
    closed: false,
    isoCountry: country,
    airportType: 'small_airport',
    scheduledService: false,
    installedScenery: false,
    military: false,
    runways: [{ lengthMeters: 900, surface: 'grass' }],
  };
}

const pool: GeneratorAirport[] = [];
for (let row = 0; row < 12; row += 1) {
  for (let column = 0; column < 12; column += 1) {
    pool.push(
      field(`G${row}-${column}`, 47 + row * 0.5, 27 + column * 0.6, column < 6 ? 'UA' : 'MD'),
    );
  }
}

const input: SurpriseRequest = {
  aircraftClass: AircraftClassId.lightPiston,
  seed: 1,
  plannedAt: '2027-06-15T06:00:00.000Z',
};

describe('Surprise Me', () => {
  it('draws a complete request that makes the same routes again', () => {
    const result = surpriseRoutes(input, pool);
    expect(result.candidates.length).toBeGreaterThan(0);
    expect(Object.values(RouteTopology)).toContain(result.request.topology);
    expect(pool.some((airport) => airport.ident === result.request.departure)).toBe(true);
    // The request it returns is what save_tour gets: the same routes come out.
    expect(generateRoutes(result.request, pool).candidates).toEqual(result.candidates);
    expect(surpriseRoutes(input, pool)).toEqual(result);
  });

  it('draws every shape over a few seeds', () => {
    const shapes = new Set<string>();
    for (let seed = 0; seed < 12; seed += 1) {
      const result = surpriseRoutes({ ...input, seed }, pool);
      expect(result.candidates.length).toBeGreaterThan(0);
      shapes.add(result.request.topology);
      if (result.request.topology === RouteTopology.pointToPoint) {
        expect(result.request.destination).toBeDefined();
      }
    }
    expect(shapes).toEqual(new Set(Object.values(RouteTopology)));
  });

  it('keeps to the base and countries it is given', () => {
    for (let seed = 0; seed < 10; seed += 1) {
      const result = surpriseRoutes({ ...input, seed, departure: 'g6-2', countries: ['UA'] }, pool);
      expect(result.request.departure).toBe('G6-2');
      for (const candidate of result.candidates) {
        for (const airport of candidate.airports) expect(airport.isoCountry).toBe('UA');
      }
    }
  });

  it('says why when nothing can be drawn', () => {
    expect(surpriseRoutes({ ...input, departure: 'NOPE' }, pool).problem).toBe(
      GeneratorProblem.unknownDeparture,
    );
    expect(surpriseRoutes({ ...input, countries: ['PL'] }, pool).problem).toBe(
      GeneratorProblem.noRoute,
    );
  });
});

describe('Surprise Me clearing customs', () => {
  it('passes the choice on to the request, and leaves it out when off', () => {
    expect(surpriseRoutes({ ...input, clearCustoms: true }, pool).request.clearCustoms).toBe(true);
    expect(surpriseRoutes(input, pool).request.clearCustoms).toBeUndefined();
  });
});
