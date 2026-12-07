import { describe, expect, it } from 'vitest';
import { fitsAircraft, usableRunwayMeters } from '../airport-suitability';
import { AircraftClassId, AircraftClasses } from '../generator.constants';
import type { GeneratorAirport, GeneratorRunway } from '../generator-types';

function airport(kind: string, runways: GeneratorRunway[]): GeneratorAirport {
  return {
    ident: 'ZZ1',
    name: 'Test',
    latitude: 61,
    longitude: -150,
    kind,
    closed: false,
    isoCountry: 'US',
    airportType: null,
    scheduledService: false,
    installedScenery: false,
    military: false,
    runways,
  };
}

const lake = airport('seaplane-base', [
  { lengthMeters: 1400, surface: 'water', kind: 'water' },
  { lengthMeters: 700, surface: 'gravel', kind: 'land' },
]);
const pad = airport('heliport', [{ lengthMeters: 15, surface: 'concrete', kind: 'helipad' }]);
const strip = airport('land', [{ lengthMeters: 900, surface: 'grass' }]);

describe('which airports an aircraft class can use', () => {
  it('lands a seaplane on water only', () => {
    const seaplane = AircraftClasses[AircraftClassId.seaplane];
    expect(usableRunwayMeters(lake, seaplane)).toBe(1400);
    expect(fitsAircraft(lake, seaplane)).toBe(true);
    expect(fitsAircraft(strip, seaplane)).toBe(false);
    expect(fitsAircraft(pad, seaplane)).toBe(false);
  });

  it('lands a helicopter on a helipad or any runway, never on water', () => {
    const helicopter = AircraftClasses[AircraftClassId.helicopter];
    expect(fitsAircraft(pad, helicopter)).toBe(true);
    expect(fitsAircraft(strip, helicopter)).toBe(true);
    expect(usableRunwayMeters(lake, helicopter)).toBe(700);
  });

  it('keeps a land class on land runways: a runway without a kind is a land one', () => {
    const piston = AircraftClasses[AircraftClassId.lightPiston];
    expect(fitsAircraft(strip, piston)).toBe(true);
    expect(usableRunwayMeters(lake, piston)).toBe(700);
    expect(fitsAircraft(pad, piston)).toBe(false);
  });
});
