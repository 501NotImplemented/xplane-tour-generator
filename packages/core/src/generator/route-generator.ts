/**
 * The route generator (plan, section 4; milestone M3): Point-to-Point and
 * Radial Loop routes from a pool of airports.
 *
 * A candidate is a seeded random walk. From the current airport the next
 * stop is drawn among the airports whose leg falls in the class's leg range
 * and from which the route can still be finished in the legs that are left;
 * legs near the middle of the range, and airports with installed scenery,
 * are drawn more often. Many walks are made, duplicates dropped, each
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
import { greatCircleDistanceNm } from '../geo/great-circle';
import { fitsAircraft, isHub } from './airport-suitability';
import {
  AircraftClasses,
  ChoiceWeight,
  GeneratorLimit,
  MinimumProgressShare,
  RouteTopology,
  type AircraftClass,
} from './generator.constants';
import {
  GeneratorProblem,
  type GeneratorAirport,
  type GeneratorRequest,
  type GeneratorResult,
  type RouteCandidate,
} from './generator-types';
import { buildRoute, routeContext } from './route-builder';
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
  /** Airports a stop may be. */
  readonly stopPool: readonly GeneratorAirport[];
  /** Airports an alternate may be. */
  readonly alternatePool: readonly GeneratorAirport[];
}

export function generateRoutes(
  request: GeneratorRequest,
  pool: readonly GeneratorAirport[],
): GeneratorResult {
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
  const stops = Math.min(Math.max(0, Math.floor(request.stops)), GeneratorLimit.maxStops);
  const maxTotalNm = request.maxTotalNm ?? Number.POSITIVE_INFINITY;
  const radius = destination === undefined ? request.maxRadiusNm : undefined;
  const reach = reachOf(departure, destination, Math.min((stops + 1) * legMax, maxTotalNm), radius);
  const avoided = new Set((request.avoided ?? []).map((ident) => ident.toUpperCase()));
  const regional = usable.filter((airport) => reach(airport, 0) && !avoided.has(airport.ident));
  const alternatePool = usable.filter((airport) => reach(airport, aircraft.diversionNm));

  const basePlan = {
    request: { ...request, stops },
    aircraft,
    legMin,
    legMax,
    avoidHubs,
    maxTotalNm,
    plannedAt: new Date(request.plannedAt),
    departure,
    destination,
    alternatePool: avoidHubs ? alternatePool.filter((airport) => !isHub(airport)) : alternatePool,
  };
  const passes = avoidHubs ? [regional.filter((airport) => !isHub(airport)), regional] : [regional];
  for (const stopPool of passes) {
    const candidates = buildCandidates({ ...basePlan, stopPool });
    if (candidates.length > 0) return { request: basePlan.request, candidates };
  }
  return failed(basePlan.request, GeneratorProblem.noRoute);
}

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
    const route = walk(plan, random);
    if (route !== undefined) routes.set(route.map((airport) => airport.ident).join(' '), route);
  }
  const context = routeContext({
    aircraft: plan.aircraft,
    plannedAt: plan.plannedAt,
    legMin: plan.legMin,
    legMax: plan.legMax,
    avoidHubs: plan.avoidHubs,
    // The user chose the departure and destination; only stops the generator
    // picked can be "a hub used because nothing else fit".
    chosen: [plan.departure.ident, ...(plan.destination ? [plan.destination.ident] : [])],
    alternatePool: plan.alternatePool,
  });
  return [...routes.values()]
    .map((route) => buildRoute(route, context))
    .sort((a, b) => b.score.total - a.score.total || identsOf(a).localeCompare(identsOf(b)))
    .slice(0, wanted);
}

function identsOf(candidate: RouteCandidate): string {
  return candidate.airports.map((airport) => airport.ident).join(' ');
}

/** One random route, or undefined when the walk got stuck. */
function walk(plan: Plan, random: Random): GeneratorAirport[] | undefined {
  const { departure, destination, legMin, legMax } = plan;
  const stops = plan.request.stops;
  const end = destination ?? departure;
  const route = [departure];
  const used = new Set([departure.ident, end.ident]);
  let flown = 0;
  const middle = (legMin + legMax) * Half;
  const halfRange = Math.max((legMax - legMin) * Half, 1);
  const preferred = new Set((plan.request.preferred ?? []).map((ident) => ident.toUpperCase()));

  for (let stop = 0; stop < stops; stop += 1) {
    const current = route[route.length - 1] as GeneratorAirport;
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
      if (destination !== undefined && toEndNow - toEnd < MinimumProgressShare * leg) continue;
      choices.push({ airport, leg });
    }
    const pick = weightedPick(
      choices,
      ({ airport, leg }) =>
        (ChoiceWeight.floor + Math.max(0, 1 - Math.abs(leg - middle) / halfRange)) *
        (airport.installedScenery
          ? ChoiceWeight.installedScenery
          : airport.gateway3d === true
            ? ChoiceWeight.gateway3d
            : 1) *
        (preferred.has(airport.ident) ? ChoiceWeight.preferred : 1),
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
  return route;
}
