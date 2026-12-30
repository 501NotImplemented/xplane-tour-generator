/**
 * The route generator (plan, section 4; milestone M3): Point-to-Point,
 * Radial Loop and Hub and Spoke routes from a pool of airports. A Hub and
 * Spoke route is the spokes one after the other: base, stops, base, stops,
 * base…
 *
 * A candidate is a seeded random walk. From the current airport the next
 * stop is drawn among the airports whose leg falls in the class's leg range
 * and from which the route can still be finished in the legs that are left;
 * legs near the middle of the range, and airports with installed scenery,
 * are drawn more often, and airports whose scenery waits in a scenery folder
 * most of all (folder-scenery.ts). Many walks are made, duplicates dropped, each
 * remaining route is scored (P0 baseline score, with its parts), and the
 * best are returned. The same request and seed always give the same
 * candidates.
 *
 * Hub avoidance (section 5): with it on, walks first use no hubs. Only when
 * no route comes out are hubs allowed, and every hub used is reported.
 * Military airfields are left out as stops and alternates unless allowed.
 *
 * Each candidate is then scheduled from the planned time (schedule.ts): VFR
 * legs wait for civil daylight, and legs that cannot have it are marked.
 * Courses and bearings carry the magnetic variation of the planned date.
 */
import { mustPassPull, pendingPlaces, planMustPass } from './must-pass';
import { withCustomsStops } from '../customs/customs';
import { greatCircleDistanceNm, initialCourseTrue } from '../geo/great-circle';
import { fitsAircraft, isHub } from './airport-suitability';
import {
  AircraftClasses,
  ChoiceWeight,
  MustPassSteer,
  GeneratorLimit,
  MinimumProgressShare,
  RouteTopology,
  SpokeSpread,
  StopSurfaces,
  type AircraftClass,
} from './generator.constants';
import {
  GeneratorProblem,
  type GeneratorAirport,
  type GeneratorRequest,
  type GeneratorResult,
  type RouteCandidate,
} from './generator-types';
import {
  airportsInXPlane,
  folderSceneryPool,
  folderWeights,
  sceneryAllows,
} from './folder-scenery';
import { buildRoute, routeContext, type RouteContext } from './route-builder';
import { untangle } from './untangle';
import type { SightIndex } from '../sights/sight-index';
import { seededRandom, weightedPick, type Random } from './seeded-random';

const Half = 0.5;

interface Plan {
  readonly request: GeneratorRequest;
  readonly aircraft: AircraftClass;
  readonly legMin: number;
  readonly legMax: number;
  readonly avoidHubs: boolean;
  readonly maxTotalNm: number;
  readonly plannedAt: Date;
  readonly departure: GeneratorAirport;
  readonly destination: GeneratorAirport | undefined;
  /** Hub and spoke: stops on each spoke. */
  readonly spokeStops: number;
  /** Airports a stop may be. */
  readonly stopPool: readonly GeneratorAirport[];
  /** Airports an alternate may be. */
  readonly alternatePool: readonly GeneratorAirport[];
  /** Airports that suit the aircraft and the rules: where a customs stop is taken from. */
  readonly customsPool: readonly GeneratorAirport[];
  /** Sights the score counts, when the request prefers them. */
  readonly sights?: SightIndex;
}

export function generateRoutes(
  request: GeneratorRequest,
  pool: readonly GeneratorAirport[],
  /** The shipped sights (sight-index.ts); used when the request prefers sights. */
  sights?: SightIndex,
): GeneratorResult {
  const planned = planOf(request, pool);
  if (!('basePlan' in planned)) return planned;
  const basePlan: BasePlan =
    request.preferSights === true && sights !== undefined
      ? { ...planned.basePlan, sights }
      : planned.basePlan;
  const { passes } = planned;
  for (const stopPool of passes) {
    const candidates = buildCandidates({ ...basePlan, stopPool });
    if (candidates.length > 0) return { request: basePlan.request, candidates };
  }
  return failed(basePlan.request, GeneratorProblem.noRoute);
}

/**
 * The context the generator scores its candidates in, for a route made of
 * them (a hybrid): the same leg range, hubs, weights and alternates.
 */
export function generatorContext(
  request: GeneratorRequest,
  pool: readonly GeneratorAirport[],
): RouteContext | undefined {
  const planned = planOf(request, pool);
  return 'basePlan' in planned ? contextOf(planned.basePlan) : undefined;
}

type BasePlan = Omit<Plan, 'stopPool'>;

/** What a request asks of the pool, or why it cannot be planned. */
function planOf(
  request: GeneratorRequest,
  allAirports: readonly GeneratorAirport[],
): GeneratorResult | { basePlan: BasePlan; passes: (readonly GeneratorAirport[])[] } {
  const pool = folderSceneryPool(allAirports, request.folderScenery);
  const aircraft = AircraftClasses[request.aircraftClass];
  const byIdent = new Map(pool.map((airport) => [airport.ident, airport]));
  const departure = byIdent.get(request.departure.toUpperCase());
  if (departure === undefined) return failed(request, GeneratorProblem.unknownDeparture);
  if (!fitsAircraft(departure, aircraft)) {
    return failed(request, GeneratorProblem.departureUnsuitable);
  }
  let destination: GeneratorAirport | undefined;
  if (request.topology === RouteTopology.pointToPoint) {
    if (!request.destination) return failed(request, GeneratorProblem.noDestination);
    destination = byIdent.get(request.destination.toUpperCase());
    if (destination === undefined) return failed(request, GeneratorProblem.unknownDestination);
  }

  const legMin = request.legMinNm ?? aircraft.legNm.min;
  const legMax = request.legMaxNm ?? aircraft.legNm.max;
  const avoidHubs = request.avoidHubs ?? aircraft.avoidHubs;
  const excluded = new Set((request.excluded ?? []).map((ident) => ident.toUpperCase()));
  const countries = request.countries?.length ? new Set(request.countries) : undefined;
  const usable = pool.filter(
    (airport) =>
      fitsAircraft(airport, aircraft) &&
      (request.allowClosed || !airport.closed) &&
      (request.allowMilitary || !airport.military) &&
      !excluded.has(airport.ident) &&
      (countries === undefined ||
        (airport.isoCountry !== null && countries.has(airport.isoCountry))),
  );
  const hub = request.topology === RouteTopology.hubAndSpoke;
  const stops = hub
    ? clamp(request.stops, 1, GeneratorLimit.maxSpokes)
    : clamp(request.stops, 0, GeneratorLimit.maxStops);
  const spokeStops = hub
    ? clamp(request.spokeStops ?? GeneratorLimit.defaultSpokeStops, 1, GeneratorLimit.maxSpokeStops)
    : 0;
  const maxTotalNm = request.maxTotalNm ?? Number.POSITIVE_INFINITY;
  const radius = destination === undefined ? request.maxRadiusNm : undefined;
  // A spoke is a small loop: its stops lie within half of its length.
  const budget = hub ? (spokeStops + 1) * legMax : (stops + 1) * legMax;
  const reach = reachOf(departure, destination, Math.min(budget, maxTotalNm), radius);
  const avoided = new Set((request.avoided ?? []).map((ident) => ident.toUpperCase()));
  const area = request.within === undefined ? undefined : byIdent.get(request.within.ident);
  if (request.within !== undefined && area === undefined) {
    return failed(request, GeneratorProblem.noRoute);
  }
  const surfaces =
    request.stopSurface === undefined ? undefined : StopSurfaces[request.stopSurface];
  const regional = usable.filter(
    (airport) =>
      reach(airport, 0) &&
      !avoided.has(airport.ident) &&
      (area === undefined ||
        request.within === undefined ||
        greatCircleDistanceNm(area, airport) <= request.within.radiusNm) &&
      (surfaces === undefined ||
        airport.runways.some((runway) => surfaces.includes(runway.surface))) &&
      sceneryAllows(airport, request.sceneryOnly === true, request.folderScenery),
  );
  const inXPlane = airportsInXPlane(usable);
  const alternatePool = inXPlane.filter((airport) => reach(airport, aircraft.diversionNm));

  const basePlan: BasePlan = {
    request: hub ? { ...request, stops, spokeStops } : withoutSpokeStops({ ...request, stops }),
    spokeStops,
    aircraft,
    legMin,
    legMax,
    avoidHubs,
    maxTotalNm,
    plannedAt: new Date(request.plannedAt),
    departure,
    destination,
    alternatePool: avoidHubs ? alternatePool.filter((airport) => !isHub(airport)) : alternatePool,
    customsPool: inXPlane,
  };
  const passes = avoidHubs ? [regional.filter((airport) => !isHub(airport)), regional] : [regional];
  return { basePlan, passes };
}

function withoutSpokeStops(request: GeneratorRequest): GeneratorRequest {
  const copy: { -readonly [Key in keyof GeneratorRequest]?: GeneratorRequest[Key] } = {
    ...request,
  };
  delete copy.spokeStops;
  return copy as GeneratorRequest;
}

const clamp = (value: number, min: number, max: number): number =>
  Math.min(Math.max(min, Math.floor(value)), max);

function failed(request: GeneratorRequest, problem: GeneratorProblem): GeneratorResult {
  return { request, candidates: [], problem };
}

/**
 * A cheap first cut of the pool: airports that a route of at most `budget`
 * nautical miles could touch at all (and, for a loop, within the radius the
 * user set), widened by `marginNm` (for alternates).
 */
function reachOf(
  departure: GeneratorAirport,
  destination: GeneratorAirport | undefined,
  budget: number,
  maxRadiusNm: number | undefined,
): (airport: GeneratorAirport, marginNm: number) => boolean {
  if (destination === undefined) {
    // A loop never goes farther from its base than half its length.
    const radius = Math.min(budget * Half, maxRadiusNm ?? Number.POSITIVE_INFINITY);
    return (airport, margin) => greatCircleDistanceNm(departure, airport) <= radius + margin;
  }
  return (airport, margin) =>
    greatCircleDistanceNm(departure, airport) + greatCircleDistanceNm(airport, destination) <=
    budget + margin + margin;
}

function buildCandidates(plan: Plan): RouteCandidate[] {
  const random = seededRandom(plan.request.seed);
  const wanted = Math.min(
    plan.request.candidates ?? GeneratorLimit.defaultCandidates,
    GeneratorLimit.maxCandidates,
  );
  const attempts = wanted * GeneratorLimit.attemptsPerCandidate;
  const routes = new Map<string, GeneratorAirport[]>();
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const walked = walk(plan, random);
    const route =
      walked !== undefined && plan.request.clearCustoms === true
        ? withCustomsStops(walked, plan.customsPool, plan.plannedAt).airports
        : walked;
    if (route !== undefined) routes.set(route.map((airport) => airport.ident).join(' '), route);
  }
  const context = contextOf(plan);
  return withMustPass([...routes.values()], plan, context)
    .sort((a, b) => b.score.total - a.score.total || identsOf(a).localeCompare(identsOf(b)))
    .slice(0, wanted);
}

/**
 * The candidates built, through the places the request asks to fly over:
 * those whose bent legs all stay within the longest leg, when any does.
 */
function withMustPass(
  routes: readonly GeneratorAirport[][],
  plan: Plan,
  context: RouteContext,
): RouteCandidate[] {
  const points = plan.request.mustPass ?? [];
  if (points.length === 0) return routes.map((route) => buildRoute(route, context));
  const built = routes.map((route) => {
    const bends = planMustPass(route, points);
    const candidate = buildRoute(route, context, bends?.paths ?? []);
    return bends === undefined ? candidate : { ...candidate, waypoints: bends.waypoints };
  });
  const fitting = built.filter((candidate) =>
    candidate.legs.every((leg) => leg.distanceNm <= plan.legMax),
  );
  return fitting.length > 0 ? fitting : built;
}

function contextOf(plan: BasePlan): RouteContext {
  return routeContext({
    aircraft: plan.aircraft,
    plannedAt: plan.plannedAt,
    legMin: plan.legMin,
    legMax: plan.legMax,
    avoidHubs: plan.avoidHubs,
    // The user chose the departure and destination; only stops the generator
    // picked can be "a hub used because nothing else fit".
    chosen: [plan.departure.ident, ...(plan.destination ? [plan.destination.ident] : [])],
    alternatePool: plan.alternatePool,
    scoreWeights: plan.request.scoreWeights,
    customs: plan.request.clearCustoms,
    sights: plan.sights,
    ...(plan.destination !== undefined && plan.request.event?.alternates !== undefined
      ? {
          eventAlternates: {
            at: plan.destination.ident,
            idents: plan.request.event.alternates.map((ident) => ident.toUpperCase()),
          },
        }
      : {}),
  });
}

function identsOf(candidate: RouteCandidate): string {
  return candidate.airports.map((airport) => airport.ident).join(' ');
}

/** One random route, or undefined when the walk got stuck. */
function walk(plan: Plan, random: Random): GeneratorAirport[] | undefined {
  const { departure, destination } = plan;
  if (plan.request.topology === RouteTopology.hubAndSpoke) return walkSpokes(plan, random);
  const end = destination ?? departure;
  const segment = walkSegment(plan, random, {
    start: departure,
    end,
    stops: plan.request.stops,
    used: new Set([departure.ident, end.ident]),
    flown: 0,
    towardEnd: destination !== undefined,
  });
  if (segment === undefined) return undefined;
  // A walk may cross itself; the shorter order of the same stops does not.
  return untangle(
    [departure, ...segment.airports],
    (leg) => leg >= plan.legMin && leg <= plan.legMax,
  );
}

/**
 * Hub and Spoke: spoke after spoke, each a small loop from the base with
 * `spokeStops` stops. No airport but the base is used twice, and a spoke
 * that starts out the way an earlier one went is drawn less often.
 */
function walkSpokes(plan: Plan, random: Random): GeneratorAirport[] | undefined {
  const hub = plan.departure;
  const route = [hub];
  const used = new Set([hub.ident]);
  const directions: number[] = [];
  let flown = 0;
  for (let spoke = 0; spoke < plan.request.stops; spoke += 1) {
    const segment = walkSegment(plan, random, {
      start: hub,
      end: hub,
      stops: plan.spokeStops,
      used,
      flown,
      towardEnd: false,
      firstStopWeight: (airport) => {
        const course = initialCourseTrue(hub, airport);
        return directions.some(
          (other) => angleBetween(course, other) < SpokeSpread.sameDirectionDegrees,
        )
          ? SpokeSpread.sameDirectionWeight
          : 1;
      },
    });
    if (segment === undefined) return undefined;
    const first = segment.airports[0];
    if (first !== undefined) directions.push(initialCourseTrue(hub, first));
    flown = segment.flown;
    route.push(...segment.airports);
  }
  return route;
}

const FullTurn = 360;
const HalfTurn = 180;

/** The smaller angle between two courses, degrees. */
function angleBetween(a: number, b: number): number {
  const difference = Math.abs(a - b) % FullTurn;
  return difference > HalfTurn ? FullTurn - difference : difference;
}

interface Segment {
  readonly start: GeneratorAirport;
  readonly end: GeneratorAirport;
  readonly stops: number;
  /** Airports not to use as stops; the walk adds its stops to it. */
  readonly used: Set<string>;
  /** Nautical miles flown before this segment. */
  readonly flown: number;
  /** Each leg must bring the end closer (point-to-point). */
  readonly towardEnd: boolean;
  /** An extra factor on the choice of the first stop. */
  readonly firstStopWeight?: (airport: GeneratorAirport) => number;
}

/**
 * The stops from `start` to `end` and the end itself, with the miles flown
 * so far; undefined when the walk got stuck.
 */
function walkSegment(
  plan: Plan,
  random: Random,
  segment: Segment,
): { airports: GeneratorAirport[]; flown: number } | undefined {
  const { legMin, legMax } = plan;
  const { end, stops, used } = segment;
  const route = [segment.start];
  let flown = segment.flown;
  const middle = (legMin + legMax) * Half;
  const halfRange = Math.max((legMax - legMin) * Half, 1);
  const preferred = new Set((plan.request.preferred ?? []).map((ident) => ident.toUpperCase()));
  const places = plan.request.mustPass ?? [];

  for (let stop = 0; stop < stops; stop += 1) {
    const current = route[route.length - 1] as GeneratorAirport;
    const pending = places.length === 0 ? [] : pendingPlaces(route, places, MustPassSteer.passedNm);
    const legsAfter = stops - stop;
    const toEndNow = greatCircleDistanceNm(current, end);
    const choices: { airport: GeneratorAirport; leg: number }[] = [];
    for (const airport of plan.stopPool) {
      if (used.has(airport.ident)) continue;
      const leg = greatCircleDistanceNm(current, airport);
      if (leg < legMin || leg > legMax) continue;
      const toEnd = greatCircleDistanceNm(airport, end);
      if (toEnd > legsAfter * legMax) continue;
      if (flown + leg + toEnd > plan.maxTotalNm) continue;
      if (legsAfter === 1 && toEnd < legMin) continue;
      if (segment.towardEnd && toEndNow - toEnd < MinimumProgressShare * leg) continue;
      choices.push({ airport, leg });
    }
    const firstWeight = stop === 0 ? segment.firstStopWeight : undefined;
    const weight = ({ airport, leg }: (typeof choices)[number]): number =>
      (ChoiceWeight.floor + Math.max(0, 1 - Math.abs(leg - middle) / halfRange)) *
      (airport.installedScenery
        ? ChoiceWeight.installedScenery
        : airport.gateway3d === true
          ? ChoiceWeight.gateway3d
          : 1) *
      (preferred.has(airport.ident) ? ChoiceWeight.preferred : 1) *
      (pending.length === 0
        ? 1
        : 1 + MustPassSteer.weight * mustPassPull(current, airport, pending, legMax)) *
      (firstWeight === undefined ? 1 : firstWeight(airport));
    const pick = weightedPick(
      choices,
      folderWeights(choices, (choice) => choice.airport, weight),
      random,
    );
    if (pick === undefined) return undefined;
    flown += pick.leg;
    route.push(pick.airport);
    used.add(pick.airport.ident);
  }
  const last = route[route.length - 1] as GeneratorAirport;
  const finalLeg = greatCircleDistanceNm(last, end);
  if (finalLeg < legMin || finalLeg > legMax) return undefined;
  if (flown + finalLeg > plan.maxTotalNm) return undefined;
  route.push(end);
  return { airports: route.slice(1), flown: flown + finalLeg };
}
