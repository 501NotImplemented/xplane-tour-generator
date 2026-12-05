import { describe, expect, it } from 'vitest';
import { CommonKey, defaultRules, DiversionCredit, FlightRules, LegOrder } from '@xtour/core';
import {
  DiversionChoice,
  legRulesForm,
  legRulesFromForm,
  tourRulesForm,
  tourRulesFromForm,
  waypointLines,
  type LegRulesForm,
} from '../rule-form';

const emptyLeg: LegRulesForm = legRulesForm({ rules: null, waypoints: [] });

describe('tour rules form', () => {
  it('round-trips the rules a tour starts with', () => {
    const rules = defaultRules(true);
    const form = tourRulesForm(rules);
    expect(form.diversion).toBe(DiversionChoice.completed);
    expect(tourRulesFromForm(form, rules)).toEqual({ ok: true, value: rules });
  });

  it('turns the fields into rules: order, diversion, dates, aircraft', () => {
    const rules = defaultRules(true);
    const result = tourRulesFromForm(
      {
        ...tourRulesForm(rules),
        legOrder: LegOrder.anyOrder,
        diversion: DiversionChoice.none,
        flightRules: FlightRules.any,
        validFrom: '2027-06-01',
        icaoTypes: 'c172, pa28 ,',
        maxMtowKg: '1 200'.replace(' ', ''),
      },
      rules,
    );
    expect(result).toEqual({
      ok: true,
      value: {
        ...rules,
        legOrder: LegOrder.anyOrder,
        diversion: { allowed: false, credit: DiversionCredit.completed },
        flightRules: FlightRules.any,
        validity: { from: '2027-06-01', to: null },
        allowedAircraft: { categories: [], icaoTypes: ['C172', 'PA28'], maxMtowKg: 1200 },
      },
    });
  });

  it('refuses dates the wrong way round and a weight that is no number', () => {
    const rules = defaultRules(true);
    const form = tourRulesForm(rules);
    expect(
      tourRulesFromForm({ ...form, validFrom: '2027-07-01', validTo: '2027-06-01' }, rules),
    ).toMatchObject({ ok: false, error: { key: CommonKey.rulesFormBadOrder } });
    expect(tourRulesFromForm({ ...form, maxMtowKg: 'heavy' }, rules)).toMatchObject({
      ok: false,
      error: { key: CommonKey.rulesFormBadNumber, field: CommonKey.rulesFormMaxMtow },
    });
  });
});

describe('leg rules form', () => {
  it('gives null for an empty form', () => {
    expect(legRulesFromForm(emptyLeg)).toEqual({ ok: true, value: null });
  });

  it('turns the fields into leg rules and back', () => {
    const form: LegRulesForm = {
      ...emptyLeg,
      minFeet: '3000',
      speedKts: '120',
      speedBelowFeet: '2500',
      windowFrom: '06:00',
      windowTo: '09:30',
      timeLimitMinutes: '45',
      maxTouchdownFpm: '300',
      routeString: ' DCT LBE DCT ',
      diversion: DiversionChoice.refly,
    };
    const result = legRulesFromForm(form);
    expect(result).toEqual({
      ok: true,
      value: {
        altitudeBand: { minFeet: 3000, maxFeet: null },
        speedLimit: { maxKts: 120, belowFeet: 2500 },
        departureWindow: { from: '06:00', to: '09:30' },
        timeLimitMinutes: 45,
        maxTouchdownFpm: 300,
        routeString: 'DCT LBE DCT',
        diversion: { allowed: true, credit: DiversionCredit.refly },
      },
    });
    if (result.ok) {
      expect(legRulesForm({ rules: result.value, waypoints: [] })).toEqual({
        ...form,
        routeString: 'DCT LBE DCT',
      });
    }
  });

  it('shows an instant window as its UTC time of day', () => {
    const form = legRulesForm({
      rules: { departureWindow: { from: '2027-06-01T06:05:00Z', to: '7:00' } },
      waypoints: [],
    });
    expect([form.windowFrom, form.windowTo]).toEqual(['06:05', '07:00']);
  });

  it('asks for both halves of a pair and a band the right way round', () => {
    expect(legRulesFromForm({ ...emptyLeg, speedKts: '120' })).toMatchObject({
      ok: false,
      error: { key: CommonKey.rulesFormBothNeeded, field: CommonKey.rulesFormSpeed },
    });
    expect(legRulesFromForm({ ...emptyLeg, windowTo: '08:00' })).toMatchObject({
      ok: false,
      error: { key: CommonKey.rulesFormBothNeeded },
    });
    expect(legRulesFromForm({ ...emptyLeg, minFeet: '6000', maxFeet: '4000' })).toMatchObject({
      ok: false,
      error: { key: CommonKey.rulesFormBadOrder },
    });
    expect(legRulesFromForm({ ...emptyLeg, maxTouchdownFpm: '-5' })).toMatchObject({
      ok: false,
      error: { key: CommonKey.rulesFormBadNumber, field: CommonKey.rulesFormTouchdown },
    });
  });
});

describe('waypoint lines', () => {
  it('reads airports and points, with or without a radius', () => {
    expect(waypointLines('edfe 2\n\n50.12 8.46 1\nLBE\n-33.9, 151.2')).toEqual({
      ok: true,
      value: [
        { ident: 'EDFE', radiusNm: 2, line: 'edfe 2' },
        { latitude: 50.12, longitude: 8.46, radiusNm: 1, line: '50.12 8.46 1' },
        { ident: 'LBE', radiusNm: null, line: 'LBE' },
        { latitude: -33.9, longitude: 151.2, radiusNm: null, line: '-33.9, 151.2' },
      ],
    });
  });

  it('reads touch-and-go lines and writes them back', () => {
    expect(waypointLines('T&G edfz\ntg EDFE')).toEqual({
      ok: true,
      value: [
        { ident: 'EDFZ', radiusNm: null, line: 'T&G edfz', action: 'touch-and-go' as const },
        { ident: 'EDFE', radiusNm: null, line: 'tg EDFE', action: 'touch-and-go' as const },
      ],
    });
    expect(waypointLines('LP edfz\nlow EDFE')).toEqual({
      ok: true,
      value: [
        { ident: 'EDFZ', radiusNm: null, line: 'LP edfz', action: 'low-pass' },
        { ident: 'EDFE', radiusNm: null, line: 'low EDFE', action: 'low-pass' },
      ],
    });
    for (const line of ['T&G', 'T&G EDFZ 2', 'T&G 50 8', 'LP']) {
      expect(waypointLines(line)).toEqual({
        ok: false,
        error: { key: CommonKey.rulesFormActionAirport, line },
      });
    }
    const form = legRulesForm({
      rules: null,
      waypoints: [
        {
          ident: 'EDFZ',
          name: null,
          latitude: 49.9,
          longitude: 8.1,
          radiusNm: null,
          action: 'touch-and-go' as const,
        },
        { ident: 'LBE', name: null, latitude: 50, longitude: 8, radiusNm: 2 },
      ],
    });
    expect(form.waypoints).toBe('T&G EDFZ\nLBE 2');
  });

  it('names the line it cannot read', () => {
    for (const line of ['EDFE far', '95 8 1', 'two words here', 'LBE 0']) {
      expect(waypointLines(line)).toEqual({
        ok: false,
        error: { key: CommonKey.rulesFormBadWaypoint, line },
      });
    }
  });
});
