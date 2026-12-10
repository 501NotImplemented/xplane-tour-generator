import { describe, expect, it } from 'vitest';
import type { FlightRecord, TrackPoint } from '../flight-types';
import {
  FidelityLeftOut,
  FidelityPart,
  legReference,
  routeFidelity,
  type FidelityReference,
} from '../route-fidelity';

// Due east along latitude 50 from 20° to 22° (about 77 NM), via a point at 21°.
const reference: FidelityReference = {
  from: { ident: 'AAAA', latitude: 50, longitude: 20 },
  to: { ident: 'BBBB', latitude: 50, longitude: 22 },
  points: [{ ident: 'MIDDL', latitude: 50, longitude: 21 }],
  cruiseFeet: 9000,
  procedures: ['SID1A'],
};

/** A track along latitude `offset` degrees north of the route, at `feet`. */
function track(offset: number, feet: number): TrackPoint[] {
  return Array.from({ length: 21 }, (_, index): TrackPoint => {
    const onGround = index === 0 || index === 20 ? 1 : 0;
    return [
      index * 60,
      50 + (onGround === 1 ? 0 : offset),
      20 + index * 0.1,
      feet,
      150,
      90,
      onGround,
    ];
  });
}

const flight = (
  points: TrackPoint[],
  to = 'BBBB',
): Pick<FlightRecord, 'track' | 'departure' | 'arrival'> => ({
  track: points,
  departure: { latitude: 50, longitude: 20, ident: 'AAAA', name: null },
  arrival: { latitude: 50, longitude: 22, ident: to, name: null },
});

const part = (result: ReturnType<typeof routeFidelity>, name: FidelityPart) =>
  result.parts.find((entry) => entry.part === name);

describe('route fidelity', () => {
  it('gives the full mark to a flight on the route at the planned altitude', () => {
    const result = routeFidelity(flight(track(0, 9000)), reference);
    expect(result.score).toBe(100);
    expect(part(result, FidelityPart.waypoints)).toMatchObject({ passed: 1, total: 1, missed: [] });
    expect(result.offRoute).toEqual([]);
  });

  it('marks a flight off to one side, too low, landing elsewhere, and draws where it was off', () => {
    // 0.1° of latitude is 6 NM north of the route.
    const result = routeFidelity(flight(track(0.1, 7000), 'CCCC'), reference);
    const lateral = part(result, FidelityPart.lateral);
    expect(lateral?.meanNm).toBeCloseTo(6, 0);
    // The great circle bulges a little north of latitude 50: a bit under 6 NM.
    expect(lateral?.score).toBe(45);
    expect(part(result, FidelityPart.waypoints)).toMatchObject({ score: 0, missed: ['MIDDL'] });
    expect(part(result, FidelityPart.cruiseAltitude)).toMatchObject({
      score: 40,
      flownFeet: 7000,
      plannedFeet: 9000,
    });
    expect(part(result, FidelityPart.airports)).toMatchObject({
      score: 50,
      departure: true,
      arrival: false,
    });
    expect(result.score).toBe(Math.round((45 + 0 + 40 + 50) / 4));
    expect(result.offRoute).toEqual([{ fromSeconds: 60, toSeconds: 1140 }]);
  });

  it('leaves out what the reference cannot judge, with the reason', () => {
    const result = routeFidelity(flight(track(0, 3000)), {
      ...reference,
      points: [],
      cruiseFeet: null,
      procedures: [],
    });
    expect(part(result, FidelityPart.waypoints)?.leftOut).toBe(FidelityLeftOut.noWaypoints);
    expect(part(result, FidelityPart.cruiseAltitude)?.leftOut).toBe(
      FidelityLeftOut.noCruiseAltitude,
    );
    expect(part(result, FidelityPart.speed)?.leftOut).toBe(FidelityLeftOut.noSpeedReference);
    expect(part(result, FidelityPart.procedures)?.leftOut).toBe(FidelityLeftOut.noProcedures);
    expect(result.score).toBe(100);
    expect(
      part(routeFidelity(flight(track(0, 3000)), reference), FidelityPart.procedures)?.leftOut,
    ).toBe(FidelityLeftOut.noProcedureTracks);
  });

  it("takes a tour leg's airports and waypoints as the reference", () => {
    const stop = (ident: string, longitude: number) => ({
      ident,
      name: ident,
      latitude: 50,
      longitude,
      elevationFeet: null,
      isoCountry: null,
      role: 'stop',
    });
    const tour = {
      stops: [stop('AAAA', 20), stop('BBBB', 22)],
      legs: [
        {
          from: 'AAAA',
          to: 'BBBB',
          waypoints: [{ ident: 'MIDDL', name: null, latitude: 50, longitude: 21, radiusNm: 2 }],
        },
      ],
    } as unknown as Parameters<typeof legReference>[0];
    expect(legReference(tour, 0)).toEqual({
      from: { ident: 'AAAA', latitude: 50, longitude: 20 },
      to: { ident: 'BBBB', latitude: 50, longitude: 22 },
      points: [{ ident: 'MIDDL', latitude: 50, longitude: 21 }],
      cruiseFeet: null,
      procedures: [],
    });
    expect(legReference(tour, 1)).toBeUndefined();
  });
});
