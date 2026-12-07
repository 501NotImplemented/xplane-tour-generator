import { describe, expect, it } from 'vitest';
import { AircraftClassId, LengthUnit } from '@xtour/core';
import type { TFunction } from 'i18next';
import { aircraftClassGroups, aircraftClassSummary } from '../aircraft-class-view';

// The key with its values, so the test sees what was asked for.
const t = ((key: string, values?: Record<string, unknown>) =>
  values === undefined ? key : `${key}${JSON.stringify(values)}`) as unknown as TFunction;

describe('aircraftClassGroups', () => {
  it('puts every class once, VFR classes first and IFR ones apart', () => {
    const [visual, instrument] = aircraftClassGroups(t);
    const ids = [...(visual?.options ?? []), ...(instrument?.options ?? [])].map(
      (option) => option.id,
    );
    expect(new Set(ids)).toEqual(new Set(Object.values(AircraftClassId)));
    expect(instrument?.options.map((option) => option.id)).toEqual([
      AircraftClassId.regionalTurboprop,
      AircraftClassId.jet,
    ]);
  });
});

describe('aircraftClassSummary', () => {
  it("reads the class's legs, runway, speed and rules from its parameters", () => {
    const summary = aircraftClassSummary(AircraftClassId.lightPiston, LengthUnit.meters, t);
    expect(summary).toContain('"min":40');
    expect(summary).toContain('"max":150');
    expect(summary).toContain('"speed":110');
    expect(summary).toContain('generator.classRunwaySoft');
    expect(summary).toContain('generator.classRulesVisual');
  });

  it('names water runways for a floatplane and helipads for a helicopter', () => {
    expect(aircraftClassSummary(AircraftClassId.seaplane, LengthUnit.feet, t)).toContain(
      'generator.classRunwayWater',
    );
    expect(aircraftClassSummary(AircraftClassId.helicopter, LengthUnit.feet, t)).toContain(
      'generator.classRunwayHelipad',
    );
    expect(aircraftClassSummary(AircraftClassId.jet, LengthUnit.feet, t)).toContain(
      'generator.classRulesInstrument',
    );
  });
});
