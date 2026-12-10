import { describe, expect, it } from 'vitest';
import { AircraftClassId, LnmplnWaypointType, type LnmplnPlan } from '@xtour/core';
import {
  PlanSetKind,
  aircraftClassFor,
  medianLegNm,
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

  it('takes the copy that says where the plan starts and ends over the original', () => {
    const unplaced = file('tour.pln', 'ZZAA', 'ZZBB');
    const blind = {
      ...unplaced,
      plan: {
        ...unplaced.plan,
        departure: { ...unplaced.plan.departure, latitude: NaN, longitude: NaN },
      },
    };
    const [set] = choosePlanSets([blind, file('tour.lnmpln', 'ZZAA', 'ZZBB')]);
    expect(set?.skipped).toEqual(['tour.pln']);
    expect(set?.legs[0]?.file).toBe('tour.lnmpln');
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

  it('leaves out a "full route" that skips the first and last airports', () => {
    const [set] = choosePlanSets([
      file('01.pln', 'ZZAA', 'ZZBB'),
      file('02.pln', 'ZZBB', 'ZZCC'),
      file('03.pln', 'ZZCC', 'ZZDD'),
      file('04.pln', 'ZZDD', 'ZZEE'),
      file('Full route.pln', 'ZZBB', 'ZZCC', 'ZZDD'),
    ]);
    expect(set?.legs).toHaveLength(4);
    expect(set?.skipped).toEqual(['Full route.pln']);
  });

  it('flies another version of the same route once, without a leg back to its start', () => {
    const [set] = choosePlanSets([
      file('MSFS20.pln', 'ZZAA', 'ZZBB', 'ZZCC', 'ZZDD', 'ZZEE'),
      file('MSFS24.pln', 'ZZBB', 'ZZCC', 'ZZDD', 'ZZEE'),
      file('XPlane.fms', 'ZZAA', 'ZZEE'),
    ]);
    expect(route(set?.legs ?? [])).toEqual(['ZZAA-ZZBB', 'ZZBB-ZZCC', 'ZZCC-ZZDD', 'ZZDD-ZZEE']);
  });

  it('tells sightseeing loops from the same airport apart by their points', () => {
    const [set] = choosePlanSets([
      file('everest/ktm-lukla.pln', 'ZZKT', 'ZZLK'),
      file('everest/lukla-loop.pln', 'ZZLK', 'NAMCHE', 'BASECAMP', 'ZZLK'),
      file('everest/lukla-short.pln', 'ZZLK', 'TENGBOCHE', 'ZZLK'),
    ]);
    expect(set?.legs).toHaveLength(3);
  });

  it('puts files named by their airports in the order they are flown', () => {
    const [set] = choosePlanSets([
      file('ZZDD ZZEE.pln', 'ZZDD', 'ZZEE'),
      file('ZZBB ZZCC.pln', 'ZZBB', 'ZZCC'),
      file('ZZCC ZZDD.pln', 'ZZCC', 'ZZDD'),
      file('ZZAA ZZBB.pln', 'ZZAA', 'ZZBB'),
    ]);
    expect(route(set?.legs ?? [])).toEqual(['ZZAA-ZZBB', 'ZZBB-ZZCC', 'ZZCC-ZZDD', 'ZZDD-ZZEE']);
    expect(set?.kind).toBe(PlanSetKind.tour);
  });

  it('keeps the legs of a week, not the whole tour filed next to them', () => {
    const [set] = choosePlanSets([
      file('10.pln', 'ZZCC', 'ZZDD'),
      file('11.pln', 'ZZDD', 'ZZEE'),
      file('TDF.pln', 'ZZAA', 'ZZBB', 'ZZCC', 'ZZDD', 'ZZEE', 'ZZFF', 'ZZGG'),
    ]);
    expect(route(set?.legs ?? [])).toEqual(['ZZCC-ZZDD', 'ZZDD-ZZEE']);
  });

  it('flies folders of one stage each as one tour, the airfields on the way not stops', () => {
    const stage = (n: number, ...idents: string[]) => {
      const from = idents[0] ?? '';
      const to = idents.at(-1) ?? '';
      return [
        file(`Tour/Etappe ${n} (${from}) zu (${to})/VFR (${from}) to (${to}).pln`, ...idents),
        file(`Tour/Etappe ${n} (${from}) zu (${to})/VFR (${from}) to (${to}).lnmpln`, ...idents),
      ];
    };
    const sets = choosePlanSets([
      ...stage(10, 'ZZDD', 'ZZEE'),
      ...stage(1, 'ZZAA', 'ZZXA', 'ZZXB', 'ZZBB'),
      ...stage(2, 'ZZBB', 'ZZCC'),
      ...stage(3, 'ZZCC', 'ZZXC', 'ZZDD'),
    ]);
    expect(sets).toHaveLength(1);
    expect(sets[0]?.folder).toBe('Tour');
    expect(sets[0]?.kind).toBe(PlanSetKind.tour);
    expect(route(sets[0]?.legs ?? [])).toEqual([
      'ZZAA-ZZBB',
      'ZZBB-ZZCC',
      'ZZCC-ZZDD',
      'ZZDD-ZZEE',
    ]);
    expect(sets[0]?.legs[0]?.plan.waypoints.map((point) => point.ident)).toEqual(['ZZXA', 'ZZXB']);
  });

  it('flies a pack of single flights as one tour, each from near where the last ended', () => {
    const placed = (ident: string, longitude: number) => ({ ...at(ident), longitude });
    const flight = (path: string, from: string, fromLon: number, to: string, toLon: number) => ({
      path,
      plan: { ...plan(from, to), departure: placed(from, fromLon), destination: placed(to, toLon) },
    });
    const sets = choosePlanSets([
      flight('Pack/Africa/a/a.pln', 'ZZAA', 0, 'ZZAB', 1),
      flight('Pack/Africa/c/c.pln', 'ZZCA', 20, 'ZZCB', 21),
      flight('Pack/Africa/b/b.pln', 'ZZBA', 2, 'ZZBB', 3),
    ]);
    expect(sets).toHaveLength(1);
    expect(sets[0]?.folder).toBe('Pack/Africa');
    expect(route(sets[0]?.legs ?? [])).toEqual(['ZZAA-ZZAB', 'ZZBA-ZZBB', 'ZZCA-ZZCB']);

    // A country with one flight in it flies with the continent's other lone ones.
    const lone = choosePlanSets([
      flight('Pack/Africa/Egypt/giza/g.pln', 'ZZGA', 0, 'ZZGB', 1),
      flight('Pack/Africa/Egypt/luxor/l.pln', 'ZZLA', 1, 'ZZLB', 2),
      flight('Pack/Africa/Kenya/mara/m.pln', 'ZZMA', 5, 'ZZMB', 6),
      flight('Pack/Africa/Chad/lake/c.pln', 'ZZCA', 7, 'ZZCB', 8),
    ]);
    expect(lone.map((set) => [set.folder, set.legs.length])).toEqual([
      ['Pack/Africa', 2],
      ['Pack/Africa/Egypt', 2],
    ]);
  });

  it('flies the parts of a series as one tour when each starts where the last ended', () => {
    const sets = choosePlanSets([
      file('Trip/02 - Lebanon/1.pln', 'ZZCC', 'ZZDD'),
      file('Trip/02 - Lebanon/2.pln', 'ZZDD', 'ZZEE'),
      file('Trip/01 - Israel/1.pln', 'ZZAA', 'ZZBB'),
      file('Trip/01 - Israel/2.pln', 'ZZBB', 'ZZCC'),
    ]);
    expect(sets.map((set) => set.folder)).toEqual(['Trip']);
    expect(route(sets[0]?.legs ?? [])).toEqual([
      'ZZAA-ZZBB',
      'ZZBB-ZZCC',
      'ZZCC-ZZDD',
      'ZZDD-ZZEE',
    ]);
  });

  it('keeps folders of one plan apart when they do not join up into a route', () => {
    const sets = choosePlanSets([
      file('A/one.pln', 'ZZAA', 'ZZBB', 'ZZCC', 'ZZDD'),
      file('B/two.pln', 'ZZKK', 'ZZLL', 'ZZMM', 'ZZNN'),
      file('C/three.pln', 'ZZPP', 'ZZQQ', 'ZZRR', 'ZZSS'),
    ]);
    expect(sets.map((set) => set.folder)).toEqual(['A', 'B', 'C']);
    expect(route(sets[0]?.legs ?? [])).toEqual(['ZZAA-ZZBB', 'ZZBB-ZZCC', 'ZZCC-ZZDD']);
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

  it('starts a new part rather than fly a leg across an ocean between flights', () => {
    // Sightseeing flights of ~20 NM: one near Lisbon, one near Porto, one in Australia.
    const near = (ident: string, latitude: number, longitude: number) => ({
      ...at(ident),
      latitude,
      longitude,
    });
    const flight = (from: ReturnType<typeof near>, to: ReturnType<typeof near>) => ({
      file: from.ident,
      plan: { ...plan(from.ident, to.ident), departure: from, destination: to },
    });
    const legs = [
      flight(near('ZZLA', 38.7, -9.1), near('ZZLB', 38.9, -9.3)),
      flight(near('ZZPA', 41.2, -8.6), near('ZZPB', 41.4, -8.7)),
      flight(near('ZZSA', -33.9, 151.2), near('ZZSB', -33.7, 151.3)),
    ];
    expect(tourParts(legs).map((part) => route(part))).toEqual([
      ['ZZLA-ZZLB', 'ZZPA-ZZPB'],
      ['ZZSA-ZZSB'],
    ]);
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
  it('takes a model the author names, whatever the legs', () => {
    const named = (aircraft: string) => aircraftClassFor({ aircraft, medianLegNm: 500 });
    expect(named('Cessna 172')).toBe(AircraftClassId.lightPiston);
    expect(named('HPG Airbus H160')).toBe(AircraftClassId.helicopter);
    expect(named('Daher TBM 930')).toBe(AircraftClassId.turboprop);
    expect(named('FlyByWire A32NX')).toBe(AircraftClassId.jet);
    expect(named('Zlin Savage Cub')).toBe(AircraftClassId.ultralight);
    expect(named('Douglas DC-3')).toBe(AircraftClassId.turboprop);
    expect(aircraftClassFor({ title: 'Airbus A380 routes', medianLegNm: 2000 })).toBe(
      AircraftClassId.jet,
    );
  });

  it('takes a word of the description only when the legs fit its class', () => {
    expect(aircraftClassFor({ description: 'A bush trip', medianLegNm: 50 })).toBe(
      AircraftClassId.stol,
    );
    expect(aircraftClassFor({ description: 'A bush trip', medianLegNm: 120 })).toBe(
      AircraftClassId.lightPiston,
    );
    // "Bush" in a tour of 200 NM legs: a turboprop by its legs.
    expect(aircraftClassFor({ description: 'Bush flying', medianLegNm: 200 })).toBe(
      AircraftClassId.turboprop,
    );
    expect(aircraftClassFor({ description: 'Fly it with any Airbus', medianLegNm: 1300 })).toBe(
      AircraftClassId.jet,
    );
    expect(aircraftClassFor({ description: 'helicopter tour', medianLegNm: 30 })).toBe(
      AircraftClassId.helicopter,
    );
  });

  it('picks by the legs when nothing is said, a light piston when nothing is known', () => {
    expect(aircraftClassFor({ medianLegNm: 90 })).toBe(AircraftClassId.lightPiston);
    expect(aircraftClassFor({ medianLegNm: 300 })).toBe(AircraftClassId.regionalTurboprop);
    expect(aircraftClassFor({ medianLegNm: 5000 })).toBe(AircraftClassId.jet);
    expect(aircraftClassFor({ medianLegNm: 10 })).toBe(AircraftClassId.ultralight);
    expect(aircraftClassFor({ medianLegNm: null })).toBe(AircraftClassId.lightPiston);
  });
});

describe('medianLegNm', () => {
  it('is the middle great-circle leg of the plans with positions', () => {
    const at = (latitude: number) => ({
      ...plan('ZZAA', 'ZZBB').departure,
      latitude,
      longitude: 0,
    });
    const leg = (from: number, to: number) => ({
      ...plan('ZZAA', 'ZZBB'),
      departure: at(from),
      destination: at(to),
    });
    // One degree of latitude is 60 NM.
    expect(medianLegNm([leg(0, 1), leg(0, 2), leg(0, 4)])).toBeCloseTo(120, 0);
    expect(medianLegNm([leg(0, 1), leg(0, 3)])).toBeCloseTo(120, 0);
    expect(
      medianLegNm([{ ...leg(0, 1), destination: { ...at(1), latitude: Number.NaN } }]),
    ).toBeNull();
  });
});
