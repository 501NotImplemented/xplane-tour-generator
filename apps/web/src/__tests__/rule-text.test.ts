import { describe, expect, it } from 'vitest';
import {
  CommonKey,
  defaultRules,
  DiversionCredit,
  FlightRules,
  LegOrder,
  StopClassification,
  type Tour,
  type TourLeg,
  type TourStop,
} from '@xtour/core';
import { legCustoms, legRuleLines, ruleDate, tourRuleLines, windowTime } from '../rule-text';

const keys = (lines: readonly { key: string }[]) => lines.map((line) => line.key);

const leg = (extra: Partial<TourLeg> = {}): TourLeg =>
  ({ from: 'EDDF', to: 'EDFE', waypoints: [], rules: null, booklet: null, ...extra }) as TourLeg;

describe('rules in plain language', () => {
  it('says the base rules of every tour', () => {
    expect(keys(tourRuleLines(defaultRules(true), 'en'))).toEqual([
      CommonKey.rulesFullStop,
      CommonKey.rulesInOrder,
      CommonKey.rulesDiversionCompleted,
      CommonKey.rulesTeleportFails,
      CommonKey.rulesNoted,
      CommonKey.rulesFlightRules,
    ]);
  });

  it('follows the author: order, diversion, teleports, validity, aircraft', () => {
    const lines = tourRuleLines(
      {
        ...defaultRules(true),
        legOrder: LegOrder.anyOrder,
        diversion: { allowed: false, credit: DiversionCredit.completed },
        teleportDetection: false,
        flightRules: FlightRules.any,
        validity: { from: '2027-06-01', to: null },
        allowedAircraft: { categories: [], icaoTypes: ['c172', 'pa28'], maxMtowKg: 1200 },
      },
      'en',
    );
    expect(keys(lines)).toEqual([
      CommonKey.rulesFullStop,
      CommonKey.rulesAnyOrder,
      CommonKey.rulesDiversionNone,
      CommonKey.rulesTeleportNoted,
      CommonKey.rulesNoted,
      CommonKey.rulesValidityFrom,
      CommonKey.rulesAircraftTypes,
      CommonKey.rulesAircraftMtow,
    ]);
    expect(lines[5]?.values).toEqual({ from: 'June 1, 2027' });
    expect(lines[6]?.values).toEqual({ types: 'C172, PA28' });
    expect(lines[7]?.values).toEqual({ kg: '1,200' });
  });

  it('adds nothing for a leg without its own rules', () => {
    expect(legRuleLines(leg(), 'en')).toEqual([]);
  });

  it('says a leg rule with the tolerances the validator uses', () => {
    const lines = legRuleLines(
      leg({
        rules: {
          altitudeBand: { minFeet: 3500, maxFeet: null },
          speedLimit: { maxKts: 120, belowFeet: 2500 },
          departureWindow: { from: '6:00', to: '09:30' },
          timeLimitMinutes: 45,
          maxTouchdownFpm: 300,
          routeString: ' DCT LBE DCT ',
          diversion: { allowed: true, credit: DiversionCredit.refly },
        },
        waypoints: [
          { ident: 'LBE', name: null, latitude: 50, longitude: 8, radiusNm: null },
          { ident: null, name: null, latitude: 50.123, longitude: 8.456, radiusNm: 1 },
        ],
      }),
      'en',
    );
    expect(keys(lines)).toEqual([
      CommonKey.rulesAltitudeAbove,
      CommonKey.rulesAltitudeHow,
      CommonKey.rulesSpeedLimit,
      CommonKey.rulesDepartureWindow,
      CommonKey.rulesTimeLimit,
      CommonKey.rulesTouchdown,
      CommonKey.rulesWaypoints,
      CommonKey.rulesRouteString,
      CommonKey.rulesDiversionRefly,
    ]);
    expect(lines[0]?.values).toEqual({ min: '3,500' });
    expect(lines[1]?.values).toEqual({ nm: 10, feet: 200, seconds: 20 });
    expect(lines[3]?.values).toEqual({ from: '06:00 UTC', to: '09:30 UTC' });
    expect(lines[6]?.values).toEqual({ list: 'LBE (2 NM), 50.12, 8.46 (1 NM)' });
    expect(lines[7]?.values).toEqual({ route: 'DCT LBE DCT' });
  });

  it('lists touch-and-go and low-pass airports apart from the waypoints', () => {
    const lines = legRuleLines(
      leg({
        waypoints: [
          { ident: 'LBE', name: null, latitude: 50, longitude: 8, radiusNm: null },
          {
            ident: 'EDFZ',
            name: 'Mainz-Finthen',
            latitude: 49.9,
            longitude: 8.1,
            radiusNm: null,
            action: 'touch-and-go' as const,
          },
          {
            ident: 'EDFE',
            name: null,
            latitude: 49.9,
            longitude: 8.6,
            radiusNm: null,
            action: 'low-pass' as const,
          },
        ],
      }),
      'en',
    );
    expect(keys(lines)).toEqual([
      CommonKey.rulesWaypoints,
      CommonKey.rulesTouchAndGo,
      CommonKey.rulesLowPass,
    ]);
    expect(lines[0]?.values).toEqual({ list: 'LBE (2 NM)' });
    expect(lines[1]?.values).toEqual({ list: 'EDFZ (Mainz-Finthen)' });
    expect(lines[2]?.values).toEqual({ list: 'EDFE', feet: '500' });
  });

  it('formats window times and dates in UTC', () => {
    expect(windowTime('2027-06-01T22:30:00Z', 'en')).toBe('Jun 1, 2027, 10:30 PM UTC');
    expect(windowTime('soon', 'en')).toBe('soon');
    expect(ruleDate('2027-06-15', 'uk')).toBe('15 червня 2027 р.');
  });
});

describe('customs in plain language', () => {
  const stop = (ident: string, isoCountry: string, classification: string | null = null) =>
    ({ ident, isoCountry, classification }) as TourStop;

  it('says the tour rule when the tour clears customs', () => {
    expect(keys(tourRuleLines({ ...defaultRules(true), customs: true }, 'en'))).toContain(
      CommonKey.rulesCustoms,
    );
  });

  it('says why a customs stop is there and what a border leg asks for', () => {
    const stops = [
      stop('PL-0001', 'PL'),
      stop('EPRZ', 'PL', StopClassification.customs),
      stop('UKLL', 'UA'),
    ];
    const made = { rules: { ...defaultRules(true), customs: true }, stops } as unknown as Tour;
    const first = leg({ from: 'PL-0001', to: 'EPRZ', departAt: '2027-06-15T06:00:00Z' });
    const border = leg({ from: 'EPRZ', to: 'UKLL', departAt: '2027-06-15T08:00:00Z' });
    expect(legRuleLines(first, 'en', legCustoms(made, 0))).toEqual([
      { key: CommonKey.rulesCustomsStop, values: { ident: 'EPRZ' } },
    ]);
    expect(legRuleLines(border, 'en', legCustoms(made, 1))).toEqual([
      {
        key: CommonKey.rulesCustomsLeg,
        values: { fromCountry: 'Poland', toCountry: 'Ukraine', from: 'EPRZ', to: 'UKLL' },
      },
    ]);
    expect(legCustoms({ ...made, rules: defaultRules(true) }, 1)).toBeUndefined();
  });
});
