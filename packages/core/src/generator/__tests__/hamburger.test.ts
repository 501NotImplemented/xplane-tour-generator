import { describe, expect, it } from 'vitest';
import { BadgeLimit } from '../../badge/badge.constants';
import { AircraftClassId, RouteTopology } from '../generator.constants';
import type { GeneratorAirport } from '../generator-types';
import { hamburgerReachNm, hamburgerRequest } from '../hamburger';
import { generateRoutes } from '../route-generator';

function field(ident: string, latitude: number, longitude: number): GeneratorAirport {
  return {
    ident,
    name: `Field ${ident}`,
    latitude,
    longitude,
    kind: 'land',
    closed: false,
    isoCountry: 'UA',
    airportType: 'small_airport',
    scheduledService: false,
    installedScenery: false,
    military: false,
    runways: [{ lengthMeters: 2500, surface: 'asphalt' }],
  };
}

const pool: GeneratorAirport[] = [];
for (let row = 0; row < 12; row += 1) {
  for (let column = 0; column < 12; column += 1) {
    pool.push(field(`G${row}-${column}`, 47 + row * 0.5, 27 + column * 0.6));
  }
}

const base = { departure: 'g5-5', seed: 1, plannedAt: '2027-06-15T06:00:00.000Z' };

describe('$100 hamburger', () => {
  it('goes out to one field and back, a different field in each candidate', () => {
    const request = hamburgerRequest({ ...base, aircraftClass: AircraftClassId.lightPiston });
    expect(request).toMatchObject({
      topology: RouteTopology.radialLoop,
      departure: 'G5-5',
      stops: 1,
    });
    const result = generateRoutes(request, pool);
    expect(result.candidates.length).toBeGreaterThan(1);
    const fields = new Set<string>();
    for (const candidate of result.candidates) {
      expect(candidate.legs).toHaveLength(2);
      const [out, back] = candidate.legs;
      expect(out?.from).toBe('G5-5');
      expect(back?.to).toBe('G5-5');
      expect(out?.to).toBe(back?.from);
      expect(out?.distanceNm).toBeLessThanOrEqual(BadgeLimit.hamburgerNm);
      fields.add(out?.to ?? '');
    }
    expect(fields.size).toBe(result.candidates.length);
  });

  it('stays within the badge reach and the class leg', () => {
    expect(hamburgerReachNm(AircraftClassId.ultralight)).toBeLessThanOrEqual(
      BadgeLimit.hamburgerNm,
    );
    expect(hamburgerReachNm(AircraftClassId.jet)).toBe(BadgeLimit.hamburgerNm);
  });

  it('still finds a field for a class that usually flies long legs', () => {
    const request = hamburgerRequest({ ...base, aircraftClass: AircraftClassId.jet });
    expect(request.legMinNm).toBeLessThan(request.legMaxNm ?? 0);
    expect(generateRoutes(request, pool).candidates.length).toBeGreaterThan(0);
  });
});
