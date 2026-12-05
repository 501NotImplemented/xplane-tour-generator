/**
 * X-Plane's CIFP files (`CIFP/<ICAO>.dat`, ARINC 424 in comma-separated
 * lines): the SIDs, STARs, approaches and runway thresholds of one
 * airport.
 *
 *   SID:010,5,BAMS6K,RW33,WA801,EP,P,C,EY  , ,   ,CF, …
 *       seq route-type name transition fix region section subsection …
 *   RWY:RW11 ,-0199, ,00362, …;N52101731,E020564817,0000;
 *
 * Only the fixes of each part are kept, in order: a route needs where a
 * procedure starts and ends and how far it goes, and X-Plane's FMS flies
 * the procedure itself from its name.
 */
import {
  AllRunways,
  ApproachTransitionRouteType,
  ApproachTypes,
  BothParallels,
  CifpRecord,
  ProcedureKind,
  RunwayPrefix,
  SidRouteTypes,
  StarRouteTypes,
} from './navdata.constants';
import type {
  AirportProcedures,
  Procedure,
  ProcedureFix,
  ProcedurePart,
  ProcedureRunway,
} from './navdata-types';

const Field = {
  routeType: 1,
  name: 2,
  transition: 3,
  fix: 4,
  region: 5,
  section: 6,
  subsection: 7,
} as const;

interface RawLine {
  readonly routeType: string;
  readonly name: string;
  readonly transition: string;
  readonly fix: ProcedureFix | null;
}

/** "N52101731" or "E020564817": degrees, minutes, seconds and hundredths. */
const CoordinatePattern = /^([NSEW])(\d{2,3})(\d{2})(\d{2})(\d{2})$/;
const MinutesPerDegree = 60;
const SecondsPerDegree = 3600;
const HundredthsPerSecond = 100;

function cifpCoordinate(text: string): number | undefined {
  const match = CoordinatePattern.exec(text.trim());
  if (match === null) return undefined;
  const [, hemisphere, degrees, minutes, seconds, hundredths] = match;
  const value =
    Number(degrees) +
    Number(minutes) / MinutesPerDegree +
    (Number(seconds) + Number(hundredths) / HundredthsPerSecond) / SecondsPerDegree;
  return hemisphere === 'S' || hemisphere === 'W' ? -value : value;
}

function parseRunway(body: string): ProcedureRunway | undefined {
  const [fields, position] = body.split(';');
  const id = fields?.split(',')[0]?.trim();
  const [latText, lonText] = (position ?? '').split(',');
  if (id === undefined || id === '' || latText === undefined || lonText === undefined) {
    return undefined;
  }
  const latitude = cifpCoordinate(latText);
  const longitude = cifpCoordinate(lonText);
  if (latitude === undefined || longitude === undefined) return undefined;
  return { id, latitude, longitude };
}

function parseLine(body: string): RawLine | undefined {
  const fields = body.split(',').map((field) => field.trim());
  const name = fields[Field.name];
  if (name === undefined || name === '') return undefined;
  const ident = fields[Field.fix] ?? '';
  return {
    routeType: fields[Field.routeType] ?? '',
    name,
    transition: fields[Field.transition] ?? '',
    fix:
      ident === ''
        ? null
        : {
            ident,
            region: fields[Field.region] ?? '',
            section: fields[Field.section] ?? '',
            subsection: fields[Field.subsection] ?? '',
          },
  };
}

/** The parts of one procedure, in file order, by route type and transition. */
function buildProcedure(
  kind: ProcedureKind,
  name: string,
  lines: readonly RawLine[],
  partOf: (routeType: string) => 'runway' | 'common' | 'transition' | undefined,
): Procedure {
  const runwayParts = new Map<string, ProcedureFix[]>();
  const transitions = new Map<string, ProcedureFix[]>();
  const common: ProcedureFix[] = [];
  for (const line of lines) {
    const part = partOf(line.routeType);
    if (part === undefined) continue;
    const fixes =
      part === 'common'
        ? common
        : (() => {
            const map = part === 'runway' ? runwayParts : transitions;
            const list = map.get(line.transition) ?? [];
            map.set(line.transition, list);
            return list;
          })();
    // A line without a fix (heading to an altitude, vectors) adds nothing.
    if (line.fix !== null && fixes.at(-1)?.ident !== line.fix.ident) fixes.push(line.fix);
  }
  const parts = (map: Map<string, ProcedureFix[]>): ProcedurePart[] =>
    [...map].map(([transition, fixes]) => ({ transition, fixes }));
  return {
    kind,
    name,
    runwayParts: parts(runwayParts),
    common,
    transitions: parts(transitions),
  };
}

function groupByName(lines: readonly RawLine[]): Map<string, RawLine[]> {
  const groups = new Map<string, RawLine[]>();
  for (const line of lines) {
    const group = groups.get(line.name) ?? [];
    group.push(line);
    groups.set(line.name, group);
  }
  return groups;
}

const inList = (list: readonly string[], value: string): boolean => list.includes(value);

export function parseCifp(airport: string, text: string): AirportProcedures {
  const sidLines: RawLine[] = [];
  const starLines: RawLine[] = [];
  const approachLines: RawLine[] = [];
  const runways: ProcedureRunway[] = [];
  for (const raw of text.split('\n')) {
    const colon = raw.indexOf(':');
    if (colon < 0) continue;
    const record = raw.slice(0, colon);
    const body = raw.slice(colon + 1);
    if (record === CifpRecord.runway) {
      const runway = parseRunway(body);
      if (runway !== undefined) runways.push(runway);
      continue;
    }
    const target =
      record === CifpRecord.sid
        ? sidLines
        : record === CifpRecord.star
          ? starLines
          : record === CifpRecord.approach
            ? approachLines
            : undefined;
    const line = target === undefined ? undefined : parseLine(body);
    if (target !== undefined && line !== undefined) target.push(line);
  }
  const sids = [...groupByName(sidLines)].map(([name, lines]) =>
    buildProcedure(ProcedureKind.sid, name, lines, (type) =>
      inList(SidRouteTypes.runway, type)
        ? 'runway'
        : inList(SidRouteTypes.common, type)
          ? 'common'
          : inList(SidRouteTypes.enroute, type)
            ? 'transition'
            : undefined,
    ),
  );
  const stars = [...groupByName(starLines)].map(([name, lines]) =>
    buildProcedure(ProcedureKind.star, name, lines, (type) =>
      inList(StarRouteTypes.runway, type)
        ? 'runway'
        : inList(StarRouteTypes.common, type)
          ? 'common'
          : inList(StarRouteTypes.enroute, type)
            ? 'transition'
            : undefined,
    ),
  );
  const approaches = [...groupByName(approachLines)].map(([name, lines]) =>
    buildProcedure(ProcedureKind.approach, name, lines, (type) =>
      type === ApproachTransitionRouteType ? 'transition' : 'common',
    ),
  );
  return { airport, runways, sids, stars, approaches };
}

/**
 * Whether a CIFP runway transition ("RW15", "RW15B", "ALL", or "" for
 * a common route) serves a runway ("RW15L").
 */
export function servesRunway(transition: string, runway: string): boolean {
  if (transition === '' || transition === AllRunways) return true;
  if (transition === runway) return true;
  if (transition.endsWith(BothParallels) && transition.startsWith(RunwayPrefix)) {
    const base = transition.slice(0, -BothParallels.length);
    return runway.startsWith(base) && runway.length === base.length + 1;
  }
  return false;
}

/** The runway of an approach from its id: "I11-Y" → "RW11", "R15L" → "RW15L"; circling: null. */
export function approachRunway(name: string): string | null {
  const match = /^[A-Z](\d{2}[LCR]?)/.exec(name);
  return match === null ? null : `${RunwayPrefix}${match[1]}`;
}

/** Rank of an approach type: lower is better; unknown types last. */
export function approachRank(name: string): number {
  const index = ApproachTypes.findIndex((type) => name.startsWith(type.code));
  return index < 0 ? ApproachTypes.length : index;
}

/** "I11-Y" → "ILS 11 Y". */
export function approachLabel(name: string): string {
  const type = ApproachTypes.find((entry) => name.startsWith(entry.code));
  const runway = approachRunway(name)?.slice(RunwayPrefix.length);
  const suffix = name.split('-')[1];
  return [type?.label ?? name, runway, suffix].filter((part) => part !== undefined).join(' ');
}

/** Whether an airport has an instrument approach at all. */
export function hasApproach(procedures: AirportProcedures): boolean {
  return procedures.approaches.length > 0;
}
