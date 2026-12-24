import { describe, expect, it } from 'vitest';
import { FlightRules } from '../tour.constants';
import {
  LnmplnError,
  LnmplnWaypointType,
  legCruiseFeet,
  legLnmpln,
  parseLnmpln,
  planWaypoints,
  tourLnmpln,
} from '../lnmpln';
import type { Tour, TourLeg, TourStop } from '../tour-types';
import { IfrRouteFixture } from './ifr-route.fixture';

const stop = (
  ident: string,
  name: string,
  latitude: number,
  longitude: number,
  elevation: number,
) => ({ ident, name, latitude, longitude, elevationFeet: elevation }) as TourStop;
const from = stop('EDFE', 'Frankfurt-Egelsbach', 49.96125, 8.643611, 384);
const to = stop('EDFM', 'Mannheim City', 49.4725, 8.514167, 309);
const leg = {
  courseMagnetic: 186,
  rules: null,
  alternates: [
    {
      ident: 'EDFZ',
      name: 'Mainz-Finthen',
      latitude: 49.969,
      longitude: 8.147,
    },
  ],
  waypoints: [
    { ident: 'DARMS', name: 'Darmstadt & Co', latitude: 49.87, longitude: 8.65, radiusNm: 1 },
    { ident: null, name: null, latitude: 49.6, longitude: 8.6, radiusNm: null },
  ],
} as unknown as TourLeg;
const at = new Date('2026-12-05T10:00:00.123Z');
const options = {
  tourName: 'Hessen <loop>',
  index: 0,
  legCount: 3,
  flightRules: FlightRules.vfr,
  createdAt: at,
};

describe('Little Navmap plans', () => {
  it('picks the semicircular level, kept in the leg band', () => {
    // 186° magnetic: even thousands plus 500, at least 2000 ft above 384 ft.
    expect(legCruiseFeet(from, to, leg, FlightRules.vfr)).toBe(4500);
    expect(legCruiseFeet(from, to, leg, FlightRules.ifr)).toBe(4000);
    const banded = { ...leg, rules: { altitudeBand: { minFeet: null, maxFeet: 3000 } } };
    expect(legCruiseFeet(from, to, banded, FlightRules.vfr)).toBe(3000);
  });

  it('clears the highest ground on the way by 1,000 ft', () => {
    expect(legCruiseFeet(from, to, leg, FlightRules.vfr, 4229)).toBe(6500);
    expect(legCruiseFeet(from, to, leg, FlightRules.ifr, 4229)).toBe(6000);
    // 500 ft below the VFR level would be too low: the next one the same way.
    expect(legCruiseFeet(from, to, leg, FlightRules.ifr, 5300)).toBe(8000);
    // Above every VFR level: still not into the ground.
    expect(legCruiseFeet(from, to, leg, FlightRules.vfr, 14_000)).toBe(15_000);
    expect(legLnmpln(from, to, leg, { ...options, groundUnknown: true })).toContain(
      'EDFE to EDFM. Cruise altitude not checked against the terrain</Comment>',
    );
    expect(legLnmpln(from, to, leg, { ...options, highestGroundFeet: 4229 })).toContain(
      '<CruisingAlt>6500</CruisingAlt>',
    );
  });

  it('writes a plan Little Navmap reads', () => {
    const xml = legLnmpln(from, to, leg, options);
    expect(xml).toContain('<FlightplanType>VFR</FlightplanType>');
    expect(xml).toContain('<CruisingAlt>4500</CruisingAlt>');
    expect(xml).toContain('<CruisingAltF>4500.00000000</CruisingAltF>');
    expect(xml).toContain('<Comment>Hessen &lt;loop&gt;, leg 1 of 3: EDFE to EDFM</Comment>');
    expect(xml).toContain('<CreationDate>2026-12-05T10:00:00Z</CreationDate>');
    expect(xml).toContain('<Name>Darmstadt &amp; Co</Name>');
    expect(xml).toContain('<Ident>WP2</Ident>');
    expect(xml).toContain('<Pos Lon="8.643611" Lat="49.961250" Alt="384.00"/>');
    // Alternates come before the waypoints, as the schema orders them.
    expect(xml.indexOf('<Alternates>')).toBeLessThan(xml.indexOf('<Waypoints>'));
  });

  it('writes the procedures and airways of an IFR route', () => {
    const xml = legLnmpln(from, to, { ...leg, ifr: IfrRouteFixture } as TourLeg, options);
    expect(xml).toContain('<FlightplanType>IFR</FlightplanType>');
    expect(xml).toContain('<CruisingAlt>25000</CruisingAlt>');
    expect(xml).toMatch(/<SID>\s*<Name>DEP1A<\/Name>\s*<Runway>25<\/Runway>\s*<\/SID>/);
    expect(xml).toMatch(
      /<STAR>\s*<Name>ARR1A<\/Name>\s*<Runway>27L<\/Runway>\s*<Transition>EAST1<\/Transition>/,
    );
    expect(xml).toContain('<ARINC>I27L-Y</ARINC>');
    expect(xml).toContain('<Type>ILS</Type>');
    expect(xml).toContain('<Suffix>Y</Suffix>');
    expect(xml).toMatch(
      /<Ident>VOR<\/Ident>\s*<Region>ZZ<\/Region>\s*<Airway>UL1<\/Airway>\s*<Type>VOR<\/Type>/,
    );
    // The procedures come before the alternates and waypoints.
    expect(xml.indexOf('<Procedures>')).toBeLessThan(xml.indexOf('<Alternates>'));
    const plan = parseLnmpln(xml);
    expect(plan.flightRules).toBe(FlightRules.ifr);
    expect(plan.waypoints.map((point) => point.ident)).toEqual(['WEST1', 'VOR', 'EAST1']);
  });

  it('writes a touch and go as an airport', () => {
    const touch = {
      ...leg,
      waypoints: [
        {
          ident: 'EDFZ',
          name: 'Mainz',
          latitude: 49.969,
          longitude: 8.147,
          radiusNm: null,
          action: 'touch-and-go' as const,
        },
      ],
    } as unknown as TourLeg;
    const plan = parseLnmpln(legLnmpln(from, to, touch, options));
    expect(plan.waypoints).toEqual([
      expect.objectContaining({ ident: 'EDFZ', type: LnmplnWaypointType.airport }),
    ]);
  });

  it('reads back what it wrote', () => {
    const plan = parseLnmpln(legLnmpln(from, to, leg, options));
    expect(plan.flightRules).toBe(FlightRules.vfr);
    expect(plan.cruiseFeet).toBe(4500);
    expect(plan.departure).toMatchObject({ ident: 'EDFE', name: 'Frankfurt-Egelsbach' });
    expect(plan.destination.ident).toBe('EDFM');
    expect(plan.alternates).toEqual(['EDFZ']);
    expect(planWaypoints(plan)).toEqual([
      { ident: 'DARMS', name: 'Darmstadt & Co', latitude: 49.87, longitude: 8.65, radiusNm: null },
      { ident: 'WP2', name: null, latitude: 49.6, longitude: 8.6, radiusNm: null },
    ]);
  });

  it('makes freely named points into idents a tour keeps, and thins very long routes', () => {
    const point = (ident: string, name: string | null = null) => ({
      name,
      ident,
      type: LnmplnWaypointType.user,
      latitude: 49,
      longitude: 8,
      altitudeFeet: null,
    });
    const plan = parseLnmpln(legLnmpln(from, to, leg, options));
    const named = planWaypoints({
      ...plan,
      waypoints: [
        point('Lake Tahoe'),
        point('N47.5/W122.25 long name'),
        point('...'),
        point('OK', 'Ok'),
      ],
    });
    expect(named.map((waypoint) => [waypoint.ident, waypoint.name])).toEqual([
      ['Lake-Tahoe', 'Lake Tahoe'],
      ['N47-5-W122-2', 'N47.5/W122.25 long name'],
      ['WP3', '...'],
      ['OK', 'Ok'],
    ]);
    const long = planWaypoints({
      ...plan,
      waypoints: Array.from({ length: 121 }, (_, index) => point(`P${index}`)),
    });
    expect(long).toHaveLength(60);
    expect([long[0]?.ident, long.at(-1)?.ident]).toEqual(['P0', 'P120']);
  });

  it('leaves out the airports a plan repeats among its waypoints', () => {
    const plan = parseLnmpln(legLnmpln(from, to, leg, options));
    const point = (ident: string, latitude: number, longitude: number) => ({
      name: null,
      ident,
      type: LnmplnWaypointType.user,
      latitude,
      longitude,
      altitudeFeet: null,
    });
    const kept = planWaypoints({
      ...plan,
      waypoints: [
        point('EDFE', 49.96125, 8.643611),
        point('dep', 49.9614, 8.6437),
        point('LAKE', 49.7, 8.6),
        point('app', 49.4726, 8.5142),
        point('EDFM', 49.4725, 8.514167),
      ],
    });
    expect(kept.map((waypoint) => waypoint.ident)).toEqual(['LAKE']);
  });

  it('reads a plan saved by Little Navmap', () => {
    const plan = parseLnmpln(`<?xml version="1.0" encoding="UTF-8"?>
<LittleNavmap xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
  <Flightplan>
    <Header>
      <FlightplanType>IFR</FlightplanType>
      <CruisingAlt>10000</CruisingAlt>
      <Comment>A &quot;test&quot;</Comment>
    </Header>
    <SimData Cycle="2306">XP12</SimData>
    <Waypoints>
      <Waypoint>
        <Name>Bembridge</Name>
        <Ident>EGHJ</Ident>
        <Type>AIRPORT</Type>
        <Pos Lon="-1.078333" Lat="50.678055" Alt="55.00"/>
      </Waypoint>
      <Waypoint>
        <Ident>SAM</Ident>
        <Region>EG</Region>
        <Type>VOR</Type>
        <Pos Lon="-1.345222" Lat="50.955250" Alt="10000.00"/>
      </Waypoint>
      <Waypoint>
        <Name>Wick</Name>
        <Ident>EGPC</Ident>
        <Type>AIRPORT</Type>
        <Pos Lon="-3.093055" Lat="58.458889" Alt="126.00"/>
      </Waypoint>
    </Waypoints>
  </Flightplan>
</LittleNavmap>`);
    expect(plan.flightRules).toBe(FlightRules.ifr);
    expect(plan.cruiseFeet).toBe(10000);
    expect(plan.waypoints).toEqual([
      {
        name: null,
        ident: 'SAM',
        type: 'VOR',
        latitude: 50.95525,
        longitude: -1.345222,
        altitudeFeet: 10000,
      },
    ]);
  });

  it('refuses files that are not plans from airport to airport', () => {
    expect(() => parseLnmpln('<gpx></gpx>')).toThrow(LnmplnError);
    expect(() =>
      parseLnmpln(`<LittleNavmap><Flightplan><Header/><Waypoints>
        <Waypoint><Ident>WP1</Ident><Type>USER</Type><Pos Lon="1" Lat="2" Alt="0"/></Waypoint>
        <Waypoint><Ident>UKHP</Ident><Type>AIRPORT</Type><Pos Lon="3" Lat="4" Alt="0"/></Waypoint>
      </Waypoints></Flightplan></LittleNavmap>`),
    ).toThrow(/start and end at an airport/);
  });

  it('names one file per leg', () => {
    const tour = {
      name: 'Hessen',
      rules: { flightRules: FlightRules.any },
      stops: [from, to, from],
      legs: [leg, { ...leg, courseMagnetic: 6 }],
    } as unknown as Tour;
    const files = tourLnmpln(tour, 'hessen', at);
    expect(files.map((file) => file.name)).toEqual([
      'hessen-01-EDFE-EDFM.lnmpln',
      'hessen-02-EDFM-EDFE.lnmpln',
    ]);
    expect(files[1]?.content).toContain('leg 2 of 2: EDFM to EDFE');
    expect(files[1]?.content).toContain('<FlightplanType>VFR</FlightplanType>');
  });
});
