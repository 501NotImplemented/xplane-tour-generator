/**
 * Flight plan files a tour can start from (plan, Phase 3, "imported
 * FMS/GPX routes as a start"): Little Navmap `.lnmpln`, X-Plane `.fms` and
 * GPX. Each file is one leg; every format is read into the same plan as a
 * Little Navmap file, so the import works the route out the same way.
 *
 * X-Plane FMS, version 11 (`1100 Version`) and the older version 3:
 *
 *   1 EDFE ADEP 364.000000 49.961250 8.643611    type ident via alt lat lon
 *   1 EDFE 364.000000 49.961250 8.643611         type ident alt lat lon (v3)
 *
 * Type 1 is an airport. The first and the last entry are the leg's
 * airports; `ADEP` and `ADES` name them when the entries start or end
 * elsewhere (after a SID, before a STAR).
 *
 * Microsoft Flight Simulator `.pln` (2020 and 2024): `ATCWaypoint`s with a
 * type (Airport, VOR, NDB, Intersection, User) and a `WorldPosition` such
 * as `N47° 15' 33.12",W122° 30' 0.00",+000100.00`. Plans of MSFS 2024 may
 * leave the positions out, or carry only `DepartureID` and
 * `DestinationID`: an airport without a position is then found by its
 * ident alone (its latitude and longitude are NaN; it is not a leg's
 * waypoint), and any other point without one is left out.
 *
 * GPX: a route (`rte`/`rtept`), else waypoints (`wpt`), else a track
 * (`trk`/`trkpt`). Points carry `lat` and `lon`, and a `name` as the ident.
 * GPX does not say which points are airports: the ends are looked up by
 * name, else as the airport nearest to them. A track is a flown path, so
 * only its ends are taken.
 */
import {
  LnmplnError,
  LnmplnErrorCode,
  LnmplnFormat,
  LnmplnWaypointType,
  parseLnmpln,
  type LnmplnPlan,
  type LnmplnPoint,
} from './lnmpln';
import { FlightRules } from './tour.constants';

export const PlanFileFormat = {
  lnmpln: LnmplnFormat.extension,
  fms: '.fms',
  gpx: '.gpx',
  msfs: '.pln',
} as const;
export type PlanFileFormat = (typeof PlanFileFormat)[keyof typeof PlanFileFormat];

/** Extensions for a file picker. */
export const PlanFileExtensions: readonly string[] = Object.values(PlanFileFormat);

/** A plan file is read up to this size; GPX tracks are long. */
export const PlanFileMaxBytes = 5_000_000;

const FmsAirport = 1;
const FmsVersion3 = 3;
/** `I` (or `A`) and the version line. */
const FmsHeaderLines = 2;
const MinPoints = 2;
const MetresPerFoot = 0.3048;
/** Entry lines: type ident [via] altitude latitude longitude. */
const FmsEntry1100 = /^(\d+)\s+(\S+)\s+(\S+)\s+(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)\s*$/;
const FmsEntry3 = /^(\d+)\s+(\S+)\s+(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)\s*$/;

interface FmsEntry {
  readonly type: number;
  readonly ident: string;
  readonly altitudeFeet: number;
  readonly latitude: number;
  readonly longitude: number;
}

const notAPlan = (what: string): LnmplnError =>
  new LnmplnError(LnmplnErrorCode.notAPlan, `Not ${what}.`);
const noEnds = (): LnmplnError =>
  new LnmplnError(LnmplnErrorCode.noAirports, 'The plan must start and end at an airport.');

function point(
  ident: string,
  type: string,
  latitude: number,
  longitude: number,
  altitudeFeet: number | null,
  name: string | null = null,
): LnmplnPoint {
  return { name, ident, type, latitude, longitude, altitudeFeet };
}

/** Reads an X-Plane `.fms` file (version 11 or 3). */
export function parseFms(text: string): LnmplnPlan {
  const lines = text.split(/\r?\n/).map((line) => line.trim());
  const version = Number(/^(\d+)\s+version$/i.exec(lines[1] ?? '')?.[1]);
  if (!/^[IA]$/.test(lines[0] ?? '') || !Number.isFinite(version)) {
    throw notAPlan('an X-Plane FMS flight plan');
  }
  const header = (key: string): string | undefined =>
    lines
      .find((line) => line.startsWith(`${key} `))
      ?.slice(key.length + 1)
      .trim() || undefined;
  const entries: FmsEntry[] = [];
  for (const line of lines.slice(FmsHeaderLines)) {
    if (version === FmsVersion3) {
      const match = FmsEntry3.exec(line);
      if (match !== null) {
        entries.push({
          type: Number(match[1]),
          ident: match[2] ?? '',
          altitudeFeet: Number(match[3]),
          latitude: Number(match[4]),
          longitude: Number(match[5]),
        });
      }
      continue;
    }
    const match = FmsEntry1100.exec(line);
    if (match !== null) {
      entries.push({
        type: Number(match[1]),
        ident: match[2] ?? '',
        altitudeFeet: Number(match[4]),
        latitude: Number(match[5]),
        longitude: Number(match[6]),
      });
    }
  }
  const first = entries[0];
  const last = entries.at(-1);
  if (first === undefined || last === undefined) throw noEnds();
  const end = (entry: FmsEntry, named: string | undefined): LnmplnPoint | undefined => {
    if (entry.type === FmsAirport && (named === undefined || named === entry.ident)) {
      return point(entry.ident, LnmplnWaypointType.airport, entry.latitude, entry.longitude, null);
    }
    // The entries start after a SID or end before a STAR: the airport is
    // named in the header; the nearest entry stands in for its position.
    return named === undefined
      ? undefined
      : point(named, LnmplnWaypointType.airport, entry.latitude, entry.longitude, null);
  };
  const departure = end(first, header('ADEP'));
  const destination = end(last, header('ADES'));
  if (departure === undefined || destination === undefined) throw noEnds();
  const middle = entries.slice(
    first.type === FmsAirport ? 1 : 0,
    last.type === FmsAirport ? -1 : undefined,
  );
  return {
    flightRules: null,
    cruiseFeet: null,
    departure,
    destination,
    waypoints: middle.map((entry) =>
      point(
        entry.ident,
        entry.type === FmsAirport ? LnmplnWaypointType.airport : LnmplnWaypointType.waypoint,
        entry.latitude,
        entry.longitude,
        entry.altitudeFeet > 0 ? entry.altitudeFeet : null,
      ),
    ),
    alternates: [],
  };
}

const Entities: Readonly<Record<string, string>> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
};
const decode = (text: string): string =>
  text.replace(/&(amp|lt|gt|quot|apos);/g, (_whole, entity: string) => Entities[entity] ?? '');

function gpxPoints(xml: string, tag: string): LnmplnPoint[] {
  const pattern = new RegExp(`<${tag}\\s([^>]*?)(?:/>|>([\\s\\S]*?)</${tag}>)`, 'g');
  const found: LnmplnPoint[] = [];
  for (const match of xml.matchAll(pattern)) {
    const attributes = match[1] ?? '';
    const latitude = Number(/\slat="([^"]*)"/.exec(` ${attributes}`)?.[1]);
    const longitude = Number(/\slon="([^"]*)"/.exec(` ${attributes}`)?.[1]);
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) continue;
    const body = match[2] ?? '';
    const name = decode(/<name>([\s\S]*?)<\/name>/.exec(body)?.[1]?.trim() ?? '');
    const elevation = Number(/<ele>([\s\S]*?)<\/ele>/.exec(body)?.[1]);
    found.push(
      point(
        name.replace(/\s+/g, ''),
        LnmplnWaypointType.unknown,
        latitude,
        longitude,
        // GPX elevations are in metres.
        Number.isFinite(elevation) ? Math.round(elevation / MetresPerFoot) : null,
        name === '' ? null : name,
      ),
    );
  }
  return found;
}
/** Reads a GPX file: its first route, else its waypoints, else its track. */
export function parseGpx(xml: string): LnmplnPlan {
  if (!/<gpx[\s/>]/.test(xml)) throw notAPlan('a GPX file');
  const route = /<rte[\s>][\s\S]*?<\/rte>/.exec(xml)?.[0];
  const fromRoute = route === undefined ? [] : gpxPoints(route, 'rtept');
  const waypoints = fromRoute.length >= MinPoints ? fromRoute : gpxPoints(xml, 'wpt');
  const isTrack = waypoints.length < MinPoints;
  const points = isTrack ? gpxPoints(xml, 'trkpt') : waypoints;
  const departure = points[0];
  const destination = points.at(-1);
  if (departure === undefined || destination === undefined || points.length < MinPoints) {
    throw noEnds();
  }
  return {
    flightRules: null,
    cruiseFeet: null,
    departure,
    destination,
    waypoints: isTrack
      ? []
      : points
          .slice(1, -1)
          .map((entry, index) =>
            entry.ident === '' ? { ...entry, ident: `WP${index + 1}` } : entry,
          ),
    alternates: [],
  };
}

const MsfsTypes: Readonly<Record<string, string>> = {
  airport: LnmplnWaypointType.airport,
  vor: LnmplnWaypointType.vor,
  ndb: LnmplnWaypointType.ndb,
  intersection: LnmplnWaypointType.waypoint,
  user: LnmplnWaypointType.user,
};
const MinutesPerDegree = 60;
const SecondsPerDegree = 3600;
/** `N47° 15' 33.12"`: hemisphere, degrees, minutes, seconds. */
const MsfsAngle = /^\s*([NSEW])\s*(\d+)\D+(\d+)\D+([\d.]+)/;
/** `+000100.00`; some exporters write `+0000-2`. */
const MsfsAltitude = /^\s*([+-]?\d+(?:\.\d+)?)/;

function msfsTag(xml: string, tag: string): string | null {
  const match = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`).exec(xml);
  return match === null ? null : decode((match[1] ?? '').trim());
}

function msfsAngle(text: string): number {
  const match = MsfsAngle.exec(text);
  if (match === null) return Number(text);
  const value =
    Number(match[2]) + Number(match[3]) / MinutesPerDegree + Number(match[4]) / SecondsPerDegree;
  return match[1] === 'S' || match[1] === 'W' ? -value : value;
}

/** A `WorldPosition` (or `DepartureLLA`): latitude, longitude and feet; null if unreadable. */
function msfsPosition(
  text: string | null,
): { latitude: number; longitude: number; altitudeFeet: number | null } | null {
  if (text === null || text === '') return null;
  const [lat = '', lon = '', alt = ''] = text.split(',');
  const latitude = msfsAngle(lat);
  const longitude = msfsAngle(lon);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  const feet = Number(MsfsAltitude.exec(alt)?.[1]);
  return { latitude, longitude, altitudeFeet: Number.isFinite(feet) && feet > 0 ? feet : null };
}

/** Reads a Microsoft Flight Simulator `.pln` file (MSFS 2020 or 2024). */
export function parseMsfsPln(xml: string): LnmplnPlan {
  const plan = /<FlightPlan\.FlightPlan(?:\s[^>]*)?>([\s\S]*?)<\/FlightPlan\.FlightPlan>/.exec(
    xml,
  )?.[1];
  if (!/<SimBase\.Document[\s>]/.test(xml) || plan === undefined) {
    throw notAPlan('a Microsoft Flight Simulator flight plan');
  }
  const points: LnmplnPoint[] = [];
  for (const match of plan.matchAll(/<ATCWaypoint(\s[^>]*)?>([\s\S]*?)<\/ATCWaypoint>/g)) {
    const body = match[2] ?? '';
    const type =
      MsfsTypes[(msfsTag(body, 'ATCWaypointType') ?? '').toLowerCase()] ?? LnmplnWaypointType.user;
    const ident = (
      msfsTag(body, 'ICAOIdent') ?? decode(/\sid="([^"]*)"/.exec(match[1] ?? '')?.[1] ?? '')
    ).trim();
    const position = msfsPosition(msfsTag(body, 'WorldPosition'));
    if (position !== null) {
      points.push(point(ident, type, position.latitude, position.longitude, position.altitudeFeet));
    } else if (type === LnmplnWaypointType.airport && ident !== '') {
      points.push(point(ident, type, Number.NaN, Number.NaN, null));
    }
  }
  const end = (tag: 'Departure' | 'Destination', candidate: LnmplnPoint | undefined) => {
    if (candidate?.type === LnmplnWaypointType.airport) return candidate;
    const ident = msfsTag(plan, `${tag}ID`) ?? '';
    if (ident === '') return undefined;
    const position = msfsPosition(msfsTag(plan, `${tag}LLA`));
    return point(
      ident,
      LnmplnWaypointType.airport,
      position?.latitude ?? Number.NaN,
      position?.longitude ?? Number.NaN,
      null,
    );
  };
  const departure = end('Departure', points[0]);
  const destination = end('Destination', points.at(-1));
  if (departure === undefined || destination === undefined) throw noEnds();
  const middle = points.slice(
    points[0] === departure ? 1 : 0,
    points.length > 1 && points.at(-1) === destination ? -1 : undefined,
  );
  const rules = (msfsTag(plan, 'FPType') ?? '').toUpperCase();
  const cruise = Number(msfsTag(plan, 'CruisingAlt'));
  return {
    flightRules: rules === 'IFR' ? FlightRules.ifr : rules === 'VFR' ? FlightRules.vfr : null,
    cruiseFeet: Number.isFinite(cruise) && cruise > 0 ? cruise : null,
    departure,
    destination,
    // Airports without a position stay: splitAtAirports cuts the plan at them.
    waypoints: middle,
    alternates: [],
  };
}

/**
 * A plan that stops at airports on its way, cut there into one plan per
 * leg (community tours often come as one file). A plan without airports
 * between its ends is returned as it is.
 */
const sameAirport = (a: LnmplnPoint, b: LnmplnPoint): boolean =>
  a.ident.toUpperCase() === b.ident.toUpperCase();

export function splitAtAirports(plan: LnmplnPlan): LnmplnPlan[] {
  const legs: LnmplnPlan[] = [];
  let from = plan.departure;
  let between: LnmplnPoint[] = [];
  for (const entry of plan.waypoints) {
    if (entry.type !== LnmplnWaypointType.airport) {
      between.push(entry);
      continue;
    }
    // The same airport written twice in a row is no leg: nothing is flown.
    if (sameAirport(entry, from) && between.length === 0) continue;
    legs.push({ ...plan, departure: from, destination: entry, waypoints: between });
    from = entry;
    between = [];
  }
  const repeated = sameAirport(plan.destination, from) && between.length === 0;
  if (!(repeated && legs.length > 0)) {
    legs.push({ ...plan, departure: from, destination: plan.destination, waypoints: between });
  }
  return legs;
}

const BomHigh = 0xff;
const BomLow = 0xfe;
const Utf16LeBom = [BomHigh, BomLow];
const Utf16BeBom = [BomLow, BomHigh];

/**
 * The text of a plan file's bytes: MSFS saves some plans as UTF-16 (with a
 * byte order mark); everything else is read as UTF-8.
 */
export function planFileText(bytes: Uint8Array): string {
  const starts = (bom: readonly number[]): boolean => bom.every((byte, at) => bytes[at] === byte);
  if (starts(Utf16LeBom)) return new TextDecoder('utf-16le').decode(bytes);
  if (starts(Utf16BeBom)) return new TextDecoder('utf-16be').decode(bytes);
  return new TextDecoder('utf-8').decode(bytes);
}

/** The format of a plan file: by its extension, else by its first bytes. */
export function planFileFormat(name: string, text: string): PlanFileFormat | undefined {
  const lower = name.toLowerCase();
  const byName = Object.values(PlanFileFormat).find((extension) => lower.endsWith(extension));
  if (byName !== undefined) return byName;
  if (/<LittleNavmap[\s/>]/.test(text)) return PlanFileFormat.lnmpln;
  if (/<gpx[\s/>]/.test(text)) return PlanFileFormat.gpx;
  if (/^[IA]\r?\n\d+\s+version/i.test(text.trimStart())) return PlanFileFormat.fms;
  if (/<SimBase\.Document[\s>]/.test(text)) return PlanFileFormat.msfs;
  return undefined;
}

/** Reads a plan file of any supported format; throws LnmplnError otherwise. */
export function parsePlanFile(name: string, text: string): LnmplnPlan {
  switch (planFileFormat(name, text)) {
    case PlanFileFormat.lnmpln:
      return parseLnmpln(text);
    case PlanFileFormat.fms:
      return parseFms(text);
    case PlanFileFormat.gpx:
      return parseGpx(text);
    case PlanFileFormat.msfs:
      // Some tools save a Little Navmap plan under a .pln name.
      return /<LittleNavmap[\s/>]/.test(text) ? parseLnmpln(text) : parseMsfsPln(text);
    case undefined:
      throw notAPlan('a flight plan (.lnmpln, .fms, .gpx or MSFS .pln)');
  }
}
