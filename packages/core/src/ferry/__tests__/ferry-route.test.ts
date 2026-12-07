import { describe, expect, it } from 'vitest';
import {
  FuelUnit,
  PerformanceSource,
  type AircraftPerformance,
} from '../../aircraft/aircraft-performance';
import { customsData } from '../../customs/customs';
import { AircraftClassId, AircraftClasses } from '../../generator/generator.constants';
import type { GeneratorAirport } from '../../generator/generator-types';
import {
  FerryError,
  FerryWarning,
  StopClass,
  StopPurpose,
  ferryRangeNm,
  planFerry,
} from '../ferry-route';

function airport(
  ident: string,
  latitude: number,
  longitude: number,
  isoCountry: string,
  airportType = 'medium_airport',
  surface = 'asphalt',
): GeneratorAirport {
  return {
    ident,
    name: ident,
    latitude,
    longitude,
    kind: 'land',
    closed: false,
    isoCountry,
    airportType,
    scheduledService: false,
    installedScenery: false,
    military: false,
    runways: [{ lengthMeters: 1500, surface }],
  };
}

// The North Atlantic ferry route of light twins: Scotland, Iceland, Greenland, Labrador.
const wick = airport('EGPC', 58.459, -3.093, 'GB');
const kirkwall = airport('EGPA', 58.958, -2.905, 'GB');
const reykjavik = airport('BIRK', 64.13, -21.941, 'IS');
const keflavik = airport('BIKF', 63.985, -22.605, 'IS', 'large_airport');
const narsarsuaq = airport('BGBW', 61.161, -45.426, 'GL');
const gooseBay = airport('CYYR', 53.319, -60.426, 'CA');
const churchillFalls = airport('CZUM', 53.562, -64.106, 'CA');
const faroeGrass = airport('EKVG', 62.064, -7.277, 'FO', 'small_airport', 'grass');
const pool = [
  wick,
  kirkwall,
  reykjavik,
  keflavik,
  narsarsuaq,
  gooseBay,
  churchillFalls,
  faroeGrass,
];

// A light twin with ferry tanks: 900 lb usable, 190 kt at 180 lb/h.
const twin: AircraftPerformance = {
  name: 'Baron',
  aircraftType: 'BE58',
  source: PerformanceSource.manual,
  fileName: null,
  fuelUnit: FuelUnit.pounds,
  jetFuel: false,
  usableFuel: 900,
  taxiFuel: 20,
  cruise: { speedKts: 190, fuelFlowPerHour: 180 },
  climb: { speedKts: null, fuelFlowPerHour: null, verticalSpeedFpm: null },
  descent: { speedKts: null, fuelFlowPerHour: null, verticalSpeedFpm: null },
  minRunwayFeet: null,
};
const aircraft = AircraftClasses[AircraftClassId.lightPiston];
const noLists = { customs: customsData([]), at: new Date('2026-06-01T08:00:00Z') };

describe('ferry range', () => {
  it('keeps taxi, the contingency share and the final reserve', () => {
    // (880 / 180 - 0.75) / 1.1 = 3.76 h at 190 kt.
    expect(
      ferryRangeNm({ usable: 900, taxi: 20, speedKts: 190, flowPerHour: 180 }, 45, 10),
    ).toBeCloseTo(714.6, 0);
    expect(ferryRangeNm({ usable: 100, taxi: 0, speedKts: 190, flowPerHour: 180 }, 45, 10)).toBe(0);
  });
});

describe('ferry route', () => {
  it('crosses the North Atlantic in legs within range plus reserve', () => {
    const plan = planFerry(wick, gooseBay, pool, twin, aircraft, noLists);
    expect(plan.legs.map((leg) => `${leg.from}-${leg.to}`)).toEqual([
      'EGPC-BIKF',
      'BIKF-BGBW',
      'BGBW-CYYR',
    ]);
    for (const leg of plan.legs) {
      expect(leg.distanceNm).toBeLessThanOrEqual(plan.rangeNm);
      expect(leg.requiredFuel).toBeLessThanOrEqual(900);
      expect(leg.landingFuel).toBeGreaterThanOrEqual(leg.reserveFuel);
    }
    expect(plan.stops.map((stop) => stop.ident)).toEqual(['BIKF', 'BGBW']);
    expect(plan.stops.every((stop) => !stop.fuelVerified)).toBe(true);
    expect(plan.stops[0]?.purposes).toContain(StopPurpose.customs);
  });

  it('gives alternates within the reserve and warns where there are none', () => {
    const plan = planFerry(wick, gooseBay, pool, twin, aircraft, noLists);
    expect(plan.legs[0]?.alternates.map((alternate) => alternate.ident)).toEqual(['BIRK']);
    expect(plan.legs[2]?.alternates.map((alternate) => alternate.ident)).toEqual(['CZUM']);
    expect(plan.warnings).toContainEqual({ code: FerryWarning.noAlternate, ident: 'BGBW' });
    expect(plan.warnings).toContainEqual({ code: FerryWarning.customsNotCovered, ident: 'GB' });
    const keys = plan.warnings.map((warning) => `${warning.code}:${warning.ident}`);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('prefers paved, controlled stops and falls back to any airport', () => {
    const plan = planFerry(wick, gooseBay, pool, twin, aircraft, noLists);
    expect(plan.stops.every((stop) => stop.stopClass === StopClass.preferred)).toBe(true);
    // Only the Faroe grass strip bridges a 400 NM range from Kirkwall to Reykjavik.
    const short = { ...twin, usableFuel: 600 };
    const faroes = planFerry(kirkwall, reykjavik, pool, short, aircraft, noLists);
    expect(faroes.stops.map((stop) => [stop.ident, stop.stopClass])).toEqual([
      ['EKVG', StopClass.other],
    ]);
    expect(faroes.warnings).toContainEqual({ code: FerryWarning.otherStop, ident: 'EKVG' });
  });

  it('stops overnight when the day’s flying hours run out', () => {
    const plan = planFerry(wick, gooseBay, pool, twin, aircraft, { ...noLists, crewDayHours: 7 });
    expect(plan.legs.map((leg) => leg.day)).toEqual([1, 1, 2]);
    expect(plan.days).toBe(2);
    expect(plan.stops[1]?.purposes).toContain(StopPurpose.overnight);
  });

  it('says what is missing or impossible instead of guessing', () => {
    const noFlow = { ...twin, cruise: { speedKts: 190, fuelFlowPerHour: null } };
    expect(() => planFerry(wick, gooseBay, pool, noFlow, aircraft, noLists)).toThrow(FerryError);
    try {
      planFerry(wick, gooseBay, pool, noFlow, aircraft, noLists);
    } catch (error) {
      expect((error as FerryError).missing).toEqual(['cruiseFuelFlow']);
    }
    const tiny = { ...twin, usableFuel: 300 };
    expect(() => planFerry(wick, gooseBay, pool, tiny, aircraft, noLists)).toThrow(/No way/);
  });
});
