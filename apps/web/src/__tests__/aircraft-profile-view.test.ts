import { describe, expect, it } from 'vitest';
import { FuelUnit, PerformanceSource } from '@xtour/core';
import {
  draftNumber,
  emptyProfileDraft,
  profileDraft,
  profileFromDraft,
} from '../aircraft-profile-view';

describe('aircraft profile form', () => {
  it('reads numbers above 0 and leaves the rest missing', () => {
    expect(draftNumber('1 ')).toBe(1);
    expect(draftNumber('12,5')).toBe(12.5);
    expect(draftNumber('')).toBeNull();
    expect(draftNumber('0')).toBeNull();
    expect(draftNumber('abc')).toBeNull();
  });

  it('makes a manual profile with missing values from an empty form', () => {
    const profile = profileFromDraft({
      ...emptyProfileDraft(),
      name: ' Baron ',
      aircraftType: 'be58',
    });
    expect(profile).toMatchObject({
      name: 'Baron',
      aircraftType: 'BE58',
      source: PerformanceSource.manual,
      fuelUnit: FuelUnit.pounds,
      usableFuel: null,
      cruise: { speedKts: null, fuelFlowPerHour: null },
    });
  });

  it('keeps an imported profile’s hidden values through an edit', () => {
    const imported = profileFromDraft({
      ...emptyProfileDraft(),
      name: 'An-28',
      usableFuel: '3000',
      cruiseSpeed: '180',
      cruiseFuelFlow: '400',
      rest: {
        source: PerformanceSource.littleNavmap,
        fileName: 'an28.lnmperf',
        climb: { speedKts: 120, fuelFlowPerHour: 500, verticalSpeedFpm: 800 },
        descent: { speedKts: 190, fuelFlowPerHour: 250, verticalSpeedFpm: 700 },
        minRunwayFeet: 1500,
      },
    });
    const edited = profileFromDraft({ ...profileDraft(imported), cruiseSpeed: '175' });
    expect(edited).toEqual({ ...imported, cruise: { speedKts: 175, fuelFlowPerHour: 400 } });
  });
});
