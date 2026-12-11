import { describe, expect, it } from 'vitest';
import type { CompanionLeg, CompanionState, TourRules } from '@xtour/core';
import { MaxCompanionLines } from '@xtour/xplane';
import { companionLines, groundAheadLines } from '../companion-lines';

const t = (key: string) => `<${key.replace('companion.', '')}>`;

const leg: CompanionLeg = {
  index: 1,
  from: { ident: 'EDFE', name: 'Egelsbach', elevationFeet: 384, runways: [], frequencies: [] },
  to: {
    ident: 'EDFM',
    name: 'Mannheim',
    elevationFeet: 308,
    runways: [{ name: '09/27', lengthMeters: 1066, surface: 'asphalt' }],
    frequencies: [{ kind: 'TWR', megahertz: 129.1, name: 'Mannheim Tower' }],
  },
  distanceNm: 39.6,
  courseMagnetic: 196.6,
  minutes: 40,
  departAt: '2027-06-15T07:00:00.000Z',
  arriveAt: '2027-06-15T07:40:00.000Z',
  alternates: [{ ident: 'EDFZ', name: 'Mainz', distanceNm: 12.2, bearingMagnetic: 297 }],
  positioning: true,
  timetable: '№ 105 · еж. · 7-00 – 7-40',
};

const state = (overrides: Partial<CompanionState> = {}): CompanionState => ({
  tour: {
    id: 'tour-1',
    name: 'Rhine',
    legs: 2,
    completed: 1,
    rules: { flightRules: 'VFR' } as unknown as TourRules,
  },
  flight: null,
  current: leg,
  next: null,
  metar: null,
  liveRules: [],
  checklist: [
    { index: 0, from: 'EDFE', to: 'EDFM', outcome: 'completed' },
    { index: 1, from: 'EDFM', to: 'EDFZ', outcome: null },
  ],
  at: '2027-06-15T07:10:00.000Z',
  ...overrides,
});

describe('the companion window text', () => {
  it('says when no tour is active', () => {
    expect(companionLines(state({ tour: null }), t)).toEqual({
      title: '<title>',
      lines: [{ text: '<noTour>', style: 'muted' }],
    });
  });

  it('gives the current leg, its destination, the weather and the checklist', () => {
    const view = companionLines(state(), t);
    expect(view.title).toBe('Rhine');
    expect(view.lines.map((line) => line.text)).toEqual([
      '1 / 2 · VFR',
      '<current> · <leg> 2: EDFE -> EDFM',
      '<positioning>',
      '<timetable>: № 105 · еж. · 7-00 – 7-40',
      '40 NM · 197° · 40 min · 07:00Z -> 07:40Z',
      '<to>: EDFM Mannheim · <elevation> 308 ft',
      '<runways>: 09/27 (1066 m, asphalt)',
      'TWR 129.100 Mannheim Tower',
      '<alternates>: EDFZ (12 NM, 297°)',
      '<weather>',
      '<noWeather>',
      '<checklist>',
      '[x] 1. EDFE -> EDFM',
      '[ ] 2. EDFM -> EDFZ',
    ]);
  });

  it('gives the rules checked on the flight so far', () => {
    const view = companionLines(
      state({
        liveRules: [
          { rule: 'altitude-band', state: 'broken', detail: '9000 ft' },
          { rule: 'time-limit', state: 'passing', detail: '15 / 20 min' },
          { rule: 'touchdown-rate', state: 'after-landing', detail: null },
        ],
      }),
      t,
    );
    const at = view.lines.findIndex((line) => line.text === '<rules>');
    expect(view.lines.slice(at, at + 4)).toEqual([
      { text: '<rules>', style: 'heading' },
      { text: '<flights.ruleAltitudeBand>: <ruleBroken> (9000 ft)', style: 'warn' },
      { text: '<flights.ruleTimeLimit>: <rulePassing> (15 / 20 min)', style: 'ok' },
      { text: '<flights.ruleTouchdownRate>: <ruleAfterLanding>', style: 'muted' },
    ]);
  });

  it('keeps to the number of lines the plugin takes', () => {
    const checklist = Array.from({ length: 200 }, (_, index) => ({
      index,
      from: 'EDFE',
      to: 'EDFM',
      outcome: null,
    }));
    expect(companionLines(state({ checklist }), t).lines).toHaveLength(MaxCompanionLines);
  });

  it("shows the last flight's new badges, with or without a tour", () => {
    const newBadges = [
      { name: 'Greaser', level: 1, levels: 6 },
      { name: 'Night Owl', level: 1, levels: 1 },
    ];
    const texts = companionLines(state({ newBadges }), t).lines.map((line) => line.text);
    expect(texts).toContain('<newBadges>');
    expect(texts).toContain('Greaser 1/6');
    expect(texts).toContain('Night Owl');
    const idle = companionLines(state({ tour: null, newBadges }), t).lines.map((l) => l.text);
    expect(idle).toEqual(['<noTour>', '<newBadges>', 'Greaser 1/6', 'Night Owl']);
  });

  it('lists the sights near the aircraft with stars, clock and time', () => {
    const sights = [
      {
        id: 'Q1',
        name: 'Castle',
        kind: 'castle' as const,
        look: 'walls and towers',
        stars: 2 as const,
        distanceNm: 4.2,
        clock: 2,
        relativeBearing: 60,
        minutes: 3,
        over: false,
      },
      {
        id: 'Q2',
        name: 'Lake',
        kind: 'lake' as const,
        stars: 0 as const,
        distanceNm: 0.3,
        clock: 6,
        relativeBearing: 180,
        minutes: null,
        over: true,
      },
    ];
    const texts = companionLines(state({ sights }), (key) =>
      key === 'companion.clock' ? '{{clock}}h' : t(key),
    ).lines.map((line) => line.text);
    expect(texts).toContain('<sights>');
    expect(texts).toContain('** Castle · 2h · 4.2 NM · 3 min');
    expect(texts).toContain('Lake · <below>');
    // How to tell it: only under the first one ahead or below.
    expect(texts.filter((text) => text.startsWith('  '))).toEqual(['  walls and towers']);
  });

  it('tells the highest ground ahead, and warns when the aircraft clears it by little', () => {
    const strip = {
      distanceNm: 10,
      samples: [
        { alongNm: 0, elevationFeet: 500 },
        { alongNm: 5, elevationFeet: 3000 },
        { alongNm: 10, elevationFeet: 800 },
      ],
      highest: { alongNm: 5, elevationFeet: 3000 },
      highestAhead: { alongNm: 5, elevationFeet: 3000 },
    };
    const say = (key: string) =>
      key === 'companion.groundAhead' ? 'ground {{feet}} in {{distance}}' : key;
    expect(
      groundAheadLines(say, { ...strip, aircraft: { alongNm: 1, altitudeFeet: 3500 } }),
    ).toEqual([{ text: 'ground 3000 in 4', style: 'warn' }]);
    expect(
      groundAheadLines(say, { ...strip, aircraft: { alongNm: 1, altitudeFeet: 6000 } })[0]?.style,
    ).toBe('muted');
    // On the ramp: no warning.
    expect(
      groundAheadLines(say, { ...strip, aircraft: { alongNm: 0, altitudeFeet: 600 } })[0]?.style,
    ).toBe('muted');
  });
});
