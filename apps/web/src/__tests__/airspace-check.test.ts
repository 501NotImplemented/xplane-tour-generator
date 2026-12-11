import { describe, expect, it } from 'vitest';
import {
  AirspaceKind,
  AirspaceSource,
  AltitudeDatum,
  AltitudeUnit,
  type LegAirspace,
  type LegAirspaces,
} from '@xtour/core';
import { candidateAirspaces, legKey, legsToLookUp, needsKey } from '../airspace-check';

const airspace = (name: string, kind: AirspaceKind): LegAirspace => ({
  name,
  kind,
  icaoClass: null,
  lower: { value: 0, unit: AltitudeUnit.feet, datum: AltitudeDatum.ground },
  upper: { value: 95, unit: AltitudeUnit.flightLevel, datum: AltitudeDatum.standard },
  polygon: [],
  entryNm: 3,
  exitNm: 9,
});
const found = (...airspaces: LegAirspace[]): LegAirspaces => ({
  source: AirspaceSource.openAip,
  airspaces,
});

describe('the airspace check of candidates', () => {
  const legs = [
    { from: 'EPKK', to: 'EPRZ' },
    { from: 'EPRZ', to: 'EPML' },
    { from: 'EPML', to: 'EPKK' },
  ];

  it('lists restricted areas by leg and counts controlled airspaces', () => {
    const byLeg = new Map([
      [legKey('EPKK', 'EPRZ'), found(airspace('EPR12', AirspaceKind.restricted))],
      [
        legKey('EPRZ', 'EPML'),
        found(airspace('RZESZOW CTR', AirspaceKind.ctr), airspace('EPD7', AirspaceKind.danger)),
      ],
      [legKey('EPML', 'EPKK'), null],
    ]);
    const result = candidateAirspaces(legs, byLeg);
    expect(result.restricted.map(({ leg, airspace: a }) => `${leg}:${a.name}`)).toEqual([
      '0:EPR12',
      '1:EPD7',
    ]);
    expect(result.controlled).toBe(1);
    expect(result.unknownLegs).toBe(1);
  });

  it('looks up each leg once and tells when the key is missing', () => {
    expect(legsToLookUp([{ legs }, { legs: legs.slice(0, 1) }])).toEqual(legs);
    const noKey = new Map([
      [legKey('EPKK', 'EPRZ'), { source: AirspaceSource.noKey, airspaces: [] }],
    ]);
    expect(needsKey(noKey)).toBe(true);
    expect(needsKey(new Map([[legKey('EPKK', 'EPRZ'), found()]]))).toBe(false);
  });
});
