import { describe, expect, it } from 'vitest';
import { LnmplnError, LnmplnWaypointType } from '../lnmpln';
import { FlightRules } from '../tour.constants';
import {
  PlanFileFormat,
  parseFms,
  parseGpx,
  parseMsfsPln,
  parsePlanFile,
  planFileFormat,
  planFileText,
  splitAtAirports,
} from '../plan-files';

// Made-up airports and points: none of this is real navdata.
const fms1100 = [
  'I',
  '1100 Version',
  'CYCLE 2612',
  'ADEP ZZAA',
  'ADES ZZBB',
  'NUMENR 4',
  '1 ZZAA ADEP 410.000000 48.100000 25.100000',
  '11 KILO DRCT 4500.000000 48.200000 25.300000',
  '28 +48.300_+025.400 DRCT 0.000000 48.300000 25.400000',
  '1 ZZBB ADES 980.000000 48.400000 25.600000',
].join('\r\n');

describe('parseFms', () => {
  it('reads a version 11 plan: airports at the ends, the rest as waypoints', () => {
    const plan = parseFms(fms1100);
    expect(plan.departure).toMatchObject({
      ident: 'ZZAA',
      type: LnmplnWaypointType.airport,
      latitude: 48.1,
      longitude: 25.1,
    });
    expect(plan.destination.ident).toBe('ZZBB');
    expect(plan.waypoints.map((point) => [point.ident, point.altitudeFeet])).toEqual([
      ['KILO', 4500],
      ['+48.300_+025.400', null],
    ]);
    expect(plan.flightRules).toBeNull();
  });

  it('reads version 3 entries, which have no via column', () => {
    const plan = parseFms(
      [
        'I',
        '3 version',
        '1',
        '2',
        '1 ZZAA 410.000000 48.100000 25.100000',
        '1 ZZBB 980.000000 48.400000 25.600000',
      ].join('\n'),
    );
    expect([plan.departure.ident, plan.destination.ident]).toEqual(['ZZAA', 'ZZBB']);
    expect(plan.waypoints).toEqual([]);
  });

  it('takes the airports from ADEP and ADES when the entries start after a SID', () => {
    const plan = parseFms(
      [
        'I',
        '1100 Version',
        'ADEP ZZAA',
        'SID ABC1A',
        'ADES ZZBB',
        '11 KILO DRCT 9000.000000 48.200000 25.300000',
        '11 LIMA DRCT 9000.000000 48.300000 25.400000',
      ].join('\n'),
    );
    expect(plan.departure).toMatchObject({ ident: 'ZZAA', latitude: 48.2 });
    expect(plan.destination).toMatchObject({ ident: 'ZZBB', latitude: 48.3 });
    expect(plan.waypoints.map((point) => point.ident)).toEqual(['KILO', 'LIMA']);
  });

  it('refuses text that is not an FMS plan, or one without airports at its ends', () => {
    expect(() => parseFms('hello')).toThrow(LnmplnError);
    expect(() =>
      parseFms(
        ['I', '1100 Version', '11 KILO DRCT 0 48.2 25.3', '11 LIMA DRCT 0 48.3 25.4'].join('\n'),
      ),
    ).toThrow(/start and end at an airport/);
  });
});

describe('parseGpx', () => {
  it('reads a route: named ends, points between them, unnamed ones numbered', () => {
    const plan = parseGpx(
      '<?xml version="1.0"?><gpx version="1.1"><rte>' +
        '<rtept lat="48.1" lon="25.1"><name>ZZAA</name></rtept>' +
        '<rtept lat="48.2" lon="25.3"><name>Old mill &amp; pond</name><ele>300</ele></rtept>' +
        '<rtept lat="48.3" lon="25.4"/>' +
        '<rtept lat="48.4" lon="25.6"><name>ZZBB</name></rtept>' +
        '</rte></gpx>',
    );
    expect([plan.departure.ident, plan.destination.ident]).toEqual(['ZZAA', 'ZZBB']);
    expect(plan.departure.type).toBe(LnmplnWaypointType.unknown);
    expect(plan.waypoints.map((point) => [point.ident, point.name, point.altitudeFeet])).toEqual([
      ['Oldmill&pond', 'Old mill & pond', 984],
      ['WP2', null, null],
    ]);
  });

  it('reads waypoints when there is no route', () => {
    const plan = parseGpx(
      '<gpx><wpt lat="48.1" lon="25.1"><name>ZZAA</name></wpt>' +
        '<wpt lat="48.4" lon="25.6"><name>ZZBB</name></wpt></gpx>',
    );
    expect(plan.destination.ident).toBe('ZZBB');
  });

  it('takes only the ends of a track', () => {
    const plan = parseGpx(
      '<gpx><trk><trkseg><trkpt lat="48.1" lon="25.1"/><trkpt lat="48.2" lon="25.2"/>' +
        '<trkpt lat="48.4" lon="25.6"/></trkseg></trk></gpx>',
    );
    expect(plan.departure).toMatchObject({ ident: '', latitude: 48.1, longitude: 25.1 });
    expect(plan.destination).toMatchObject({ latitude: 48.4, longitude: 25.6 });
    expect(plan.waypoints).toEqual([]);
  });

  it('refuses a GPX file with fewer than two points', () => {
    expect(() => parseGpx('<gpx><wpt lat="48.1" lon="25.1"/></gpx>')).toThrow(LnmplnError);
    expect(() => parseGpx('<kml/>')).toThrow(/Not a GPX file/);
  });
});

// Made-up airports and points, in the shape MSFS 2020 saves.
const waypoint = (id: string, type: string, position: string | null): string =>
  `<ATCWaypoint id="${id}"><ATCWaypointType>${type}</ATCWaypointType>` +
  (position === null ? '' : `<WorldPosition>${position}</WorldPosition>`) +
  `<ICAO><ICAOIdent>${id}</ICAOIdent></ICAO></ATCWaypoint>`;
const msfs = (body: string, head = ''): string =>
  '<?xml version="1.0" encoding="UTF-8"?><SimBase.Document Type="AceXML" version="1,0">' +
  `<FlightPlan.FlightPlan>${head}${body}</FlightPlan.FlightPlan></SimBase.Document>`;
const msfs2020 = msfs(
  waypoint('ZZAA', 'Airport', 'N48° 6\' 0.00",E25° 6\' 0.00",+000410.00') +
    waypoint('KILO', 'Intersection', 'N48° 12\' 0.00",E25° 18\' 0.00",+004500.00') +
    waypoint('Lake', 'User', 'S1° 30\' 0.00",W2° 15\' 0.00",+0000-2') +
    waypoint('ZZBB', 'Airport', 'N48° 24\' 0.00",E25° 36\' 0.00",+000980.00'),
  '<FPType>VFR</FPType><CruisingAlt>4500</CruisingAlt>',
);

describe('parseMsfsPln', () => {
  it('reads the airports at the ends and the points between, with their heights', () => {
    const plan = parseMsfsPln(msfs2020);
    expect(plan.departure).toMatchObject({ ident: 'ZZAA', latitude: 48.1, longitude: 25.1 });
    expect(plan.destination).toMatchObject({ ident: 'ZZBB', type: LnmplnWaypointType.airport });
    expect(plan.waypoints.map((point) => [point.ident, point.type, point.altitudeFeet])).toEqual([
      ['KILO', LnmplnWaypointType.waypoint, 4500],
      ['Lake', LnmplnWaypointType.user, null],
    ]);
    expect(plan.waypoints[1]).toMatchObject({ latitude: -1.5, longitude: -2.25 });
    expect(plan).toMatchObject({ flightRules: FlightRules.vfr, cruiseFeet: 4500 });
  });

  it('takes the ends from DepartureID and DestinationID when there are no waypoints (MSFS 2024)', () => {
    const plan = parseMsfsPln(
      msfs(
        '',
        '<DepartureID>ZZAA</DepartureID><DestinationID>ZZBB</DestinationID>' +
          '<DepartureLLA>N48° 6\' 0.00",E25° 6\' 0.00",+000410.00</DepartureLLA>',
      ),
    );
    expect(plan.departure).toMatchObject({ ident: 'ZZAA', latitude: 48.1 });
    expect(plan.destination.ident).toBe('ZZBB');
    expect(plan.destination.latitude).toBeNaN();
    expect(plan.flightRules).toBeNull();
  });

  it('keeps an airport without a position by its ident and leaves out other such points', () => {
    const plan = parseMsfsPln(
      msfs(
        waypoint('ZZAA', 'Airport', null) +
          waypoint('NOPOS', 'Intersection', null) +
          waypoint('ZZBB', 'Airport', null),
      ),
    );
    expect([plan.departure.ident, plan.destination.ident]).toEqual(['ZZAA', 'ZZBB']);
    expect(plan.waypoints).toEqual([]);
  });

  it('refuses what is not an MSFS plan, or one without airports at its ends', () => {
    expect(() => parseMsfsPln('<LittleNavmap/>')).toThrow(/Microsoft Flight Simulator/);
    expect(() =>
      parseMsfsPln(msfs(waypoint('KILO', 'Intersection', 'N1° 0\' 0",E1° 0\' 0"'))),
    ).toThrow(LnmplnError);
  });

  it('reads a Little Navmap plan saved under a .pln name', () => {
    const lnm =
      '<LittleNavmap><Flightplan><Waypoints>' +
      '<Waypoint><Ident>ZZAA</Ident><Type>AIRPORT</Type><Pos Lon="25.1" Lat="48.1"/></Waypoint>' +
      '<Waypoint><Ident>ZZBB</Ident><Type>AIRPORT</Type><Pos Lon="25.6" Lat="48.4"/></Waypoint>' +
      '</Waypoints></Flightplan></LittleNavmap>';
    expect(parsePlanFile('leg.pln', lnm).destination.ident).toBe('ZZBB');
  });
});

describe('splitAtAirports', () => {
  it('cuts a one-file tour at the airports between its ends', () => {
    const plan = parseMsfsPln(
      msfs(
        waypoint('ZZAA', 'Airport', 'N48° 6\' 0",E25° 6\' 0"') +
          waypoint('KILO', 'Intersection', 'N48° 12\' 0",E25° 18\' 0"') +
          waypoint('ZZCC', 'Airport', 'N48° 18\' 0",E25° 24\' 0"') +
          waypoint('ZZBB', 'Airport', 'N48° 24\' 0",E25° 36\' 0"'),
      ),
    );
    const legs = splitAtAirports(plan);
    expect(legs.map((leg) => [leg.departure.ident, leg.destination.ident])).toEqual([
      ['ZZAA', 'ZZCC'],
      ['ZZCC', 'ZZBB'],
    ]);
    expect(legs[0]?.waypoints.map((point) => point.ident)).toEqual(['KILO']);
    expect(splitAtAirports(parseFms(fms1100))).toHaveLength(1);
  });

  it('makes no leg of an airport written twice in a row', () => {
    const plan = parseMsfsPln(
      msfs(
        waypoint('ZZAA', 'Airport', 'N48° 6\' 0",E25° 6\' 0"') +
          waypoint('ZZCC', 'Airport', 'N48° 18\' 0",E25° 24\' 0"') +
          waypoint('ZZCC', 'Airport', 'N48° 18\' 0",E25° 24\' 0"') +
          waypoint('ZZBB', 'Airport', 'N48° 24\' 0",E25° 36\' 0"') +
          waypoint('ZZBB', 'Airport', 'N48° 24\' 0",E25° 36\' 0"'),
      ),
    );
    expect(
      splitAtAirports(plan).map((leg) => [leg.departure.ident, leg.destination.ident]),
    ).toEqual([
      ['ZZAA', 'ZZCC'],
      ['ZZCC', 'ZZBB'],
    ]);
  });
});

describe('planFileText', () => {
  it('reads UTF-16 with a byte order mark, and UTF-8 otherwise', () => {
    const utf16 = new Uint8Array([0xff, 0xfe, 0x3c, 0x00, 0x61, 0x00]);
    expect(planFileText(utf16)).toBe('<a');
    expect(planFileText(new TextEncoder().encode('Zürich'))).toBe('Zürich');
  });
});

describe('parsePlanFile', () => {
  it('tells the format by the extension, else by the content', () => {
    expect(planFileFormat('a.FMS', '')).toBe(PlanFileFormat.fms);
    expect(planFileFormat('a.gpx', '')).toBe(PlanFileFormat.gpx);
    expect(planFileFormat('plan', fms1100)).toBe(PlanFileFormat.fms);
    expect(planFileFormat('plan', '<gpx></gpx>')).toBe(PlanFileFormat.gpx);
    expect(planFileFormat('plan', '<LittleNavmap/>')).toBe(PlanFileFormat.lnmpln);
    expect(planFileFormat('a.PLN', '')).toBe(PlanFileFormat.msfs);
    expect(planFileFormat('plan', msfs2020)).toBe(PlanFileFormat.msfs);
    expect(planFileFormat('plan.txt', 'text')).toBeUndefined();
  });

  it('reads each format, and names the supported ones when it cannot', () => {
    expect(parsePlanFile('leg.fms', fms1100).destination.ident).toBe('ZZBB');
    expect(() => parsePlanFile('leg.txt', 'text')).toThrow(/\.lnmpln, \.fms, \.gpx or MSFS \.pln/);
  });
});
