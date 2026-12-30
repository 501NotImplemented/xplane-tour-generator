import { describe, expect, it } from 'vitest';
import { AircraftClasses, AircraftClassId } from '../../generator/generator.constants';
import {
  icaoRoutePoint,
  ivaoFlightPlan,
  ivaoFlightPlanLink,
  IvaoFlightPlanUrl,
  routePlaceName,
} from '../ivao';
import { FlightRules } from '../tour.constants';
import type { Tour } from '../tour-types';

/** The day before the leg is planned. */
const dayBefore = new Date('2026-12-13T12:00:00.000Z');

const stop = (ident: string, name: string, elevationFeet: number) => ({
  ident,
  name,
  latitude: 50,
  longitude: 30,
  elevationFeet,
});

const tour = (classId: AircraftClassId, extra: Partial<Tour> = {}): Tour =>
  ({
    name: 'Київ – Львів',
    rules: { flightRules: FlightRules.vfr },
    aircraft: { classId, profile: AircraftClasses[classId] },
    stops: [stop('UKKK', 'Zhuliany', 587), stop('UA-0042', 'Поле Бровари', 400)],
    legs: [
      {
        from: 'UKKK',
        to: 'UA-0042',
        courseMagnetic: 270,
        rules: null,
        departAt: '2026-12-14T09:35:00.000Z',
        minutes: 47.4,
        alternates: [
          { ident: 'UKBB', name: 'Boryspil' },
          { ident: 'UA-7', name: 'Strip' },
          { ident: 'UKKM', name: 'Hostomel' },
        ],
      },
    ],
    ...extra,
  }) as unknown as Tour;

describe('IVAO flight plan', () => {
  it('fills what the tour knows, a strip as ZZZZ named in the remarks', () => {
    const plan = ivaoFlightPlan(tour(AircraftClassId.lightPiston), 0, dayBefore);
    expect(plan).toMatchObject({
      flightRules: 'V',
      flightType: 'G',
      aircraftWakeTurbulence: 'L',
      departureId: 'UKKK',
      arrivalId: 'ZZZZ',
      departureTime: 9 * 3600 + 35 * 60,
      cruisingSpeedType: 'N',
      cruisingSpeed: 110,
      altitudeType: 'A',
      route: 'DCT',
      eet: 47 * 60,
      alternativeId: 'UKBB',
      alternative2Id: 'UKKM',
    });
    expect(plan?.aircraftId).toBeUndefined();
    expect(plan?.remarks).toBe(
      'DEST/UA-0042 POLE BROVARY DOF/261214 RMK/KYIV - LVIV LEG 1 OF 1 X-PLANE TOUR GENERATOR',
    );
    expect(ivaoFlightPlan(tour(AircraftClassId.lightPiston), 1, dayBefore)).toBeUndefined();
  });

  // IVAO refuses it: "Departure Time or DOF in remarks must be in the future."
  it('departs in half an hour when the planned time is past or too close', () => {
    const at = (now: string) => {
      const plan = ivaoFlightPlan(tour(AircraftClassId.lightPiston), 0, new Date(now));
      return [plan?.departureTime, /DOF\/(\d+)/.exec(plan?.remarks ?? '')?.[1]];
    };
    const time = (hours: number, minutes: number) => (hours * 60 + minutes) * 60;
    // Planned for 09:35 on 14 December.
    expect(at('2026-12-14T09:05:00.000Z')).toEqual([time(9, 35), '261214']);
    expect(at('2026-12-14T09:20:00.000Z')).toEqual([time(9, 50), '261214']);
    expect(at('2026-12-30T16:01:10.000Z')).toEqual([time(16, 35), '261230']);
    // Past midnight, the date moves on as well.
    expect(at('2026-12-31T23:40:00.000Z')).toEqual([time(0, 10), '270101']);
  });

  it('routes a VFR leg through its waypoints, each as coordinates', () => {
    const base = tour(AircraftClassId.lightPiston);
    const [leg] = base.legs;
    if (leg === undefined) throw new Error('expected a leg');
    const bent = {
      ...base,
      legs: [
        {
          ...leg,
          waypoints: [
            { ident: null, name: 'Lake', latitude: 47.4334, longitude: 11.7166, radiusNm: 2 },
            { ident: 'LOWS', name: 'Salzburg', latitude: 47.79, longitude: 13.0, radiusNm: 3 },
            { ident: null, name: null, latitude: -33.95, longitude: -0.5, radiusNm: null },
          ],
        },
      ],
    } as Tour;
    expect(ivaoFlightPlan(bent, 0, dayBefore)?.route).toBe(
      'DCT 4726N01143E 4747N01300E 3357S00030W',
    );
  });

  it('writes a point as degrees and minutes', () => {
    expect(icaoRoutePoint(47.4, 12)).toBe('4724N01200E');
    expect(icaoRoutePoint(50.9999, 30.9999)).toBe('5100N03100E');
  });

  it('files an IFR route at a flight level, the type from the profile', () => {
    const ifrTour = tour(AircraftClassId.jet, {
      aircraft: {
        classId: AircraftClassId.jet,
        profile: AircraftClasses[AircraftClassId.jet],
        performance: { aircraftType: 'b738', cruiseKts: 452 },
      },
    } as Partial<Tour>);
    const legs = ifrTour.legs.map((leg) => ({
      ...leg,
      ifr: { cruiseFeet: 34_000, routeString: 'DCT KOVEL UL1 LUGAS' },
    }));
    const plan = ivaoFlightPlan({ ...ifrTour, legs } as unknown as Tour, 0, dayBefore);
    expect(plan).toMatchObject({
      flightRules: 'I',
      aircraftId: 'B738',
      cruisingSpeed: 452,
      altitudeType: 'F',
      altitude: 340,
      route: 'DCT KOVEL UL1 LUGAS',
    });
    expect(plan?.aircraftWakeTurbulence).toBeUndefined();
  });

  it('links to the form with the plan as base64 JSON', () => {
    const plan = ivaoFlightPlan(tour(AircraftClassId.lightPiston), 0, dayBefore);
    if (plan === undefined) throw new Error('no plan');
    const url = new URL(ivaoFlightPlanLink(plan));
    expect(`${url.origin}${url.pathname}`).toBe(IvaoFlightPlanUrl);
    expect(JSON.parse(atob(url.searchParams.get('flightPlan') ?? ''))).toEqual(plan);
  });
});

describe('IVAO flight plan, filled further by the caller', () => {
  const withWaypoints = () => {
    const base = tour(AircraftClassId.lightPiston);
    const [leg] = base.legs;
    if (leg === undefined) throw new Error('expected a leg');
    return {
      ...base,
      legs: [
        {
          ...leg,
          alternates: [],
          waypoints: [
            { ident: null, name: null, latitude: 49.83, longitude: 25.5, radiusNm: 2 },
            { ident: null, name: null, latitude: 49.95, longitude: 24.6, radiusNm: 2 },
            { ident: null, name: null, latitude: 50.08, longitude: 25.15, radiusNm: 2 },
          ],
        },
      ],
    } as Tour;
  };

  // Asked: alternates in the plan too (an imported tour keeps none of its own).
  it('takes the alternates found near the destination when the leg has none', () => {
    const plan = ivaoFlightPlan(withWaypoints(), 0, dayBefore, {
      alternates: ['UKKK', 'UA-7', 'UKBB', 'UKKM'],
    });
    // Not the departure (UKKK), not a strip without an ICAO code; the first two left.
    expect(plan).toMatchObject({ alternativeId: 'UKBB', alternative2Id: 'UKKM' });
  });

  it("keeps the leg's own alternates first", () => {
    const plan = ivaoFlightPlan(tour(AircraftClassId.lightPiston), 0, dayBefore, {
      alternates: ['UKLL'],
    });
    expect(plan).toMatchObject({ alternativeId: 'UKBB', alternative2Id: 'UKKM' });
  });

  // Asked: a VFR route by the nearest settlements' names instead of coordinates.
  it('names the waypoints by their settlements, coordinates where none was found', () => {
    const plan = ivaoFlightPlan(withWaypoints(), 0, dayBefore, {
      places: ['Novyi Oleksynets', undefined, 'Броди'],
    });
    expect(plan?.route).toBe('DCT NOVYI-OLEKSYNETS DCT 4957N02436E DCT BRODY');
  });

  it('writes a place as one word of plain capitals', () => {
    expect(routePlaceName('Ivano-Frankivsk')).toBe('IVANO-FRANKIVSK');
    expect(routePlaceName('Біла Церква')).toBe('BILA-TSERKVA');
    expect(routePlaceName('Saint-Étienne (Loire)')).toBe('SAINT-ETIENNE-LOIRE');
  });
});
