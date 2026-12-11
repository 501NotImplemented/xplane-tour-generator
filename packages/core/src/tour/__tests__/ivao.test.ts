import { describe, expect, it } from 'vitest';
import { AircraftClasses, AircraftClassId } from '../../generator/generator.constants';
import { ivaoFlightPlan, ivaoFlightPlanLink, IvaoFlightPlanUrl } from '../ivao';
import { FlightRules } from '../tour.constants';
import type { Tour } from '../tour-types';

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
    const plan = ivaoFlightPlan(tour(AircraftClassId.lightPiston), 0);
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
    expect(ivaoFlightPlan(tour(AircraftClassId.lightPiston), 1)).toBeUndefined();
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
    const plan = ivaoFlightPlan({ ...ifrTour, legs } as unknown as Tour, 0);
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
    const plan = ivaoFlightPlan(tour(AircraftClassId.lightPiston), 0);
    if (plan === undefined) throw new Error('no plan');
    const url = new URL(ivaoFlightPlanLink(plan));
    expect(`${url.origin}${url.pathname}`).toBe(IvaoFlightPlanUrl);
    expect(JSON.parse(atob(url.searchParams.get('flightPlan') ?? ''))).toEqual(plan);
  });
});
