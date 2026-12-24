/**
 * Little Navmap flight plans (plan, Phase 5, "Little Navmap `.lnmpln`
 * export"): one `.lnmpln` file per leg, and tours made from such files.
 *
 * The format is Little Navmap's XML (schema:
 * https://www.littlenavmap.org/schema/lnmpln.xsd):
 *
 *   <LittleNavmap>
 *     <Flightplan>
 *       <Header> FlightplanType, CruisingAlt, CruisingAltF, Comment,
 *                CreationDate, FileVersion, ProgramName, ProgramVersion,
 *                Documentation </Header>
 *       <Alternates><Alternate> Name, Ident, Type, Pos </Alternate></Alternates>
 *       <Waypoints><Waypoint> Name, Ident, Type, Pos </Waypoint></Waypoints>
 *     </Flightplan>
 *   </LittleNavmap>
 *
 * `Pos` carries Lon, Lat and Alt (feet) as attributes. The first and the
 * last waypoint are the airports of the leg; the ones between are points
 * to pass, written as user points.
 *
 * A leg with an IFR route (section 22) adds `<Procedures>` (SID, STAR,
 * Approach by name, runway and transition) and its airway points, each
 * with `Region` and the `Airway` flown to it; Little Navmap loads the
 * procedures from its own navdata.
 */
import { Application } from '../application.constants';
import { greatCircleDistanceNm } from '../geo/great-circle';
import { FlightRules, TourLimit } from './tour.constants';
import { approachRank } from '../navdata/cifp';
import { ApproachTypes, NavPointKind, RunwayPrefix } from '../navdata/navdata.constants';
import type { IfrRoute } from '../navdata/navdata-types';
import type { Tour, TourLeg, TourStop, TourWaypoint } from './tour-types';
import { groundClearingFeet } from '../terrain/route-strip';
import { VfrAltitude, suggestedVfrAltitude } from './vfr-altitude';

export const LnmplnFormat = {
  extension: '.lnmpln',
  fileVersion: '1.2',
  schema: 'https://www.littlenavmap.org/schema/lnmpln.xsd',
  documentation: 'https://www.littlenavmap.org/lnmpln.html',
  /** Little Navmap's own folder for plans, below the user's documents. */
  folder: ['Little Navmap Files', 'Flight Plans'],
  coordinateDecimals: 6,
  altitudeDecimals: 2,
  cruiseDecimals: 8,
  /** A plan file is read up to this size. */
  maxBytes: 1_000_000,
} as const;

/** Waypoint types of the schema. */
export const LnmplnWaypointType = {
  airport: 'AIRPORT',
  unknown: 'UNKNOWN',
  waypoint: 'WAYPOINT',
  vor: 'VOR',
  ndb: 'NDB',
  user: 'USER',
} as const;

const PlanType = { vfr: 'VFR', ifr: 'IFR' } as const;
/** IFR levels sit 500 ft below the VFR ones in the same direction. */
const IfrBelowVfrFeet = 500;
/** From one level to the next in the same direction. */
const LevelStepFeet = 2000;
const LegNumberDigits = 2;
const Indent = '  ';
/** Nesting of the plan's sections and of their entries. */
const Depth = { section: 2, entry: 3 } as const;
const HexPrefixLength = 2;
/** A plan has a departure and a destination at least. */
const MinPoints = 2;

const xmlText = (text: string): string =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Little Navmap idents have no spaces. */
const planIdent = (ident: string): string => ident.replace(/\s+/g, '');

const position = (latitude: number, longitude: number, altitudeFeet: number): string =>
  `<Pos Lon="${longitude.toFixed(LnmplnFormat.coordinateDecimals)}" Lat="${latitude.toFixed(
    LnmplnFormat.coordinateDecimals,
  )}" Alt="${altitudeFeet.toFixed(LnmplnFormat.altitudeDecimals)}"/>`;

function element(depth: number, name: string, children: readonly string[]): string[] {
  const pad = Indent.repeat(depth);
  return [`${pad}<${name}>`, ...children, `${pad}</${name}>`];
}

const leaf = (depth: number, name: string, value: string): string =>
  `${Indent.repeat(depth)}<${name}>${xmlText(value)}</${name}>`;

interface PlanPoint {
  readonly name: string | null;
  readonly ident: string;
  readonly region?: string;
  readonly airway?: string;
  readonly type: string;
  readonly latitude: number;
  readonly longitude: number;
  readonly altitudeFeet: number;
}

function point(depth: number, tag: string, entry: PlanPoint): string[] {
  return element(depth, tag, [
    ...(entry.name === null || entry.name === '' ? [] : [leaf(depth + 1, 'Name', entry.name)]),
    leaf(depth + 1, 'Ident', planIdent(entry.ident)),
    ...(entry.region === undefined ? [] : [leaf(depth + 1, 'Region', entry.region)]),
    ...(entry.airway === undefined ? [] : [leaf(depth + 1, 'Airway', entry.airway)]),
    leaf(depth + 1, 'Type', entry.type),
    `${Indent.repeat(depth + 1)}${position(entry.latitude, entry.longitude, entry.altitudeFeet)}`,
  ]);
}

/**
 * The leg's cruising altitude, feet: the semicircular level above both
 * airports and the highest ground on the way when it is known
 * (vfr-altitude.ts; 500 ft lower for IFR), kept inside the leg's altitude
 * band when it has one.
 */
export function legCruiseFeet(
  from: Pick<TourStop, 'elevationFeet'>,
  to: Pick<TourStop, 'elevationFeet'>,
  leg: Pick<TourLeg, 'courseMagnetic' | 'rules'>,
  rules: FlightRules,
  highestGroundFeet?: number,
): number {
  const clearing = highestGroundFeet === undefined ? 0 : groundClearingFeet(highestGroundFeet);
  // Ground above every VFR level: the lowest altitude that clears it.
  const vfr =
    suggestedVfrAltitude(
      leg.courseMagnetic,
      [from.elevationFeet, to.elevationFeet],
      highestGroundFeet,
    ) ?? Math.max(VfrAltitude.minimumFeet, clearing);
  let level = rules === FlightRules.ifr ? vfr - IfrBelowVfrFeet : vfr;
  while (level < clearing) level += LevelStepFeet;
  const band = leg.rules?.altitudeBand;
  if (band?.maxFeet != null && level > band.maxFeet) return band.maxFeet;
  if (band?.minFeet != null && level < band.minFeet) return band.minFeet;
  return level;
}

const PointType = {
  [NavPointKind.fix]: LnmplnWaypointType.waypoint,
  [NavPointKind.vor]: LnmplnWaypointType.vor,
  [NavPointKind.ndb]: LnmplnWaypointType.ndb,
} as const;

const runwayName = (runway: string | null): string | null =>
  runway === null ? null : runway.replace(RunwayPrefix, '');

function procedures(route: IfrRoute): string[] {
  const depth = Depth.entry + 1;
  const part = (tag: string, name: string, runway: string | null, transition: string | null) =>
    element(Depth.entry, tag, [
      leaf(depth, 'Name', name),
      ...(runwayName(runway) === null ? [] : [leaf(depth, 'Runway', runwayName(runway) as string)]),
      ...(transition === null ? [] : [leaf(depth, 'Transition', transition)]),
    ]);
  const approach = route.approach;
  const children = [
    ...(route.sid === null
      ? []
      : part('SID', route.sid.name, route.departureRunway, route.sid.transition)),
    ...(route.star === null
      ? []
      : part('STAR', route.star.name, route.arrivalRunway, route.star.transition)),
    ...(approach === null
      ? []
      : element(Depth.entry, 'Approach', [
          leaf(depth, 'Name', approach.name),
          leaf(depth, 'ARINC', approach.name),
          ...(runwayName(route.arrivalRunway) === null
            ? []
            : [leaf(depth, 'Runway', runwayName(route.arrivalRunway) as string)]),
          leaf(depth, 'Type', ApproachTypes[approachRank(approach.name)]?.label ?? approach.name),
          ...(approach.name.includes('-')
            ? [leaf(depth, 'Suffix', approach.name.split('-')[1] as string)]
            : []),
          ...(approach.transition === null ? [] : [leaf(depth, 'Transition', approach.transition)]),
        ])),
  ];
  return children.length === 0 ? [] : element(Depth.section, 'Procedures', children);
}

export interface LnmplnLegOptions {
  readonly tourName: string;
  /** 0-based. */
  readonly index: number;
  readonly legCount: number;
  readonly flightRules: FlightRules;
  readonly createdAt: Date;
  /** The highest ground under the leg, feet; absent: not known. */
  readonly highestGroundFeet?: number | undefined;
  /** The ground was looked up and not found: the plan's comment says so. */
  readonly groundUnknown?: boolean;
}

/** The `.lnmpln` file of one leg. */
export function legLnmpln(
  from: TourStop,
  to: TourStop,
  leg: TourLeg,
  options: LnmplnLegOptions,
): string {
  const route = leg.ifr;
  const cruise =
    route?.cruiseFeet ??
    legCruiseFeet(from, to, leg, options.flightRules, options.highestGroundFeet);
  const type =
    options.flightRules === FlightRules.ifr || route !== undefined ? PlanType.ifr : PlanType.vfr;
  const header = element(Depth.section, 'Header', [
    leaf(Depth.entry, 'FlightplanType', type),
    leaf(Depth.entry, 'CruisingAlt', String(Math.round(cruise))),
    leaf(Depth.entry, 'CruisingAltF', cruise.toFixed(LnmplnFormat.cruiseDecimals)),
    leaf(
      Depth.entry,
      'Comment',
      `${options.tourName}, leg ${options.index + 1} of ${options.legCount}: ${from.ident} to ${to.ident}` +
        (options.groundUnknown === true && route === undefined
          ? '. Cruise altitude not checked against the terrain'
          : ''),
    ),
    leaf(Depth.entry, 'CreationDate', options.createdAt.toISOString().replace(/\.\d{3}Z$/, 'Z')),
    leaf(Depth.entry, 'FileVersion', LnmplnFormat.fileVersion),
    leaf(Depth.entry, 'ProgramName', Application.displayName),
    leaf(Depth.entry, 'ProgramVersion', Application.version),
    leaf(Depth.entry, 'Documentation', LnmplnFormat.documentation),
  ]);
  const alternates =
    leg.alternates.length === 0
      ? []
      : element(
          Depth.section,
          'Alternates',
          leg.alternates.flatMap((alternate) =>
            point(Depth.entry, 'Alternate', {
              name: alternate.name,
              ident: alternate.ident,
              type: LnmplnWaypointType.airport,
              latitude: alternate.latitude,
              longitude: alternate.longitude,
              altitudeFeet: 0,
            }),
          ),
        );
  const airport = (stop: TourStop): PlanPoint => ({
    name: stop.name,
    ident: stop.ident,
    type: LnmplnWaypointType.airport,
    latitude: stop.latitude,
    longitude: stop.longitude,
    altitudeFeet: stop.elevationFeet ?? 0,
  });
  const middle: PlanPoint[] =
    route !== undefined
      ? route.points.map((entry) => ({
          name: null,
          ident: entry.ident,
          region: entry.region,
          ...(entry.airway === null ? {} : { airway: entry.airway }),
          type: PointType[entry.kind],
          latitude: entry.latitude,
          longitude: entry.longitude,
          altitudeFeet: cruise,
        }))
      : leg.waypoints.map((waypoint, index) => passPoint(waypoint, index, cruise));
  const waypoints = element(Depth.section, 'Waypoints', [
    ...point(Depth.entry, 'Waypoint', airport(from)),
    ...middle.flatMap((entry) => point(Depth.entry, 'Waypoint', entry)),
    ...point(Depth.entry, 'Waypoint', airport(to)),
  ]);
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<LittleNavmap xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="${LnmplnFormat.schema}">`,
    ...element(1, 'Flightplan', [
      ...header,
      ...(route === undefined ? [] : procedures(route)),
      ...alternates,
      ...waypoints,
    ]),
    '</LittleNavmap>',
    '',
  ].join('\n');
}

function passPoint(waypoint: TourWaypoint, index: number, cruise: number): PlanPoint {
  return waypoint.action !== undefined && waypoint.ident !== null
    ? {
        name: waypoint.name,
        ident: waypoint.ident,
        type: LnmplnWaypointType.airport,
        latitude: waypoint.latitude,
        longitude: waypoint.longitude,
        altitudeFeet: 0,
      }
    : {
        name: waypoint.name,
        ident: waypoint.ident ?? `WP${index + 1}`,
        type: LnmplnWaypointType.user,
        latitude: waypoint.latitude,
        longitude: waypoint.longitude,
        altitudeFeet: cruise,
      };
}

export interface LnmplnFile {
  /** File name only, for example "hessen-loop-01-EDFE-EDLB.lnmpln". */
  readonly name: string;
  readonly content: string;
}

/**
 * One `.lnmpln` file per leg; `slug` starts every file name.
 * `highestGround`: the highest ground under each leg, feet; undefined
 * where it is not known, which the plan's comment then says.
 */
export function tourLnmpln(
  tour: Tour,
  slug: string,
  createdAt: Date,
  highestGround?: readonly (number | undefined)[],
): LnmplnFile[] {
  const flightRules =
    tour.rules.flightRules === FlightRules.ifr ? FlightRules.ifr : FlightRules.vfr;
  return tour.legs.map((leg, index) => {
    const from = tour.stops[index] as TourStop;
    const to = tour.stops[index + 1] as TourStop;
    const number = String(index + 1).padStart(LegNumberDigits, '0');
    return {
      name: `${slug}-${number}-${planIdent(from.ident)}-${planIdent(to.ident)}${LnmplnFormat.extension}`,
      content: legLnmpln(from, to, leg, {
        tourName: tour.name,
        index,
        legCount: tour.legs.length,
        flightRules,
        createdAt,
        highestGroundFeet: highestGround?.[index],
        groundUnknown: highestGround !== undefined && highestGround[index] === undefined,
      }),
    };
  });
}

// --- Reading -------------------------------------------------------------

export const LnmplnErrorCode = {
  /** Not a Little Navmap plan. */
  notAPlan: 'not-a-plan',
  /** The plan does not start and end at an airport. */
  noAirports: 'no-airports',
} as const;
export type LnmplnErrorCode = (typeof LnmplnErrorCode)[keyof typeof LnmplnErrorCode];

export class LnmplnError extends Error {
  constructor(
    readonly code: LnmplnErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'LnmplnError';
  }
}

export interface LnmplnPoint {
  readonly name: string | null;
  readonly ident: string;
  readonly type: string;
  readonly latitude: number;
  readonly longitude: number;
  readonly altitudeFeet: number | null;
}

/** What a plan file says about its leg. */
export interface LnmplnPlan {
  readonly flightRules: FlightRules | null;
  readonly cruiseFeet: number | null;
  readonly departure: LnmplnPoint;
  readonly destination: LnmplnPoint;
  /** Points between the airports, in order. */
  readonly waypoints: readonly LnmplnPoint[];
  readonly alternates: readonly string[];
  /** The aircraft's ICAO type designator the plan was made for ("DA62"), when it says. */
  readonly aircraftType?: string | undefined;
}

const Entities: Readonly<Record<string, string>> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
};
const HexRadix = 16;
const DecimalRadix = 10;

function decode(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, entity: string) => {
    if (entity.startsWith('#x') || entity.startsWith('#X'))
      return String.fromCodePoint(Number.parseInt(entity.slice(HexPrefixLength), HexRadix));
    if (entity.startsWith('#'))
      return String.fromCodePoint(Number.parseInt(entity.slice(1), DecimalRadix));
    return Entities[entity.toLowerCase()] ?? whole;
  });
}

const blocks = (xml: string, tag: string): string[] =>
  [...xml.matchAll(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, 'g'))].map(
    (match) => match[1] ?? '',
  );

function child(xml: string, tag: string): string | null {
  const match = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`).exec(xml);
  return match === null ? null : decode((match[1] ?? '').trim());
}

function attribute(tagText: string, name: string): number | null {
  const match = new RegExp(`\\s${name}="([^"]*)"`).exec(tagText);
  if (match === null) return null;
  const value = Number(match[1]);
  return Number.isFinite(value) ? value : null;
}

function readPoint(xml: string): LnmplnPoint | undefined {
  const ident = child(xml, 'Ident');
  const pos = /<Pos\s[^>]*>/.exec(xml)?.[0];
  if (ident === null || ident === '' || pos === undefined) return undefined;
  const latitude = attribute(pos, 'Lat');
  const longitude = attribute(pos, 'Lon');
  if (latitude === null || longitude === null) return undefined;
  const name = child(xml, 'Name');
  return {
    name: name === '' ? null : name,
    ident,
    type: (child(xml, 'Type') ?? LnmplnWaypointType.unknown).toUpperCase(),
    latitude,
    longitude,
    altitudeFeet: attribute(pos, 'Alt'),
  };
}

/** Reads a `.lnmpln` file; throws LnmplnError when it is not a usable plan. */
export function parseLnmpln(xml: string): LnmplnPlan {
  const plan = blocks(xml, 'Flightplan')[0];
  if (!/<LittleNavmap[\s>]/.test(xml) || plan === undefined) {
    throw new LnmplnError(LnmplnErrorCode.notAPlan, 'Not a Little Navmap flight plan.');
  }
  const header = blocks(plan, 'Header')[0] ?? '';
  const type = child(header, 'FlightplanType')?.toUpperCase();
  const cruise = Number(child(header, 'CruisingAltF') ?? child(header, 'CruisingAlt'));
  const points = blocks(blocks(plan, 'Waypoints')[0] ?? '', 'Waypoint')
    .map(readPoint)
    .filter((entry): entry is LnmplnPoint => entry !== undefined);
  const departure = points[0];
  const destination = points.at(-1);
  if (
    departure === undefined ||
    destination === undefined ||
    points.length < MinPoints ||
    departure.type !== LnmplnWaypointType.airport ||
    destination.type !== LnmplnWaypointType.airport
  ) {
    throw new LnmplnError(LnmplnErrorCode.noAirports, 'The plan must start and end at an airport.');
  }
  return {
    flightRules:
      type === PlanType.ifr ? FlightRules.ifr : type === PlanType.vfr ? FlightRules.vfr : null,
    cruiseFeet: Number.isFinite(cruise) && cruise > 0 ? cruise : null,
    departure,
    destination,
    waypoints: points.slice(1, -1),
    alternates: blocks(blocks(plan, 'Alternates')[0] ?? '', 'Alternate')
      .map((entry) => child(entry, 'Ident'))
      .filter((ident): ident is string => ident !== null && ident !== ''),
    ...aircraftTypeOf(plan),
  };
}

/** The `<AircraftPerformance><Type>` of a plan, when it has one. */
function aircraftTypeOf(plan: string): { aircraftType?: string } {
  const type = child(blocks(plan, 'AircraftPerformance')[0] ?? '', 'Type')
    ?.trim()
    .toUpperCase();
  return type === undefined || type === '' ? {} : { aircraftType: type };
}

/** The longest waypoint ident a tour keeps (the API's ident limit). */
const MaxWaypointIdentLength = 12;
/** Characters a waypoint ident may hold; the rest become dashes. */
const NotIdent = /[^A-Za-z0-9_-]+/g;

/**
 * A waypoint ident a tour can keep: user points of other planners are
 * named freely ("Lake Tahoe", "N47.5/W122"). The original stays as the
 * point's name.
 */
function waypointIdent(ident: string, number: number): string {
  const clean = ident
    .replace(NotIdent, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, MaxWaypointIdentLength)
    .replace(/-+$/, '');
  return clean === '' ? `WP${number}` : clean;
}

/** Every n-th of `items`, the first and last kept, at most `max` of them. */
/** Within this of the departure or destination, a point is the airport itself. */
const SameAsAirportNm = 0.5;

/**
 * The points without the departure and destination written again as the
 * first and last of them (MSFS plans list the airports among their
 * waypoints): they are the leg's ends, not points on its way.
 */
function withoutEnds(plan: LnmplnPlan, points: readonly LnmplnPoint[]): LnmplnPoint[] {
  const at = (point: LnmplnPoint, end: LnmplnPoint): boolean =>
    point.ident.toUpperCase() === end.ident.toUpperCase() ||
    (Number.isFinite(end.latitude) && greatCircleDistanceNm(point, end) < SameAsAirportNm);
  let first = 0;
  let last = points.length;
  while (first < last && at(points[first] as LnmplnPoint, plan.departure)) first += 1;
  while (last > first && at(points[last - 1] as LnmplnPoint, plan.destination)) last -= 1;
  return points.slice(first, last);
}

function thinned<T>(items: readonly T[], max: number): T[] {
  if (items.length <= max) return [...items];
  const step = (items.length - 1) / (max - 1);
  return Array.from({ length: max }, (_, index) => items[Math.round(index * step)] as T);
}

/**
 * A plan's points between the airports, as a leg's waypoints: those with a
 * position (an airport of an MSFS 2024 plan may have none), at most as many
 * as a leg may hold (an airway route of an IFR plan can have more: every
 * n-th is kept, which still shows its way).
 */
export const planWaypoints = (plan: LnmplnPlan): TourWaypoint[] =>
  thinned(
    withoutEnds(
      plan,
      plan.waypoints.filter(
        (entry) => Number.isFinite(entry.latitude) && Number.isFinite(entry.longitude),
      ),
    ),
    TourLimit.maxWaypoints,
  ).map((entry, index) => {
    const ident = waypointIdent(entry.ident, index + 1);
    return {
      ident,
      name: entry.name ?? (ident === entry.ident ? null : entry.ident),
      latitude: entry.latitude,
      longitude: entry.longitude,
      radiusNm: null,
    };
  });
