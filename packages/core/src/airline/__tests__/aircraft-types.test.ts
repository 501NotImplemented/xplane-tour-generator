import { describe, expect, it } from 'vitest';

import { AircraftClassId } from '../../generator/generator.constants';
import { equipmentClasses, typeClass } from '../aircraft-types';

describe('aircraft classes of IATA type codes', () => {
  it('knows Airbus and Boeing types as jets', () => {
    expect(typeClass('320')).toBe(AircraftClassId.jet);
    expect(typeClass('73H')).toBe(AircraftClassId.jet);
    expect(typeClass('E90')).toBe(AircraftClassId.jet);
  });

  it('knows turboprops and short-field types', () => {
    expect(typeClass('AT7')).toBe(AircraftClassId.regionalTurboprop);
    expect(typeClass('dh4')).toBe(AircraftClassId.regionalTurboprop);
    expect(typeClass('L4T')).toBe(AircraftClassId.turboprop);
    expect(typeClass('DHT')).toBe(AircraftClassId.stol);
  });

  it('leaves unknown types out, each class once', () => {
    expect(typeClass('ZZZ')).toBeUndefined();
    expect(equipmentClasses(['320', '319', 'ZZZ', 'AT7'])).toEqual([
      AircraftClassId.jet,
      AircraftClassId.regionalTurboprop,
    ]);
  });
});
