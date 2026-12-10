import { describe, expect, it } from 'vitest';
import { AircraftClassId, FuelUnit, PerformanceSource } from '@xtour/core';
import {
  NoMyAircraft,
  choiceFromValue,
  choiceValue,
  resolveMyAircraft,
  type ListedProfile,
} from '../my-aircraft';

const unset = { speedKts: null, fuelFlowPerHour: null, verticalSpeedFpm: null };
const kingAir: ListedProfile = {
  id: 'p1',
  updatedAt: '2026-12-01T00:00:00Z',
  name: 'King Air',
  aircraftType: 'BE20',
  source: PerformanceSource.manual,
  fileName: null,
  fuelUnit: FuelUnit.pounds,
  jetFuel: true,
  usableFuel: 3600,
  taxiFuel: 100,
  cruise: { speedKts: 280, fuelFlowPerHour: 600 },
  climb: unset,
  descent: unset,
  minRunwayFeet: null,
  missing: [],
};

describe('resolveMyAircraft', () => {
  it("takes the class from the profile, following the profile's edits", () => {
    const resolved = resolveMyAircraft(
      { profileId: 'p1', aircraftClass: AircraftClassId.lightPiston },
      [{ ...kingAir, aircraftClass: AircraftClassId.turboprop }],
    );
    expect(resolved.profile?.id).toBe('p1');
    expect(resolved.aircraftClass).toBe(AircraftClassId.turboprop);
  });

  it('keeps the stored class when the profile is gone', () => {
    const resolved = resolveMyAircraft({ profileId: 'gone', aircraftClass: AircraftClassId.jet }, [
      kingAir,
    ]);
    expect(resolved).toEqual({ profile: undefined, aircraftClass: AircraftClassId.jet });
  });
});

describe('choice values', () => {
  it('round-trips a profile and a class', () => {
    const profile = choiceFromValue('profile:p1', [kingAir]);
    expect(profile).toEqual({
      profileId: 'p1',
      aircraftClass: AircraftClassId.regionalTurboprop,
    });
    expect(choiceValue(NoMyAircraft, resolveMyAircraft(NoMyAircraft, []))).toBe(
      'class:light-piston',
    );
    expect(choiceFromValue('class:helicopter', [])).toEqual({
      profileId: null,
      aircraftClass: AircraftClassId.helicopter,
    });
  });

  it('refuses an unknown value', () => {
    expect(choiceFromValue('profile:nope', [kingAir])).toBeUndefined();
    expect(choiceFromValue('class:zeppelin', [])).toBeUndefined();
  });
});
