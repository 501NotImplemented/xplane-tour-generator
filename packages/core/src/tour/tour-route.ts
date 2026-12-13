/**
 * Making tours and changing their route (plan, section 4, "Route editing";
 * milestone M5): a tour from a generator candidate, the basic edits (add,
 * remove, reorder, replace a stop), and the tour again with its legs,
 * alternates, times, warnings and score recalculated by route-builder.ts.
 *
 * Edits work on the airports the user can change: every stop of a
 * point-to-point route, and every stop of a loop but its return, which
 * always follows the departure.
 */
import { customsStopIndexes } from '../customs/customs';
import { keepProgress, reindexResults } from '../flight/leg-validation';
import { greatCircleDistanceNm, type GeoPoint } from '../geo/great-circle';
import { AircraftClasses } from '../generator/generator.constants';
import type {
  GeneratorAirport,
  GeneratorRequest,
  RouteCandidate,
} from '../generator/generator-types';
import { RouteTopology } from '../generator/generator.constants';
import {
  DiversionCredit,
  FlightRules,
  LegOrder,
  StopClassification,
  StopOrigin,
  StopRole,
  TourFormat,
  TourLimit,
  TourSource,
  TourStatus,
  TourType,
} from './tour.constants';
import type { GeoBox } from '../sights/leg-sights';
import type {
  LegRules,
  Tour,
  TourLeg,
  TourProvenance,
  TourRules,
  TourSettings,
  TourStop,
  TourSummary,
} from './tour-types';

export const TourEditKind = {
  add: 'add',
  remove: 'remove',
  move: 'move',
  replace: 'replace',
} as const;
export type TourEditKind = (typeof TourEditKind)[keyof typeof TourEditKind];

/** Positions count the airports the user can change, from 0. */
export type TourEdit =
  | { readonly kind: typeof TourEditKind.add; readonly index: number; readonly ident: string }
  | { readonly kind: typeof TourEditKind.remove; readonly index: number }
  | { readonly kind: typeof TourEditKind.move; readonly from: number; readonly to: number }
  | { readonly kind: typeof TourEditKind.replace; readonly index: number; readonly ident: string };

export const TourEditProblem = {
  badIndex: 'bad-index',
  tooFewStops: 'too-few-stops',
  tooManyStops: 'too-many-stops',
  /** The same airport twice in a row: a leg of no length. */
  repeatedStop: 'repeated-stop',
  unknownAirport: 'unknown-airport',
} as const;
export type TourEditProblem = (typeof TourEditProblem)[keyof typeof TourEditProblem];

export class TourEditError extends Error {
  constructor(
    readonly problem: TourEditProblem,
    message: string,
  ) {
    super(message);
    this.name = 'TourEditError';
  }
}

/** Tours that end where they began: the return is kept when the route is edited. */
export const isLoopType = (type: Tour['type']): boolean =>
  type === TourType.radialLoop || type === TourType.hubAndSpoke;

/**
 * Hub and Spoke: the spoke (1-based) each leg belongs to. A new spoke
 * starts with every leg that leaves the base.
 */
export function legSpokes(route: readonly string[]): number[] {
  const base = route[0];
  const spokes: number[] = [];
  let spoke = 0;
  for (let leg = 0; leg < route.length - 1; leg += 1) {
    if (route[leg] === base) spoke += 1;
    spokes.push(spoke);
  }
  return spokes;
}

const TourTypeOfTopology: Readonly<Record<RouteTopology, TourType>> = {
  [RouteTopology.pointToPoint]: TourType.pointToPoint,
  [RouteTopology.radialLoop]: TourType.radialLoop,
  [RouteTopology.hubAndSpoke]: TourType.hubAndSpoke,
};

/** The idents the user can change: a loop without its return. */
export function editableIdents(tour: Pick<Tour, 'type' | 'stops'>): string[] {
  const idents = tour.stops.map((stop) => stop.ident);
  return isLoopType(tour.type) ? idents.slice(0, -1) : idents;
}

/**
 * Where a new airport costs the fewest extra miles (map editing): the
 * position in editableIdents to add it before. A loop keeps its base first
 * and closes back to it, so the airport goes after the base at the
 * earliest; a point-to-point route may also start or end there.
 */
export function cheapestInsertion(
  editable: readonly GeoPoint[],
  loop: boolean,
  point: GeoPoint,
): number {
  const distance = greatCircleDistanceNm;
  const first = editable[0];
  if (first === undefined) return 0;
  let best = { index: editable.length, cost: Infinity };
  const consider = (index: number, cost: number): void => {
    if (cost < best.cost) best = { index, cost };
  };
  if (!loop) consider(0, distance(point, first));
  for (let index = 1; index <= editable.length; index += 1) {
    const before = editable[index - 1] ?? first;
    const after = editable[index] ?? (loop ? first : undefined);
    consider(
      index,
      after === undefined
        ? distance(before, point)
        : distance(before, point) + distance(point, after) - distance(before, after),
    );
  }
  return best.index;
}

/** The whole route after the edits, a loop's return included. */
export function applyEdits(
  editable: readonly string[],
  loop: boolean,
  edits: readonly TourEdit[],
): string[] {
  return applyEditsWithOrigins(editable, loop, edits).route;
}

/**
 * The route after the edits, and for each of its stops the position of
 * the stop it was in the old route (the loop's return included), or
 * undefined for an airport the edits put in. The legs between two stops
 * that were next to each other before are the same legs: their results
 * and what the author attached to them go with them (legOrigins).
 */
export function applyEditsWithOrigins(
  editable: readonly string[],
  loop: boolean,
  edits: readonly TourEdit[],
): { route: string[]; origins: (number | undefined)[] } {
  const list = [...editable];
  const from: (number | undefined)[] = editable.map((_, index) => index);
  const check = (index: number, length: number): void => {
    if (!Number.isInteger(index) || index < 0 || index >= length) {
      throw new TourEditError(
        TourEditProblem.badIndex,
        `No stop at position ${index}; positions run from 0 to ${length - 1}.`,
      );
    }
  };
  for (const edit of edits) {
    switch (edit.kind) {
      case TourEditKind.add:
        check(edit.index, list.length + 1);
        list.splice(edit.index, 0, edit.ident.toUpperCase());
        from.splice(edit.index, 0, undefined);
        break;
      case TourEditKind.remove:
        check(edit.index, list.length);
        list.splice(edit.index, 1);
        from.splice(edit.index, 1);
        break;
      case TourEditKind.move: {
        check(edit.from, list.length);
        check(edit.to, list.length);
        const [moved] = list.splice(edit.from, 1);
        list.splice(edit.to, 0, moved as string);
        const [origin] = from.splice(edit.from, 1);
        from.splice(edit.to, 0, origin);
        break;
      }
      case TourEditKind.replace:
        check(edit.index, list.length);
        if (list[edit.index] !== edit.ident.toUpperCase()) from[edit.index] = undefined;
        list[edit.index] = edit.ident.toUpperCase();
        break;
    }
  }
  const route = loop && list.length > 0 ? [...list, list[0] as string] : list;
  // The loop's return is the old return when the base is still the base.
  const origins =
    loop && list.length > 0 ? [...from, from[0] === 0 ? editable.length : undefined] : from;
  // A loop needs a stop besides its base: base, stop, base.
  const minimum = loop ? TourLimit.minStops + 1 : TourLimit.minStops;
  if (route.length < minimum) {
    throw new TourEditError(TourEditProblem.tooFewStops, 'A route needs at least one leg.');
  }
  if (route.length > TourLimit.maxStops) {
    throw new TourEditError(
      TourEditProblem.tooManyStops,
      `A route has at most ${TourLimit.maxStops} airports.`,
    );
  }
  for (let index = 1; index < route.length; index += 1) {
    if (route[index] === route[index - 1]) {
      throw new TourEditError(
        TourEditProblem.repeatedStop,
        `${route[index]} follows itself; remove one of the two.`,
      );
    }
  }
  return { route, origins };
}

/**
 * For each leg of a new route, the index of the old leg it still is, or
 * undefined for a new leg. With the stops' origins (applyEditsWithOrigins)
 * a leg is the old one when its two stops were the old leg's two stops;
 * without them (a route read from files), the old leg between the same
 * two airports, the one at the same position first, each old leg taken
 * once. Either way a route that flies the same two airports more than
 * once (Larnaca-Paphos and back, twice) keeps each leg apart.
 */
export function legOrigins(
  previous: readonly Pick<TourLeg, 'from' | 'to'>[],
  legs: readonly Pick<TourLeg, 'from' | 'to'>[],
  stopOrigins?: readonly (number | undefined)[],
): (number | undefined)[] {
  const same = (at: number, leg: Pick<TourLeg, 'from' | 'to'>): boolean =>
    previous[at]?.from === leg.from && previous[at]?.to === leg.to;
  if (stopOrigins !== undefined) {
    return legs.map((leg, index) => {
      const at = stopOrigins[index];
      return at !== undefined && stopOrigins[index + 1] === at + 1 && same(at, leg)
        ? at
        : undefined;
    });
  }
  const used = new Set<number>();
  return legs.map((leg, index) => {
    const free = (at: number): boolean => !used.has(at) && same(at, leg);
    const at = free(index) ? index : previous.findIndex((_, other) => free(other));
    if (at < 0) return undefined;
    used.add(at);
    return at;
  });
}

export function settingsFromRequest(request: GeneratorRequest): TourSettings {
  const aircraft = AircraftClasses[request.aircraftClass];
  return {
    avoidHubs: request.avoidHubs ?? aircraft.avoidHubs,
    allowClosed: request.allowClosed ?? false,
    allowMilitary: request.allowMilitary ?? false,
    countries: request.countries ?? [],
    legMinNm: request.legMinNm ?? aircraft.legNm.min,
    legMaxNm: request.legMaxNm ?? aircraft.legNm.max,
  };
}

export function defaultRules(visualRules: boolean): TourRules {
  return {
    legOrder: LegOrder.inOrder,
    fullStop: true,
    diversion: { allowed: true, credit: DiversionCredit.completed },
    teleportDetection: true,
    flightRules: visualRules ? FlightRules.vfr : FlightRules.ifr,
    validity: null,
    allowedAircraft: null,
  };
}

function roleOf(index: number, count: number, loop: boolean): TourStop['role'] {
  if (index === 0) return StopRole.departure;
  if (index < count - 1) return StopRole.stop;
  return loop ? StopRole.return : StopRole.destination;
}

/**
 * The stops of a route. With `customsAt` (the tour clears customs), the
 * airports of entry next to a border leg are classified as customs stops,
 * so the leg card can say why they are there.
 */
export function toStops(
  route: readonly GeneratorAirport[],
  loop: boolean,
  originOf: (ident: string, index: number) => TourStop['origin'],
  customsAt?: Date,
): TourStop[] {
  const customs = new Set(customsAt === undefined ? [] : customsStopIndexes(route, customsAt));
  return route.map((airport, index) => ({
    ident: airport.ident,
    name: airport.name,
    latitude: airport.latitude,
    longitude: airport.longitude,
    elevationFeet: airport.elevationFeet ?? null,
    isoCountry: airport.isoCountry,
    role: roleOf(index, route.length, loop),
    origin: originOf(airport.ident, index),
    classification: customs.has(index) ? StopClassification.customs : null,
    ...(airport.notInXPlane === true ? { notInXPlane: true as const } : {}),
  }));
}

/** A field X-Plane does not have, as the route builder takes it: where it is, nothing more. */
export function airportNotInXPlane(stop: {
  readonly ident: string;
  readonly name: string;
  readonly latitude: number;
  readonly longitude: number;
  readonly isoCountry: string | null;
}): GeneratorAirport {
  return {
    ident: stop.ident,
    name: stop.name,
    latitude: stop.latitude,
    longitude: stop.longitude,
    kind: 'land',
    closed: false,
    isoCountry: stop.isoCountry,
    airportType: null,
    scheduledService: false,
    installedScenery: false,
    military: false,
    runways: [],
    notInXPlane: true,
  };
}

function toLegs(
  candidate: RouteCandidate,
  previous?: readonly TourLeg[],
  origins?: readonly (number | undefined)[],
): TourLeg[] {
  return candidate.legs.map((leg, index) => {
    // Keep what the author attached to a leg that is still the same leg.
    const at = origins?.[index];
    const same = at === undefined ? undefined : previous?.[at];
    return {
      ...leg,
      waypoints: same?.waypoints ?? candidate.waypoints?.[index] ?? [],
      rules: same?.rules ?? null,
      booklet: same?.booklet ?? null,
      // The same two airports: the IFR route still fits (section 22).
      ...(same?.ifr === undefined ? {} : { ifr: same.ifr }),
      // Still the same two airports: still a positioning leg (section 22.1).
      ...(same?.positioning === true ? { positioning: true } : {}),
      // And still the timetable flight between them.
      ...(same?.timetable === undefined ? {} : { timetable: same.timetable }),
    };
  });
}

function routeFigures(candidate: RouteCandidate) {
  return {
    totals: {
      totalNm: candidate.totalNm,
      flightMinutes: candidate.flightMinutes,
      days: candidate.days,
    },
    score: candidate.score,
    warnings: candidate.warnings,
  };
}

export interface NewTourOptions {
  readonly id: string;
  readonly name: string;
  readonly now: Date;
  readonly provenance: TourProvenance;
  readonly description?: string;
  readonly tags?: readonly string[];
}

/** A tour from a candidate the generator returned for `request`. */
export function tourFromCandidate(
  candidate: RouteCandidate,
  request: GeneratorRequest,
  rank: number,
  options: NewTourOptions,
): Tour {
  const aircraft = AircraftClasses[request.aircraftClass];
  const loop = request.topology !== RouteTopology.pointToPoint;
  const hub = request.topology === RouteTopology.hubAndSpoke;
  const last = candidate.airports.length - 1;
  const chosen = (index: number): boolean => index === 0 || (!loop && index === last);
  const at = options.now.toISOString();
  return {
    schemaVersion: TourFormat.schemaVersion,
    id: options.id,
    version: TourFormat.firstVersion,
    name: options.name,
    description: options.description ?? '',
    type:
      request.event === undefined
        ? TourTypeOfTopology[request.topology]
        : TourType.eventDestination,
    tags: options.tags ?? [],
    favorite: false,
    author: { name: null, source: TourSource.generator },
    createdAt: at,
    updatedAt: at,
    aircraft: { classId: aircraft.id, profile: aircraft },
    plannedAt: request.plannedAt,
    settings: settingsFromRequest(request),
    generation: { request, rank, edited: false },
    // The base is the user's at every return to it.
    stops: toStops(
      candidate.airports,
      loop,
      (ident, index) =>
        chosen(index) || (loop && index === last) || ident === candidate.airports[0]?.ident
          ? StopOrigin.user
          : StopOrigin.generator,
      request.clearCustoms === true ? new Date(request.plannedAt) : undefined,
    ),
    legs: toLegs(candidate),
    rules: {
      ...defaultRules(aircraft.visualRules),
      ...(hub ? { legOrder: LegOrder.anyOrder } : {}),
      ...(request.clearCustoms === true ? { customs: true } : {}),
    },
    sideLoops: [],
    event:
      request.event === undefined
        ? null
        : {
            name: request.event.name,
            url: request.event.url,
            startDate: request.event.startDate,
            endDate: request.event.endDate,
            ...(request.event.arrivalUrl === undefined
              ? {}
              : { arrivalUrl: request.event.arrivalUrl }),
          },
    ...routeFigures(candidate),
    provenance: options.provenance,
    progress: {
      status: TourStatus.planned,
      completedLegs: [],
      legs: [],
      startedAt: null,
      completedAt: null,
    },
  };
}

/**
 * The tour with a new route (or a new planned time), its figures
 * recalculated. `route` holds the airports in order, a loop's return
 * included; `build` works the route out (route-builder.ts).
 */
export function rerouteTour(
  tour: Tour,
  route: readonly GeneratorAirport[],
  build: (route: readonly GeneratorAirport[]) => RouteCandidate,
  changes: {
    readonly now: Date;
    readonly provenance: TourProvenance;
    readonly plannedAt?: string;
    /** Idents the user put in with this change. */
    readonly added?: readonly string[];
    /** Where each stop of the route was in the old one (applyEditsWithOrigins). */
    readonly stopOrigins?: readonly (number | undefined)[];
  },
): Tour {
  const candidate = build(route);
  const loop = isLoopType(tour.type);
  const before = new Map(tour.stops.map((stop) => [stop.ident, stop.origin]));
  const added = new Set(changes.added ?? []);
  const origins = legOrigins(tour.legs, candidate.legs, changes.stopOrigins);
  const legs = toLegs(candidate, tour.legs, origins);
  const testFly =
    tour.testFly == null
      ? {}
      : {
          testFly: {
            ...tour.testFly,
            legs: reindexResults(tour.testFly.legs, origins, legs),
          },
        };
  const sameRoute =
    route.length === tour.stops.length &&
    route.every((airport, index) => airport.ident === tour.stops[index]?.ident);
  return {
    ...tour,
    version:
      sameRoute && changes.plannedAt === undefined ? tour.version : nextVersion(tour.version),
    updatedAt: changes.now.toISOString(),
    plannedAt: changes.plannedAt ?? tour.plannedAt,
    generation:
      tour.generation === null
        ? null
        : { ...tour.generation, edited: tour.generation.edited || !sameRoute },
    stops: toStops(
      route,
      loop,
      (ident) => (added.has(ident) ? StopOrigin.user : (before.get(ident) ?? StopOrigin.user)),
      tour.rules.customs === true ? new Date(changes.plannedAt ?? tour.plannedAt) : undefined,
    ),
    legs,
    ...routeFigures(candidate),
    provenance: changes.provenance,
    progress: keepProgress(tour.progress, legs, changes.now, origins),
    ...testFly,
  };
}

/** "1.2.3" → "1.2.4"; anything else starts again at the first version. */
export function nextVersion(version: string): string {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(version);
  if (match === null) return TourFormat.firstVersion;
  return `${match[1]}.${match[2]}.${Number(match[3]) + 1}`;
}

/** Airports the user put in: never "a hub used because nothing else fit". */
export function userChosen(tour: Pick<Tour, 'stops'>, added: readonly string[] = []): string[] {
  return [
    ...tour.stops.filter((stop) => stop.origin !== StopOrigin.generator).map((s) => s.ident),
    ...added,
  ];
}

export function summarizeTour(tour: Tour): TourSummary {
  return {
    id: tour.id,
    name: tour.name,
    type: tour.type,
    tags: tour.tags,
    favorite: tour.favorite,
    status: tour.progress.status,
    aircraftClass: tour.aircraft.classId,
    route: tour.stops.map((stop) => stop.ident),
    countries: [
      ...new Set(
        tour.stops.flatMap((stop) =>
          stop.isoCountry === null ? [] : [stop.isoCountry.toUpperCase()],
        ),
      ),
    ],
    totalNm: tour.totals.totalNm,
    days: tour.totals.days,
    legs: tour.legs.length,
    updatedAt: tour.updatedAt,
    ...(tour.picture === undefined ? {} : { picture: tour.picture }),
    ...(tour.cover === undefined || tour.cover === null ? {} : { cover: tour.cover }),
    ...briefingTitles(tour),
    ...(tour.reviewed === false ? { reviewed: false as const } : {}),
    ...(tour.origin === undefined
      ? {}
      : { origin: { site: tour.origin.site, author: tour.origin.author } }),
    legsFlown: tour.progress.completedLegs.length,
    ...(tour.sourceFolder === undefined ? {} : { sourceFolder: tour.sourceFolder }),
    ...areaOf(tour),
    ...nextLegOf(tour),
  };
}

/** The box round the stops; none for a tour without any. */
function areaOf(tour: Tour): { area?: GeoBox } {
  if (tour.stops.length === 0) return {};
  const latitudes = tour.stops.map((stop) => stop.latitude);
  const longitudes = tour.stops.map((stop) => stop.longitude);
  return {
    area: {
      south: Math.min(...latitudes),
      west: Math.min(...longitudes),
      north: Math.max(...latitudes),
      east: Math.max(...longitudes),
    },
  };
}

/** The first leg not flown yet, for a tour in progress. */
function nextLegOf(tour: Tour): { nextLeg?: { index: number; from: string; to: string } } {
  if (tour.progress.status !== TourStatus.inProgress) return {};
  const flown = new Set(tour.progress.completedLegs);
  const index = tour.legs.findIndex((_, position) => !flown.has(position));
  const leg = tour.legs[index];
  return leg === undefined ? {} : { nextLeg: { index, from: leg.from, to: leg.to } };
}

/** The titles the briefings give, when any does. */
function briefingTitles(tour: Tour): { titles?: Record<string, string> } {
  const titles = Object.fromEntries(
    Object.entries(tour.briefings ?? {}).flatMap(([language, briefing]) =>
      briefing.title.trim() === '' ? [] : [[language, briefing.title.trim()]],
    ),
  );
  return Object.keys(titles).length === 0 ? {} : { titles };
}

/**
 * Words a library search matches: name, description, tags, idents, airport
 * names, and the briefings' titles and texts in every language.
 */
export function tourMatches(tour: Tour, query: string): boolean {
  return searchTextMatches(tourSearchText(tour), query);
}

/** Whether every word of the query is in a tour's search text (tourSearchText). */
export function searchTextMatches(text: string, query: string): boolean {
  const words = query
    .toLocaleLowerCase()
    .split(/\s+/)
    .filter((word) => word !== '');
  return words.every((word) => text.includes(word));
}

/** All a tour's words the library search looks in, lower case. */
export function tourSearchText(tour: Tour): string {
  return [
    tour.name,
    tour.description,
    ...tour.tags,
    tour.author.name ?? '',
    ...(tour.origin === undefined ? [] : [tour.origin.author, tour.origin.site, tour.origin.title]),
    ...tour.stops.flatMap((stop) => [stop.ident, stop.name]),
    ...Object.values(tour.briefings ?? {}).flatMap((briefing) => [briefing.title, briefing.text]),
  ]
    .join(' ')
    .toLocaleLowerCase();
}

/** The stops of a tour flown the other way round: a loop keeps its base at both ends. */
export function reversedRoute(tour: Pick<Tour, 'stops'>): string[] {
  return tour.stops.map((stop) => stop.ident).reverse();
}

/**
 * What the author attached to each leg, carried to the same leg flown the
 * other way: its rules, except those tied to the direction or the time of
 * day (departure window, route string), and its waypoints in reverse
 * order. Leg briefings are left behind: they were written for the other
 * direction.
 */
export function reversedLegExtras(
  original: readonly TourLeg[],
  legs: readonly TourLeg[],
): TourLeg[] {
  return legs.map((leg, index) => {
    // The same leg flown the other way is the one at the mirrored
    // position: a route over the same two airports twice keeps each apart.
    const opposite = (old: TourLeg | undefined): boolean =>
      old?.from === leg.to && old.to === leg.from;
    const mirrored = original[original.length - 1 - index];
    const mirror = opposite(mirrored) ? mirrored : original.find((old) => opposite(old));
    if (mirror === undefined) return leg;
    const kept: { -readonly [Key in keyof LegRules]: LegRules[Key] } = { ...mirror.rules };
    delete kept.departureWindow;
    delete kept.routeString;
    return {
      ...leg,
      waypoints: [...mirror.waypoints].reverse(),
      rules: Object.keys(kept).length === 0 ? null : kept,
      booklet: null,
    };
  });
}
