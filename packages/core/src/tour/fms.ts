/**
 * X-Plane flight plans (plan, section 13, "Other formats"): one FMS file of
 * the version 11 format per leg, for `Output/FMS plans/`, where the
 * aircraft's FMS and GPS units load them.
 *
 *   I
 *   1100 Version
 *   CYCLE 2612
 *   ADEP EDFE
 *   ADES EDFM
 *   NUMENR 2
 *   1 EDFE ADEP 364.000000 49.961250 8.643611
 *   1 EDFM ADES 309.000000 49.472500 8.514167
 *
 * Entry types: 1 airport, 2 NDB, 3 VOR, 11 fix, 28 latitude/longitude
 * point. The via column is ADEP, ADES, DRCT (direct) or the airway flown
 * to the entry. Altitudes are in feet: field elevation for airports.
 *
 * A leg with an IFR route (section 22) names its procedures as X-Plane
 * writes them, and the FMS loads them from its own navdata:
 *
 *   ADEP EDDS / DEPRWY RW25 / SID ETAS4B / SIDTRANS … /
 *   ADES EDDF / DESRWY RW25L / STAR SPES4B / STARTRANS … /
 *   APP I25L / APPTRANS CHA
 *
 * The SID's last fix is the SID's own, so the entries start after it.
 */
import { NavPointKind } from '../navdata/navdata.constants';
import type { IfrRoute } from '../navdata/navdata-types';
import type { Tour, TourLeg, TourStop } from './tour-types';
import { planIdents } from './waypoint-names';

export const FmsFormat = {
  extension: '.fms',
  version: 1100,
  /** X-Plane's folder for flight plans, below the installation. */
  folder: ['Output', 'FMS plans'],
  coordinateDecimals: 6,
  altitudeDecimals: 6,
} as const;

const EntryType = { airport: 1, ndb: 2, vor: 3, fix: 11, latLon: 28 } as const;
const PointEntryType = {
  [NavPointKind.fix]: EntryType.fix,
  [NavPointKind.vor]: EntryType.vor,
  [NavPointKind.ndb]: EntryType.ndb,
} as const;
const Via = { departure: 'ADEP', destination: 'ADES', direct: 'DRCT' } as const;

const MsPerDay = 86_400_000;
const AiracDays = 28;
/** AIRAC 2501 took effect on 23 January 2025. */
const AiracReference = Date.parse('2025-01-23T00:00:00Z');
const YearDigits = 100;
const CycleDigits = 2;
const LegNumberDigits = 2;

/** The AIRAC cycle in effect on a date, as FMS files name it ("2612"). */
export function airacCycle(at: Date): string {
  const cycles = Math.floor((at.getTime() - AiracReference) / (AiracDays * MsPerDay));
  const effective = new Date(AiracReference + cycles * AiracDays * MsPerDay);
  const year = effective.getUTCFullYear();
  const dayOfYear = Math.floor((effective.getTime() - Date.UTC(year, 0, 1)) / MsPerDay);
  const number = Math.floor(dayOfYear / AiracDays) + 1;
  return `${String(year % YearDigits).padStart(CycleDigits, '0')}${String(number).padStart(CycleDigits, '0')}`;
}

/** FMS idents have no spaces; X-Plane matches airports by ident and position. */
const fmsIdent = (ident: string): string => ident.replace(/\s+/g, '');

/** The code X-Plane's navdata has for an airport, when it is not the apt.dat ident. */
export type IcaoCodeOf = (ident: string) => string | null | undefined;

const IcaoShape = /^[A-Z]{4}$/;
const CodeShape = /^[A-Z0-9]{2,7}$/;

/**
 * An airport's code for the FMS from its apt.dat codes: the ICAO code,
 * else the FAA code. A scenery pack may leave `icao_code` empty and carry
 * the code as `faa_code` (Alaska by Air's Akutan, XPA000B: PAUT), and US
 * fields are in X-Plane's navdata by their FAA code (Chignik Lake, AK79:
 * A79). Checked against X-Plane 12's earth_aptmeta.dat: of the fields
 * whose ident and FAA code differ, 716 are known by the FAA code alone
 * and 6 by the ident alone.
 *
 * `navdataCodes`: the airports of X-Plane's navdata, where it was read. An
 * ident it has stays: which of two ICAO codes is in use depends on the
 * AIRAC cycle (Tashkent is UTTT in 2406 and UZTT in 2613).
 */
export function airportFmsCode(
  airport:
    | {
        readonly ident?: string;
        readonly icaoCode: string | null;
        readonly faaCode: string | null;
      }
    | undefined,
  navdataCodes?: ReadonlySet<string>,
): string | undefined {
  if (airport?.ident !== undefined && navdataCodes?.has(airport.ident) === true)
    return airport.ident;
  const codes = [airport?.icaoCode, airport?.faaCode].map((code) => code?.trim().toUpperCase());
  return (
    codes.find((code) => code !== undefined && IcaoShape.test(code)) ??
    codes.slice(1).find((code) => code !== undefined && CodeShape.test(code))
  );
}

/**
 * The ident X-Plane's FMS knows an airport by. An airport without an
 * ICAO-shaped ident of its own (XPA000B, AK79) is known to the FMS by its
 * ICAO or FAA code (PAUT, A79): with the apt.dat ident X-Plane refuses the
 * plan as having "an invalid destination airport". An ICAO-shaped ident
 * gives way to another ICAO code only (Khartoum, HSSS: HSSK), never to an
 * FAA code (Cold Bay, PACD: CDB).
 */
export function fmsAirportIdent(ident: string, icaoOf?: IcaoCodeOf): string {
  const code = icaoOf?.(ident)?.trim().toUpperCase();
  if (code === undefined) return ident;
  return (IcaoShape.test(ident) ? IcaoShape : CodeShape).test(code) ? code : ident;
}

function entry(
  type: number,
  ident: string,
  via: string,
  altitudeFeet: number,
  latitude: number,
  longitude: number,
): string {
  return [
    type,
    fmsIdent(ident),
    via,
    altitudeFeet.toFixed(FmsFormat.altitudeDecimals),
    latitude.toFixed(FmsFormat.coordinateDecimals),
    longitude.toFixed(FmsFormat.coordinateDecimals),
  ].join(' ');
}

function ifrEntries(route: IfrRoute): string[] {
  const points = route.sid === null ? route.points : route.points.slice(1);
  return points.map((point) =>
    entry(
      PointEntryType[point.kind],
      point.ident,
      point.airway ?? Via.direct,
      route.cruiseFeet,
      point.latitude,
      point.longitude,
    ),
  );
}

function ifrDeparture(route: IfrRoute): string[] {
  return [
    ...(route.departureRunway === null ? [] : [`DEPRWY ${route.departureRunway}`]),
    ...(route.sid === null ? [] : [`SID ${route.sid.name}`]),
    ...(route.sid?.transition == null ? [] : [`SIDTRANS ${route.sid.transition}`]),
  ];
}

function ifrArrival(route: IfrRoute): string[] {
  return [
    ...(route.arrivalRunway === null ? [] : [`DESRWY ${route.arrivalRunway}`]),
    ...(route.star === null ? [] : [`STAR ${route.star.name}`]),
    ...(route.star?.transition == null ? [] : [`STARTRANS ${route.star.transition}`]),
    ...(route.approach === null ? [] : [`APP ${route.approach.name}`]),
    ...(route.approach?.transition == null ? [] : [`APPTRANS ${route.approach.transition}`]),
  ];
}

/** The FMS file of one leg. */
export function legFms(
  from: TourStop,
  to: TourStop,
  leg: TourLeg,
  cycleAt: Date,
  icaoOf?: IcaoCodeOf,
): string {
  const route = leg.ifr;
  const idents = planIdents(leg.waypoints);
  const departure = fmsAirportIdent(from.ident, icaoOf);
  const destination = fmsAirportIdent(to.ident, icaoOf);
  const middle =
    route !== undefined
      ? ifrEntries(route)
      : leg.waypoints.map((point, index) =>
          entry(
            point.action !== undefined && point.ident !== null
              ? EntryType.airport
              : EntryType.latLon,
            point.action === undefined || point.ident === null
              ? (idents[index] as string)
              : fmsAirportIdent(point.ident, icaoOf),
            Via.direct,
            0,
            point.latitude,
            point.longitude,
          ),
        );
  const entries = [
    entry(
      EntryType.airport,
      departure,
      Via.departure,
      from.elevationFeet ?? 0,
      from.latitude,
      from.longitude,
    ),
    ...middle,
    entry(
      EntryType.airport,
      destination,
      Via.destination,
      to.elevationFeet ?? 0,
      to.latitude,
      to.longitude,
    ),
  ];
  return [
    'I',
    `${FmsFormat.version} Version`,
    `CYCLE ${route?.cycle ?? airacCycle(cycleAt)}`,
    `ADEP ${fmsIdent(departure)}`,
    ...(route === undefined ? [] : ifrDeparture(route)),
    `ADES ${fmsIdent(destination)}`,
    ...(route === undefined ? [] : ifrArrival(route)),
    `NUMENR ${entries.length}`,
    ...entries,
    '',
  ].join('\n');
}

export interface FmsFile {
  /** File name only, for example "alaska-loop-01-PAMR-PATK.fms". */
  readonly name: string;
  readonly content: string;
}

/** One FMS file per leg; `slug` starts every file name. */
export function tourFms(tour: Tour, slug: string, cycleAt: Date, icaoOf?: IcaoCodeOf): FmsFile[] {
  return tour.legs.map((leg, index) => {
    const from = tour.stops[index] as TourStop;
    const to = tour.stops[index + 1] as TourStop;
    const number = String(index + 1).padStart(LegNumberDigits, '0');
    return {
      name: `${slug}-${number}-${fmsIdent(from.ident)}-${fmsIdent(to.ident)}${FmsFormat.extension}`,
      content: legFms(from, to, leg, cycleAt, icaoOf),
    };
  });
}

/**
 * A plan's name in X-Plane's folder, by the codes of its airports alone
 * (UKKK-LBBG.fms), as the pilot looks for it in the FMS.
 */
export function fmsPlanName(plan: FmsFile): string {
  const code = (via: string): string =>
    new RegExp(`^${via} (\\S+)$`, 'm').exec(plan.content)?.[1] ?? '';
  return `${code(Via.departure)}-${code(Via.destination)}${FmsFormat.extension}`;
}

/** The same plan but for the AIRAC cycle it was written in. */
export function sameFmsPlan(a: string, b: string): boolean {
  const plan = (text: string): string => text.replace(/\r\n/g, '\n').replace(/^CYCLE .*$/m, '');
  return plan(a) === plan(b);
}
