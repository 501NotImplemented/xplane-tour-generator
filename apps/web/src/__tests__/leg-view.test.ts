import { describe, expect, it } from 'vitest';
import { CommonKey, type RouteLeg } from '@xtour/core';
import {
  compactDuration,
  formatVariation,
  frequencyLabel,
  legAltitude,
  runwaySurfaceKey,
  simBriefUrl,
} from '../leg-view';

const leg = (courseMagnetic: number): RouteLeg => ({
  from: 'EPBC',
  to: 'EPRA',
  distanceNm: 54,
  courseTrue: courseMagnetic + 5,
  courseMagnetic,
  variation: 5,
  departAt: '2027-06-15T07:00:00.000Z',
  arriveAt: '2027-06-15T07:40:00.000Z',
  minutes: 40,
  alternates: [],
});

const airports = [
  { ident: 'EPBC', name: 'Babice', elevationFeet: 352 },
  { ident: 'EPRA', name: 'Radom', elevationFeet: 610 },
];

describe('leg table', () => {
  it('links SimBrief only between ICAO codes', () => {
    expect(simBriefUrl('EPBC', 'EPRA')).toBe(
      'https://www.simbrief.com/system/dispatch.php?orig=EPBC&dest=EPRA',
    );
    expect(simBriefUrl('UKKK', 'XUK0023')).toBeUndefined();
    expect(simBriefUrl('Z55', 'PAMR')).toBeUndefined();
  });

  it('suggests a VFR altitude for VFR classes only', () => {
    expect(legAltitude(leg(160), airports, true)).toBe(3500);
    expect(legAltitude(leg(200), airports, true)).toBe(4500);
    expect(legAltitude(leg(160), airports, true, 4229)).toBe(5500);
    expect(legAltitude(leg(160), airports, false)).toBeUndefined();
    expect(legAltitude(leg(160), [], true)).toBeUndefined();
  });

  it('writes leg times as h:mm', () => {
    expect(compactDuration(81)).toBe('1:21');
    expect(compactDuration(40)).toBe('0:40');
    expect(compactDuration(120)).toBe('2:00');
  });

  it('writes variation as charts do', () => {
    expect(formatVariation(3.44)).toBe('3.4° E');
    expect(formatVariation(-12.06)).toBe('12.1° W');
    expect(formatVariation(0.02)).toBe('0°');
  });

  it('names surfaces and radio calls', () => {
    expect(runwaySurfaceKey('grass')).toBe(CommonKey.legsSurfaceGrass);
    expect(runwaySurfaceKey('ice')).toBe(CommonKey.legsSurfaceUnknown);
    expect(frequencyLabel({ kind: 'tower', megahertz: 118.1, name: 'Babice Tower' })).toBe('TWR');
    expect(frequencyLabel({ kind: 'unicom', megahertz: 122.8, name: 'Babice Radio' })).toBe(
      'Babice Radio',
    );
    expect(frequencyLabel({ kind: 'unicom', megahertz: 122.8, name: ' ' })).toBe('UNICOM');
  });
});
