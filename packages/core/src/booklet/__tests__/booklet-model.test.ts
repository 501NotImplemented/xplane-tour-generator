import { describe, expect, it } from 'vitest';
import { AircraftClassId, AircraftClasses } from '../../generator/generator.constants';
import type { RouteLeg } from '../../generator/generator-types';
import {
  ClassMisfit,
  DifficultyFactor,
  bestRunway,
  checklist,
  classFits,
  legDifficulty,
  legFactors,
} from '../booklet-model';

const light = AircraftClasses[AircraftClassId.lightPiston];

const leg = (distanceNm: number, alternates = 1): RouteLeg => ({
  from: 'EDFE',
  to: 'EDFM',
  distanceNm,
  courseTrue: 200,
  courseMagnetic: 197,
  variation: 3,
  departAt: '2027-06-15T07:00:00.000Z',
  arriveAt: '2027-06-15T07:40:00.000Z',
  minutes: 40,
  alternates: Array.from({ length: alternates }, () => ({
    ident: 'EDFZ',
    name: 'Mainz',
    latitude: 49.97,
    longitude: 8.15,
    distanceNm: 12,
    bearingTrue: 300,
    bearingMagnetic: 297,
    longestRunwayMeters: 1000,
  })),
});

const paved = {
  ident: 'EDFM',
  elevationFeet: 309,
  runways: [{ kind: 'land', name: '09/27', lengthMeters: 1066, surface: 'asphalt' }],
};
const grassStrip = {
  ident: 'XEDFS',
  elevationFeet: 3200,
  runways: [{ kind: 'land', name: '06/24', lengthMeters: 600, surface: 'grass' }],
};

describe('booklet model', () => {
  it('finds nothing hard on an easy leg', () => {
    const factors = legFactors(leg(60), paved, light);
    expect(factors).toEqual([]);
    expect(legDifficulty(factors)).toBe(1);
  });

  it('adds a point per factor', () => {
    const factors = legFactors(leg(140, 0), grassStrip, light);
    expect(factors).toEqual([
      DifficultyFactor.longLeg,
      DifficultyFactor.shortRunway,
      DifficultyFactor.unpavedRunway,
      DifficultyFactor.highField,
      DifficultyFactor.noAlternate,
    ]);
    expect(legDifficulty(factors)).toBe(5);
  });

  it('knows when a class cannot land', () => {
    const jet = AircraftClasses[AircraftClassId.jet];
    expect(bestRunway(paved, jet)).toBeUndefined();
    expect(legFactors(leg(300), paved, jet)).toContain(DifficultyFactor.noSuitableRunway);
  });

  it('weighs every class against the tour', () => {
    const fits = classFits([leg(60), leg(120)], [paved, grassStrip]);
    const fit = (id: string) => fits.find((entry) => entry.profile.id === id);
    expect(fit(AircraftClassId.lightPiston)?.misfits).toEqual([]);
    expect(fit(AircraftClassId.stol)?.misfits).toEqual([
      { misfit: ClassMisfit.legTooLong, idents: ['EDFE–EDFM'] },
    ]);
    expect(fit(AircraftClassId.jet)?.misfits.map((entry) => entry.misfit)).toEqual([
      ClassMisfit.legTooShort,
      ClassMisfit.noRunway,
    ]);
    expect(fit(AircraftClassId.jet)?.minutes).toBeLessThan(fit(AircraftClassId.stol)?.minutes ?? 0);
    expect(fit(AircraftClassId.ultralight)?.misfits).toEqual([
      { misfit: ClassMisfit.legTooLong, idents: ['EDFE–EDFM'] },
    ]);
    expect(fit(AircraftClassId.stol)?.minutes).toBeLessThan(
      fit(AircraftClassId.ultralight)?.minutes ?? 0,
    );
  });

  it('ticks the checklist from progress of the same airports only', () => {
    const lines = checklist({
      legs: [
        { ...leg(60), waypoints: [], rules: null, booklet: null },
        { ...leg(60), from: 'EDFM', to: 'EDFE', waypoints: [], rules: null, booklet: null },
      ],
      progress: {
        status: 'in-progress',
        completedLegs: [0],
        startedAt: null,
        completedAt: null,
        legs: [
          {
            index: 0,
            from: 'EDFE',
            to: 'EDFM',
            outcome: 'completed',
            evidence: 'recorded',
            diversionTo: null,
            flightId: null,
            at: '2027-06-15T08:00:00.000Z',
          },
          {
            index: 1,
            from: 'EDFM',
            to: 'EDXX',
            outcome: 'completed',
            evidence: 'recorded',
            diversionTo: null,
            flightId: null,
            at: '2027-06-15T09:00:00.000Z',
          },
        ],
      },
    } as never);
    expect(lines.map((line) => line.outcome)).toEqual(['completed', null]);
  });
});
