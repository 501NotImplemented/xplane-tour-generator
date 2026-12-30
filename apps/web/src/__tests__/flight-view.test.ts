import { describe, expect, it } from 'vitest';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import i18next from 'i18next';
import {
  Evidence,
  FlightEndReason,
  LegOutcome,
  RecorderState,
  RuleOutcome,
  ValidationRule,
  type FlightSummary,
  type RecorderStatus,
} from '@xtour/core';
import {
  currentFlightText,
  durationText,
  flightLegText,
  flightText,
  flyingLeg,
  legResultText,
  recorderText,
  ruleText,
} from '../flight-view';

async function translator(locale: string) {
  const resources = JSON.parse(
    await readFile(
      path.join(import.meta.dirname, `../../../../locales/${locale}/common.json`),
      'utf8',
    ),
  ) as Record<string, unknown>;
  const i18n = i18next.createInstance();
  await i18n.init({
    lng: locale,
    resources: { [locale]: { common: resources } },
    defaultNS: 'common',
    interpolation: { escapeValue: false },
  });
  return i18n.t;
}

const current = {
  startedAt: '2027-06-15T07:12:30.000Z',
  airborneSeconds: 600,
  distanceNm: 12.4,
  departure: 'EDFE',
  startedAirborne: false,
};
const status: RecorderStatus = {
  enabled: true,
  state: RecorderState.airborne,
  activeTourId: null,
  testFly: false,
  current,
  lastFlight: null,
};

const flight: FlightSummary = {
  id: 'f1',
  startedAt: '2027-06-15T07:12:30.000Z',
  endedAt: '2027-06-15T08:00:00.000Z',
  endReason: FlightEndReason.fullStop,
  aircraft: 'C172 · N172SP',
  departure: 'EDFE',
  arrival: 'EDFM',
  distanceNm: 31.2,
  airborneSeconds: 2400,
  validation: {
    tourId: 't1',
    tourName: 'Hesse loop',
    legIndex: 0,
    from: 'EDFE',
    to: 'EDFM',
    outcome: LegOutcome.completed,
    diversionTo: null,
  },
};

describe('flight view', () => {
  it('describes the recorder and the flight under way', async () => {
    const t = await translator('en');
    expect(recorderText(status, t)).toBe('Recording: in the air.');
    expect(recorderText({ ...status, enabled: false }, t)).toBe('Recording is off.');
    expect(currentFlightText(status, t)).toBe('Flight since 07:12 UTC from EDFE, 12.4 NM so far.');
    expect(currentFlightText({ ...status, current: null }, t)).toBeUndefined();
    const unnamed = { ...status, current: { ...current, departure: null } };
    expect(currentFlightText(unnamed, t)).toBe('Flight since 07:12 UTC, 12.4 NM so far.');
    const airborne = { ...status, current: { ...unnamed.current, startedAirborne: true } };
    expect(currentFlightText(airborne, t)).toBe(
      'Flight since 07:12 UTC from the air, 12.4 NM so far.',
    );
  });

  it('writes durations in hours and minutes', () => {
    expect(durationText(5400)).toBe('1 h 30 min');
    expect(durationText(3900)).toBe('1 h 05 min');
    expect(durationText(600)).toBe('10 min');
  });

  it('names leg results, marking self-reported ones', async () => {
    const t = await translator('en');
    const entry = {
      index: 1,
      from: 'EDFM',
      to: 'EDFS',
      outcome: LegOutcome.diversion,
      evidence: Evidence.selfReported,
      diversionTo: 'EDFZ',
      flightId: null,
      at: '2027-06-15T08:00:00.000Z',
    };
    expect(legResultText(entry, t)).toBe('↪ diverted to EDFZ (self-reported)');
    expect(
      legResultText({ ...entry, outcome: LegOutcome.completed, evidence: Evidence.verified }, t),
    ).toBe('✓ completed');
    expect(
      legResultText({ ...entry, outcome: LegOutcome.completed, evidence: Evidence.matched }, t),
    ).toBe('✓ completed (X-Plane logbook)');
  });

  it('lists a flight and the leg it counted for', async () => {
    const t = await translator('en');
    expect(flightText(flight, t)).toBe(
      '2027-06-15 07:12 · C172 · N172SP · EDFE → EDFM · 31.2 NM · 40 min',
    );
    expect(flightText({ ...flight, endReason: FlightEndReason.crashed, arrival: null }, t)).toBe(
      '2027-06-15 07:12 · C172 · N172SP · EDFE → — · 31.2 NM · 40 min · crashed',
    );
    expect(flightLegText(flight, t)).toBe('Hesse loop, leg 1 EDFE → EDFM: ✓ completed');
    expect(flightLegText({ ...flight, validation: null }, t)).toBe(
      'Not a leg of the tour being flown.',
    );
  });

  it('explains each rule, with Ukrainian plurals', async () => {
    const t = await translator('en');
    expect(
      ruleText({ rule: ValidationRule.departure, outcome: RuleOutcome.pass, detail: 'EDFE' }, t),
    ).toBe('✓ Departure: EDFE');
    expect(
      ruleText({ rule: ValidationRule.destination, outcome: RuleOutcome.fail, detail: null }, t),
    ).toBe('✗ Destination: no landing');
    expect(
      ruleText({ rule: ValidationRule.legOrder, outcome: RuleOutcome.fail, detail: '2' }, t),
    ).toBe('✗ Leg order: leg 2 is next');
    expect(
      ruleText(
        {
          rule: ValidationRule.fullStop,
          outcome: RuleOutcome.fail,
          detail: FlightEndReason.crashed,
        },
        t,
      ),
    ).toBe('✗ Full-stop landing: crashed');
    expect(
      ruleText(
        {
          rule: ValidationRule.altitudeBand,
          outcome: RuleOutcome.fail,
          detail: '9000 ft',
          segment: { fromSeconds: 720, toSeconds: 3725 },
        },
        t,
      ),
    ).toBe('✗ Altitude band: 9000 ft (12:00–1:02:05 into the flight, red on the map)');
    expect(
      ruleText({ rule: ValidationRule.diversion, outcome: RuleOutcome.fail, detail: 'refly' }, t),
    ).toBe('✗ Diversion: fly the leg again');
    const uk = await translator('uk');
    expect(
      ruleText({ rule: ValidationRule.teleport, outcome: RuleOutcome.fail, detail: '3' }, uk),
    ).toBe('✗ Без телепортації: 3 стрибки позиції');
    expect(
      ruleText({ rule: ValidationRule.teleport, outcome: RuleOutcome.fail, detail: '5' }, uk),
    ).toBe('✗ Без телепортації: 5 стрибків позиції');
  });
});

describe('the leg being flown', () => {
  it('is the one the flight under way left for, so it is not offered to start', () => {
    expect(flyingLeg(status, { from: 'EDFE' })).toBe(true);
    // Another flight, no flight, or one begun in the air: the leg can be started.
    expect(flyingLeg(status, { from: 'EDFM' })).toBe(false);
    expect(flyingLeg({ ...status, current: null }, { from: 'EDFE' })).toBe(false);
    expect(
      flyingLeg({ ...status, current: { ...current, departure: null } }, { from: 'EDFE' }),
    ).toBe(false);
    expect(flyingLeg(undefined, { from: 'EDFE' })).toBe(false);
  });
});
