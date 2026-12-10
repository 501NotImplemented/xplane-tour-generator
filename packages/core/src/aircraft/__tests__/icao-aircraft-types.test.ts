import { describe, expect, it } from 'vitest';
import { AircraftClassId } from '../../generator/generator.constants';
import { icaoTypeClass } from '../icao-aircraft-types';

describe('icaoTypeClass', () => {
  it('knows common types and the airliner families', () => {
    expect(icaoTypeClass('c172')).toBe(AircraftClassId.lightPiston);
    expect(icaoTypeClass('DA62')).toBe(AircraftClassId.lightPiston);
    expect(icaoTypeClass('PC12')).toBe(AircraftClassId.turboprop);
    expect(icaoTypeClass('AT76')).toBe(AircraftClassId.regionalTurboprop);
    expect(icaoTypeClass('AN28')).toBe(AircraftClassId.stol);
    expect(icaoTypeClass('A20N')).toBe(AircraftClassId.jet);
    expect(icaoTypeClass('B738')).toBe(AircraftClassId.jet);
    expect(icaoTypeClass('B38M')).toBe(AircraftClassId.jet);
    expect(icaoTypeClass('ZZZZ')).toBeUndefined();
    expect(icaoTypeClass('')).toBeUndefined();
  });
});
