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

export const PlanFileFormat = {
  lnmpln: LnmplnFormat.extension,
  fms: '.fms',
  gpx: '.gpx',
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

/** The format of a plan file: by its extension, else by its first bytes. */
export function planFileFormat(name: string, text: string): PlanFileFormat | undefined {
  const lower = name.toLowerCase();
  const byName = Object.values(PlanFileFormat).find((extension) => lower.endsWith(extension));
  if (byName !== undefined) return byName;
  if (/<LittleNavmap[\s/>]/.test(text)) return PlanFileFormat.lnmpln;
  if (/<gpx[\s/>]/.test(text)) return PlanFileFormat.gpx;
  if (/^[IA]\r?\n\d+\s+version/i.test(text.trimStart())) return PlanFileFormat.fms;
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
    case undefined:
      throw notAPlan('a flight plan (.lnmpln, .fms or .gpx)');
  }
}
