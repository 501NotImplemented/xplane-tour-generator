import { describe, expect, it } from 'vitest';
import { AircraftClassId, LnmplnWaypointType, type LnmplnPlan } from '@xtour/core';
import {
  PlanSetKind,
  aircraftClassFor,
  choosePlanSets,
  tourParts,
  withoutStop,
  type CommunityPlanFile,
} from '../community-import';

// Made-up airports: positions do not matter to the choice.
const at = (ident: string, type: string = LnmplnWaypointType.airport) => ({
  name: null,
  ident,
  type,
  latitude: 48,
  longitude: 25,
  altitudeFeet: null,
});
const plan = (...idents: readonly string[]): LnmplnPlan => ({
  flightRules: null,
  cruiseFeet: null,
  departure: at(idents[0] ?? ''),
  destination: at(idents.at(-1) ?? ''),
  waypoints: idents
    .slice(1, -1)
    .map((ident) => (ident.length === 4 ? at(ident) : at(ident, LnmplnWaypointType.waypoint))),
  alternates: [],
});
const file = (path: string, ...idents: readonly string[]): CommunityPlanFile => ({
  path,
  plan: plan(...idents),
});
const route = (legs: readonly { plan: LnmplnPlan }[]) =>
  legs.map((leg) => `${leg.plan.departure.ident}-${leg.plan.destination.ident}`);

describe('choosePlanSets', () => {
  it('flies the files in the order of their names, one format of each plan', () => {
    const [set, ...rest] = choosePlanSets([
      file('10 ZZCC-ZZDD.pln', 'ZZCC', 'ZZDD'),
      file('2 ZZBB-ZZCC.pln', 'ZZBB', 'ZZCC'),
      file('1 ZZAA-ZZBB.pln', 'ZZAA', 'ZZBB'),
      file('1 ZZAA-ZZBB.lnmpln', 'ZZAA', 'ZZBB'),
    ]);
    expect(rest).toEqual([]);
    expect(set?.kind).toBe(PlanSetKind.tour);
    expect(route(set?.legs ?? [])).toEqual(['ZZAA-ZZBB', 'ZZBB-ZZCC', 'ZZCC-ZZDD']);
    expect(set?.skipped).toEqual(['1 ZZAA-ZZBB.lnmpln']);
    expect(set?.breaks).toBe(0);
  });

  it('cuts a one-file tour at its airports and keeps the points between', () => {
    const [set] = choosePlanSets([file('tour.pln', 'ZZAA', 'KILOS', 'ZZBB', 'ZZCC', 'ZZDD')]);
    expect(route(set?.legs ?? [])).toEqual(['ZZAA-ZZBB', 'ZZBB-ZZCC', 'ZZCC-ZZDD']);
    expect(set?.legs[0]?.plan.waypoints.map((point) => point.ident)).toEqual(['KILOS']);
  });

  it('leaves out a file that flies the whole route of the others', () => {
    const [set] = choosePlanSets([
      file('legs/01.pln', 'ZZAA', 'ZZBB'),
      file('legs/02.pln', 'ZZBB', 'ZZCC'),
      file('legs/03.pln', 'ZZCC', 'ZZDD'),
      file('legs/Full route.pln', 'ZZAA', 'ZZBB', 'ZZCC', 'ZZDD'),
    ]);
    expect(set?.folder).toBe('legs');
    expect(set?.legs).toHaveLength(3);
    expect(set?.skipped).toEqual(['legs/Full route.pln']);
  });

  it('counts folders that fly the same airports once (MSFS 2020 and 2024 versions)', () => {
    const sets = choosePlanSets([
      file('MSFS2020/a.pln', 'ZZAA', 'ZZBB', 'ZZCC', 'ZZDD'),
      file('MSFS2024/a.pln', 'ZZAA', 'ZZBB', 'ZZCC', 'ZZDD'),
      file('Other/b.pln', 'ZZEE', 'ZZFF', 'ZZGG', 'ZZHH'),
    ]);
    expect(sets.map((set) => set.folder)).toEqual(['MSFS2020', 'Other']);
  });

  it('tells single flights and short flights from tours', () => {
    const [collection] = choosePlanSets([
      file('a.pln', 'ZZAA', 'ZZBB'),
      file('b.pln', 'ZZCC', 'ZZDD'),
      file('c.pln', 'ZZEE', 'ZZFF'),
    ]);
    expect(collection?.kind).toBe(PlanSetKind.collection);
    expect(collection?.breaks).toBe(2);
    const [short] = choosePlanSets([file('a.pln', 'ZZAA', 'KILOS', 'ZZBB')]);
    expect(short?.kind).toBe(PlanSetKind.short);
  });
});

describe('tourParts', () => {
  it('cuts legs into parts no longer than a tour may be, a gap counting as a leg', () => {
    const leg = (from: string, to: string) => ({ file: 'f', plan: plan(from, to) });
    const legs = [
      leg('ZZAA', 'ZZBB'),
      leg('ZZBB', 'ZZCC'),
      leg('ZZDD', 'ZZEE'),
      leg('ZZEE', 'ZZFF'),
    ];
    expect(tourParts(legs, 3).map((part) => route(part))).toEqual([
      ['ZZAA-ZZBB', 'ZZBB-ZZCC'],
      ['ZZDD-ZZEE', 'ZZEE-ZZFF'],
    ]);
    expect(tourParts(legs, 10)).toHaveLength(1);
    expect(tourParts([], 2)).toEqual([]);
  });
});

describe('withoutStop', () => {
  it('joins the legs to and from an unknown airport, and drops it at the ends', () => {
    const leg = (from: string, to: string) => ({ file: 'f', plan: plan(from, to) });
    const legs = [
      leg('ZZXX', 'ZZAA'),
      leg('ZZAA', 'ZZBB'),
      leg('ZZBB', 'ZZCC'),
      leg('ZZCC', 'ZZXX'),
    ];
    const joined = withoutStop(legs, 'zzbb');
    expect(route(joined)).toEqual(['ZZXX-ZZAA', 'ZZAA-ZZCC', 'ZZCC-ZZXX']);
    expect(joined[1]?.plan.waypoints.map((point) => [point.ident, point.type])).toEqual([
      ['ZZBB', LnmplnWaypointType.user],
    ]);
    expect(route(withoutStop(legs, 'ZZXX'))).toEqual(['ZZAA-ZZBB', 'ZZBB-ZZCC']);
  });
});

describe('aircraftClassFor', () => {
  it('takes the class from the aircraft the author names, else a light piston', () => {
    expect(aircraftClassFor('Cessna 172')).toBe(AircraftClassId.lightPiston);
    expect(aircraftClassFor('Airbus H125')).toBe(AircraftClassId.helicopter);
    expect(aircraftClassFor('Daher TBM 930')).toBe(AircraftClassId.turboprop);
    expect(aircraftClassFor('Fenix A320')).toBe(AircraftClassId.jet);
    expect(aircraftClassFor('Savage Cub')).toBe(AircraftClassId.ultralight);
    expect(aircraftClassFor('Any', null, 'Bush trip')).toBe(AircraftClassId.stol);
    expect(aircraftClassFor(null, undefined, '')).toBe(AircraftClassId.lightPiston);
  });
});
