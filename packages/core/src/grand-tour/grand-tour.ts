/**
 * Planning a Country Grand Tour (plan, section 3.10): which airports are
 * the targets, in what order they are flown, where connecting stops are
 * needed, and how the route is cut into stages.
 *
 * The order is a travelling-salesman route with a fixed start, an exact
 * optimum is not the goal: nearest neighbour, then 2-opt passes until
 * nothing improves (or a pass limit). Two targets farther apart than the
 * aircraft's longest leg get connecting stops, picked greedily from all
 * airports the aircraft can use; a target no such chain reaches is
 * reported as unreachable. The plan is deterministic: the same airports
 * and the same request give the same route.
 */
import { withCustomsStops } from '../customs/customs';
import { greatCircleDistanceNm } from '../geo/great-circle';
import { fitsAircraft, isHub } from '../generator/airport-suitability';
import { insidePolygon } from '../sights/leg-airspaces';
import { AircraftClasses, type AircraftClass } from '../generator/generator.constants';
import { FolderScenery } from '../airports/scenery-folder';
import { airportsInXPlane, sceneryAllows } from '../generator/folder-scenery';
import type { GeneratorAirport } from '../generator/generator-types';
import { GrandStageBy, GrandTourLimit } from './grand-tour.constants';
import type {
  GrandRouteStop,
  GrandStagePlan,
  GrandTourPlan,
  GrandTourRequest,
} from './grand-tour-types';

const MinutesPerHour = 60;
const MinToOrder = 2;

export class GrandTourError extends Error {
  constructor(
    readonly code: 'unknown-start' | 'no-targets' | 'too-many-targets',
    message: string,
  ) {
    super(message);
    this.name = 'GrandTourError';
  }
}

/** Whether the aircraft and the request's switches allow this airport at all. */
function usable(
  airport: GeneratorAirport,
  aircraft: AircraftClass,
  request: GrandTourRequest,
): boolean {
  return (
    fitsAircraft(airport, aircraft) &&
    (request.allowClosed || !airport.closed) &&
    (request.allowMilitary || !airport.military) &&
    !(request.avoidHubs && isHub(airport))
  );
}

/**
 * The target airports: in the area, usable by the aircraft, by the filter;
 * the start is never a target (the tour begins there).
 */
export function grandTourTargets(
  pool: readonly GeneratorAirport[],
  request: GrandTourRequest,
): GeneratorAirport[] {
  const aircraft = AircraftClasses[request.aircraftClass];
  const countries = new Set(request.countries.map((code) => code.toUpperCase()));
  const regions = new Set(request.regions.map((code) => code.toUpperCase()));
  const start = request.start.toUpperCase();
  const polygon = request.polygon ?? [];
  if (countries.size === 0 && polygon.length < GrandTourLimit.minPolygonPoints) return [];
  return pool.filter(
    (airport) =>
      airport.ident !== start &&
      (countries.size === 0 ||
        (airport.isoCountry !== null && countries.has(airport.isoCountry))) &&
      (polygon.length < GrandTourLimit.minPolygonPoints || insidePolygon(airport, polygon)) &&
      (regions.size === 0 || (airport.isoRegion !== undefined && regions.has(airport.isoRegion))) &&
      (airport.notInXPlane !== true ||
        (request.folderScenery ?? FolderScenery.ignore) !== FolderScenery.ignore) &&
      sceneryAllows(airport, request.onlyInstalledScenery, request.folderScenery) &&
      usable(airport, aircraft, request),
  );
}

/** Region codes of the country's usable airports, with their counts, most first. */
export function grandTourRegions(
  pool: readonly GeneratorAirport[],
  request: GrandTourRequest,
): { code: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const airport of grandTourTargets(pool, { ...request, regions: [] })) {
    if (airport.isoRegion === undefined) continue;
    counts.set(airport.isoRegion, (counts.get(airport.isoRegion) ?? 0) + 1);
  }
  return [...counts]
    .map(([code, count]) => ({ code, count }))
    .sort((a, b) => b.count - a.count || a.code.localeCompare(b.code));
}

/**
 * The visiting order: `points[0]` is the fixed start; the result is the
 * order of indexes, starting with 0. `closed`: the route returns to the
 * start, so that leg counts too.
 */
export function visitingOrder(
  points: readonly { readonly latitude: number; readonly longitude: number }[],
  closed: boolean,
): number[] {
  const count = points.length;
  // The start and one more: nothing to order.
  if (count <= MinToOrder) return points.map((_, index) => index);
  const distances = new Float64Array(count * count);
  for (let a = 0; a < count; a += 1) {
    for (let b = a + 1; b < count; b += 1) {
      const pa = points[a];
      const pb = points[b];
      if (pa === undefined || pb === undefined) continue;
      const nm = greatCircleDistanceNm(pa, pb);
      distances[a * count + b] = nm;
      distances[b * count + a] = nm;
    }
  }
  const d = (a: number, b: number): number => distances[a * count + b] ?? 0;

  // Nearest neighbour from the start.
  const order = [0];
  const left = new Set(points.map((_, index) => index).slice(1));
  let at = 0;
  while (left.size > 0) {
    let best = -1;
    for (const candidate of left) {
      if (best === -1 || d(at, candidate) < d(at, best)) best = candidate;
    }
    order.push(best);
    left.delete(best);
    at = best;
  }

  // 2-opt: reverse order[i..j] when that shortens the route.
  const next = (j: number): number | undefined =>
    j + 1 < count ? order[j + 1] : closed ? order[0] : undefined;
  for (let pass = 0; pass < GrandTourLimit.maxImprovementPasses; pass += 1) {
    let improved = false;
    for (let i = 1; i < count - 1; i += 1) {
      for (let j = i + 1; j < count; j += 1) {
        const before = order[i - 1] ?? 0;
        const first = order[i] ?? 0;
        const last = order[j] ?? 0;
        const after = next(j);
        const now = d(before, first) + (after === undefined ? 0 : d(last, after));
        const then = d(before, last) + (after === undefined ? 0 : d(first, after));
        if (now - then > GrandTourLimit.minImprovementNm) {
          for (let a = i, b = j; a < b; a += 1, b -= 1) {
            const swap = order[a] ?? 0;
            order[a] = order[b] ?? 0;
            order[b] = swap;
          }
          improved = true;
        }
      }
    }
    if (!improved) break;
  }
  return order;
}

/**
 * Stops from `from` towards `to`, each within a leg of the one before,
 * the last within a leg of `to`; undefined when none get there.
 */
export function connectingStops(
  from: GeneratorAirport,
  to: GeneratorAirport,
  connectors: readonly GeneratorAirport[],
  legMaxNm: number,
): GeneratorAirport[] | undefined {
  const chain: GeneratorAirport[] = [];
  let at = from;
  for (let step = 0; step < GrandTourLimit.maxConnectors; step += 1) {
    const remaining = greatCircleDistanceNm(at, to);
    let best: GeneratorAirport | undefined;
    let bestRemaining = remaining;
    for (const candidate of connectors) {
      if (candidate.ident === at.ident || candidate.ident === to.ident) continue;
      if (greatCircleDistanceNm(at, candidate) > legMaxNm) continue;
      const left = greatCircleDistanceNm(candidate, to);
      if (left < bestRemaining) {
        best = candidate;
        bestRemaining = left;
      }
    }
    if (best === undefined) return undefined;
    chain.push(best);
    if (bestRemaining <= legMaxNm) return chain;
    at = best;
  }
  return undefined;
}

/**
 * The grand tour's route and stages, from the request's start over its
 * targets. `visited` targets are left out when the request says so. With
 * `returnHome`, the route ends at `home` (default: the start; a re-plan
 * starts elsewhere but still goes home). With `clearCustoms`, Schengen
 * membership is that of `at`, the first stage's departure.
 */
export function planGrandTour(
  pool: readonly GeneratorAirport[],
  request: GrandTourRequest,
  visited: ReadonlySet<string> = new Set(),
  home?: string,
  at: Date = new Date(),
): GrandTourPlan {
  const aircraft = AircraftClasses[request.aircraftClass];
  const byIdent = new Map(pool.map((airport) => [airport.ident, airport]));
  const start = byIdent.get(request.start.toUpperCase());
  if (start === undefined) {
    throw new GrandTourError('unknown-start', `No airport ${request.start} to start from.`);
  }
  const all = grandTourTargets(pool, request);
  const targets = request.skipVisited ? all.filter((airport) => !visited.has(airport.ident)) : all;
  if (targets.length > GrandTourLimit.maxTargets) {
    throw new GrandTourError(
      'too-many-targets',
      `${targets.length} airports match; at most ${GrandTourLimit.maxTargets} make a grand tour.`,
    );
  }
  const regions = grandTourRegions(pool, request).filter(
    (region) => request.regions.length === 0 || request.regions.includes(region.code),
  );
  if (targets.length === 0) {
    return {
      area: all.map((airport) => airport.ident),
      targets: [],
      skippedVisited: all.length,
      unreachable: [],
      stages: [],
      legs: 0,
      connectors: 0,
      customsStops: 0,
      distanceNm: 0,
      flightMinutes: 0,
      regions,
    };
  }

  const points = [start, ...targets];
  const homeAirport = byIdent.get((home ?? start.ident).toUpperCase()) ?? start;
  const order = visitingOrder(points, request.returnHome && homeAirport.ident === start.ident);
  const ordered = order.map((index) => points[index]).filter((p) => p !== undefined);
  const connectors = airportsInXPlane(pool).filter((airport) => usable(airport, aircraft, request));
  const legMax = aircraft.legNm.max;

  const walked: GrandRouteStop[] = [{ ident: start.ident, connector: false }];
  const unreachable: string[] = [];
  let here = start;
  const goTo = (target: GeneratorAirport): boolean => {
    if (greatCircleDistanceNm(here, target) > legMax) {
      const chain = connectingStops(here, target, connectors, legMax);
      if (chain === undefined) return false;
      for (const stop of chain) walked.push({ ident: stop.ident, connector: true });
    }
    walked.push({ ident: target.ident, connector: false });
    here = target;
    return true;
  };
  for (const target of ordered.slice(1)) {
    if (!goTo(target)) unreachable.push(target.ident);
  }
  if (request.returnHome && here.ident !== homeAirport.ident) goTo(homeAirport);
  const route =
    request.clearCustoms === true ? withCustomsRoute(walked, byIdent, connectors, at) : walked;

  const stages = cutStages(route, request, byIdent, aircraft.cruiseKts);
  const distanceNm = stages.reduce((sum, stage) => sum + stage.distanceNm, 0);
  return {
    area: all.map((airport) => airport.ident),
    targets: targets.map((airport) => airport.ident).filter((id) => !unreachable.includes(id)),
    skippedVisited: all.length - targets.length,
    unreachable,
    stages,
    legs: route.length - 1,
    connectors: route.filter((stop) => stop.connector).length,
    customsStops: route.filter((stop) => stop.customs === true).length,
    distanceNm,
    flightMinutes: (distanceNm / aircraft.cruiseKts) * MinutesPerHour,
    regions,
  };
}

/**
 * The route with an airport of entry put in at each border leg that
 * leaves from or lands at an airport that is not one, as the generator
 * does (withCustomsStops); the stops put in are connectors.
 */
function withCustomsRoute(
  route: readonly GrandRouteStop[],
  byIdent: ReadonlyMap<string, GeneratorAirport>,
  connectors: readonly GeneratorAirport[],
  at: Date,
): GrandRouteStop[] {
  const airports = route
    .map((stop) => byIdent.get(stop.ident))
    .filter((airport) => airport !== undefined);
  if (airports.length !== route.length) return [...route];
  const cleared = withCustomsStops(airports, connectors, at).airports;
  // The planned stops come back in order; whatever lies between is put in.
  const result: GrandRouteStop[] = [];
  let next = 0;
  for (const airport of cleared) {
    const planned = route[next];
    if (planned !== undefined && planned.ident === airport.ident) {
      result.push(planned);
      next += 1;
    } else {
      result.push({ ident: airport.ident, connector: true, customs: true });
    }
  }
  return result;
}

/**
 * The route in stages; each stage starts where the one before ended.
 * Every `stageLegs` legs; or, by hours, before a leg that would take the
 * stage past `stageHours` at cruise speed; or, by region, before the leg to
 * a target in another region than the stage's first target. A stage never
 * has more than `stageLegs` legs, nor fewer than one.
 */
function cutStages(
  route: readonly GrandRouteStop[],
  request: GrandTourRequest,
  byIdent: ReadonlyMap<string, GeneratorAirport>,
  cruiseKts: number,
): GrandStagePlan[] {
  const by = request.stageBy ?? GrandStageBy.legs;
  const maxLegs = request.stageLegs;
  const maxMinutes = (request.stageHours ?? GrandTourLimit.defaultStageHours) * MinutesPerHour;
  const legNm = (index: number): number => {
    const from = byIdent.get(route[index - 1]?.ident ?? '');
    const to = byIdent.get(route[index]?.ident ?? '');
    return from === undefined || to === undefined ? 0 : greatCircleDistanceNm(from, to);
  };
  const regionOf = (stop: GrandRouteStop | undefined): string | undefined =>
    stop === undefined || stop.connector ? undefined : byIdent.get(stop.ident)?.isoRegion;

  const stages: GrandStagePlan[] = [];
  let first = 0;
  let distanceNm = 0;
  let region: string | undefined;
  for (let index = 1; index < route.length; index += 1) {
    const legs = index - 1 - first;
    const nm = legNm(index);
    const next = regionOf(route[index]);
    const cut =
      legs > 0 &&
      (legs >= maxLegs ||
        (by === GrandStageBy.hours &&
          ((distanceNm + nm) / cruiseKts) * MinutesPerHour > maxMinutes) ||
        (by === GrandStageBy.region &&
          next !== undefined &&
          region !== undefined &&
          next !== region));
    if (cut) {
      stages.push({ stops: route.slice(first, index), distanceNm });
      first = index - 1;
      distanceNm = 0;
      region = undefined;
    }
    distanceNm += nm;
    region ??= next;
  }
  if (route.length > 1) stages.push({ stops: route.slice(first), distanceNm });
  return stages;
}
