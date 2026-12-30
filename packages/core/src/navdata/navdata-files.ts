/**
 * Readers of X-Plane's navdata text files (1200 format for navaids and
 * fixes, 1100 for airways). Lines that do not fit are skipped: the files
 * come from the user's installation and from several providers.
 *
 *   earth_fix.dat  lat lon ident terminal region type [name]
 *   earth_nav.dat  code lat lon elevation frequency range variation ident
 *                  terminal region name…
 *   earth_awy.dat  ident region type ident region type direction level
 *                  base top airway[-airway…]
 */
import { AirwayDirection, AirwayPointCode, NavPointKind, NavaidRowCode } from './navdata.constants';
import type { NavPoint } from './navdata-types';

/** An airway segment as the file gives it, before the graph is built. */
export interface AirwaySegment {
  readonly from: AirwayEnd;
  readonly to: AirwayEnd;
  readonly direction: string;
  readonly baseLevel: number;
  readonly topLevel: number;
  readonly airways: readonly string[];
}

export interface AirwayEnd {
  readonly ident: string;
  readonly region: string;
  readonly kind: NavPointKind;
}

const FixColumns = { latitude: 0, longitude: 1, ident: 2, terminal: 3, region: 4, count: 5 };
const NavColumns = {
  code: 0,
  latitude: 1,
  longitude: 2,
  ident: 7,
  terminal: 8,
  region: 9,
  count: 10,
};
const AwyColumns = {
  fromIdent: 0,
  fromRegion: 1,
  fromType: 2,
  toIdent: 3,
  toRegion: 4,
  toType: 5,
  direction: 6,
  base: 8,
  top: 9,
  airways: 10,
  count: 11,
};
const MaxLatitude = 90;
const MaxLongitude = 180;

const words = (line: string): string[] => line.trim().split(/\s+/);

function coordinates(latitude: string, longitude: string): [number, number] | undefined {
  const lat = Number(latitude);
  const lon = Number(longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return undefined;
  if (Math.abs(lat) > MaxLatitude || Math.abs(lon) > MaxLongitude) return undefined;
  return [lat, lon];
}

function* dataLines(text: string): Generator<string> {
  for (const line of text.split('\n')) {
    const trimmed = line.trim();
    // "I" or "A", the version line, and "99" at the end.
    if (trimmed === '' || trimmed === '99' || trimmed === 'I' || trimmed === 'A') continue;
    if (/^\d+ Version/.test(trimmed)) continue;
    yield trimmed;
  }
}

export function parseFixes(text: string): NavPoint[] {
  const points: NavPoint[] = [];
  for (const line of dataLines(text)) {
    const cells = words(line);
    if (cells.length < FixColumns.count) continue;
    const position = coordinates(
      cells[FixColumns.latitude] as string,
      cells[FixColumns.longitude] as string,
    );
    if (position === undefined) continue;
    points.push({
      ident: cells[FixColumns.ident] as string,
      region: cells[FixColumns.region] as string,
      terminal: cells[FixColumns.terminal] as string,
      kind: NavPointKind.fix,
      latitude: position[0],
      longitude: position[1],
    });
  }
  return points;
}

/** VORs (with or without DME) and NDBs; ILS parts and DMEs alone are left out. */
export function parseNavaids(text: string): NavPoint[] {
  const points: NavPoint[] = [];
  for (const line of dataLines(text)) {
    const cells = words(line);
    if (cells.length < NavColumns.count) continue;
    const code = Number(cells[NavColumns.code]);
    const kind =
      code === NavaidRowCode.vor
        ? NavPointKind.vor
        : code === NavaidRowCode.ndb
          ? NavPointKind.ndb
          : undefined;
    if (kind === undefined) continue;
    const position = coordinates(
      cells[NavColumns.latitude] as string,
      cells[NavColumns.longitude] as string,
    );
    if (position === undefined) continue;
    points.push({
      ident: cells[NavColumns.ident] as string,
      region: cells[NavColumns.region] as string,
      terminal: cells[NavColumns.terminal] as string,
      kind,
      latitude: position[0],
      longitude: position[1],
    });
  }
  return points;
}

function pointKind(code: string): NavPointKind | undefined {
  switch (Number(code)) {
    case AirwayPointCode.fix:
      return NavPointKind.fix;
    case AirwayPointCode.vor:
      return NavPointKind.vor;
    case AirwayPointCode.ndb:
      return NavPointKind.ndb;
    default:
      return undefined;
  }
}

export function parseAirways(text: string): AirwaySegment[] {
  const segments: AirwaySegment[] = [];
  const directions = new Set<string>(Object.values(AirwayDirection));
  for (const line of dataLines(text)) {
    const cells = words(line);
    if (cells.length < AwyColumns.count) continue;
    const fromKind = pointKind(cells[AwyColumns.fromType] as string);
    const toKind = pointKind(cells[AwyColumns.toType] as string);
    const direction = cells[AwyColumns.direction] as string;
    const baseLevel = Number(cells[AwyColumns.base]);
    const topLevel = Number(cells[AwyColumns.top]);
    if (fromKind === undefined || toKind === undefined || !directions.has(direction)) continue;
    if (!Number.isFinite(baseLevel) || !Number.isFinite(topLevel)) continue;
    segments.push({
      from: {
        ident: cells[AwyColumns.fromIdent] as string,
        region: cells[AwyColumns.fromRegion] as string,
        kind: fromKind,
      },
      to: {
        ident: cells[AwyColumns.toIdent] as string,
        region: cells[AwyColumns.toRegion] as string,
        kind: toKind,
      },
      direction,
      baseLevel,
      topLevel,
      airways: (cells[AwyColumns.airways] as string).split('-').filter((name) => name !== ''),
    });
  }
  return segments;
}

/** The airport codes of earth_aptmeta.dat: "HSSK HS  15.590277778   32.553055556  1271 C …". */
export function parseAirportCodes(text: string): Set<string> {
  const codes = new Set<string>();
  for (const match of text.matchAll(/^ *([A-Z0-9]+) +[A-Z0-9]{2} +-?\d+\.\d+ /gm)) {
    codes.add(match[1] as string);
  }
  return codes;
}

/** The AIRAC cycle: "AIRAC cycle : 2612" (cycle_info.txt) or "data cycle 2612" (a file header). */
export function parseCycle(text: string): string | null {
  const match = /(?:AIRAC cycle\s*:|data cycle)\s*(\d{4})/i.exec(text);
  return match?.[1] ?? null;
}
