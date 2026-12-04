import { describe, expect, it } from 'vitest';
import { AircraftClassId, AircraftClasses } from '../generator.constants';
import { legMinutes, scheduleLegs } from '../schedule';

const piston = AircraftClasses[AircraftClassId.lightPiston];
const jet = AircraftClasses[AircraftClassId.jet];
const kyiv = { latitude: 50.4, longitude: 30.45 };
const lviv = { latitude: 49.81, longitude: 23.96 };
const leg = { from: kyiv, to: lviv, distanceNm: 220 };
const back = { from: lviv, to: kyiv, distanceNm: 220 };

/** The value, or a failed test when it is missing. */
function present<T>(value: T | undefined): T {
  if (value === undefined) throw new Error('expected a value');
  return value;
}

describe('schedule', () => {
  it('takes cruise time plus the allowance for taxi, climb and circuit', () => {
    expect(legMinutes(110, piston)).toBe(75);
  });

  it('flies a VFR leg at once in daylight, and the next after a turnaround', () => {
    const start = new Date('2027-06-15T06:00:00Z');
    const { legs, days } = scheduleLegs([leg, back], piston, start);
    expect(legs[0]?.departAt).toEqual(start);
    expect(legs[0]?.dark).toBe(false);
    const turnaround =
      (present(legs[1]).departAt.getTime() - present(legs[0]).arriveAt.getTime()) / 60_000;
    expect(turnaround).toBe(45);
    expect(days).toBe(1);
  });

  it('keeps a VFR leg for the morning when it would end in the dark', () => {
    // A January afternoon: the first leg lands before dusk, the way back would end after it.
    const start = new Date('2027-01-15T13:00:00Z');
    const { legs, days } = scheduleLegs([leg, back], piston, start);
    expect(legs[0]?.departAt).toEqual(start);
    expect(present(legs[1]).departAt.getUTCDate()).toBe(16);
    expect(legs[1]?.dark).toBe(false);
    expect(days).toBe(2);
  });

  it('lets IFR legs fly at night', () => {
    const night = new Date('2027-01-15T22:00:00Z');
    const { legs } = scheduleLegs([leg], jet, night);
    expect(legs[0]?.departAt).toEqual(night);
    expect(legs[0]?.dark).toBe(false);
  });

  it('marks a leg dark when no daylight comes (polar night)', () => {
    const svalbard = { latitude: 78.25, longitude: 15.5 };
    const north = { latitude: 79.5, longitude: 16 };
    const start = new Date('2026-12-21T11:00:00Z');
    const { legs } = scheduleLegs([{ from: svalbard, to: north, distanceNm: 75 }], piston, start);
    expect(legs[0]?.dark).toBe(true);
    expect(legs[0]?.departAt).toEqual(start);
  });
});
