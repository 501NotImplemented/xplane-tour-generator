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
import { greatCircleDistanceNm, initialCourseTrue } from '../geo/great-circle';
import { magneticVariation, toMagnetic } from '../geo/magnetic';
import { fitsAircraft, isHub, usableRunwayMeters } from './airport-suitability';
import {
  AircraftClasses,
  ChoiceWeight,
  GeneratorLimit,
  MinimumProgressShare,
  RouteTopology,
  ScoreScale,
  ScoreWeight,
  SizeBuckets,
  type AircraftClass,
} from './generator.constants';
import {
  GeneratorProblem,
  WarningCode,
  type Alternate,
  type GeneratorAirport,
  type GeneratorRequest,
  type GeneratorResult,
  type RouteCandidate,
  type RouteLeg,
  type RouteWarning,
  type ScoreBreakdown,
} from './generator-types';
import { scheduleLegs } from './schedule';
import { seededRandom, weightedPick, type Random } from './seeded-random';

const Half = 0.5;
const SurfaceVarietyCap = 3;
const SizeVarietyCap = SizeBuckets.length + 1;
const ScoreDecimals = 10;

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
  const regional = usable.filter((airport) => reach(airport, 0));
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
  const variations = new Map<string, number>();
  const variationAt = (airport: GeneratorAirport): number => {
    let variation = variations.get(airport.ident);
    if (variation === undefined) {
      variation = magneticVariation(airport, plan.plannedAt);
      variations.set(airport.ident, variation);
    }
    return variation;
  };
  const alternates = alternateFinder(plan, variationAt);
  return [...routes.values()]
    .map((route) => toCandidate(plan, route, alternates, variationAt))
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
        (airport.installedScenery ? ChoiceWeight.installedScenery : 1),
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

/** Alternates near a leg's destination, found once per destination. */
function alternateFinder(
  plan: Plan,
  variationAt: (airport: GeneratorAirport) => number,
): (leg: { from: string; to: GeneratorAirport }) => Alternate[] {
  const near = new Map<string, Alternate[]>();
  const radius = plan.aircraft.diversionNm;
  return ({ from, to }) => {
    let list = near.get(to.ident);
    if (list === undefined) {
      list = [];
      for (const airport of plan.alternatePool) {
        if (airport.ident === to.ident) continue;
        const distanceNm = greatCircleDistanceNm(to, airport);
        if (distanceNm > radius) continue;
        const bearingTrue = initialCourseTrue(to, airport);
        list.push({
          ident: airport.ident,
          name: airport.name,
          latitude: airport.latitude,
          longitude: airport.longitude,
          distanceNm,
          bearingTrue,
          bearingMagnetic: toMagnetic(bearingTrue, variationAt(to)),
          longestRunwayMeters: usableRunwayMeters(airport, plan.aircraft),
        });
      }
      list.sort((a, b) => a.distanceNm - b.distanceNm || a.ident.localeCompare(b.ident));
      near.set(to.ident, list);
    }
    return list
      .filter((alternate) => alternate.ident !== from)
      .slice(0, GeneratorLimit.alternatesPerLeg);
  };
}

function toCandidate(
  plan: Plan,
  route: readonly GeneratorAirport[],
  alternates: (leg: { from: string; to: GeneratorAirport }) => Alternate[],
  variationAt: (airport: GeneratorAirport) => number,
): RouteCandidate {
  const pairs = route.slice(1).map((to, index) => {
    const from = route[index] as GeneratorAirport;
    return { from, to, distanceNm: greatCircleDistanceNm(from, to) };
  });
  const schedule = scheduleLegs(pairs, plan.aircraft, plan.plannedAt);
  const legs: RouteLeg[] = [];
  const warnings: RouteWarning[] = [];
  for (const [index, { from, to, distanceNm }] of pairs.entries()) {
    const times = schedule.legs[index] as (typeof schedule.legs)[number];
    const legAlternates = alternates({ from: from.ident, to });
    if (legAlternates.length === 0) {
      warnings.push({
        code: WarningCode.noAlternate,
        leg: index,
        radiusNm: plan.aircraft.diversionNm,
      });
    }
    if (times.dark) warnings.push({ code: WarningCode.darkLeg, leg: index });
    const courseTrue = initialCourseTrue(from, to);
    const variation = variationAt(from);
    legs.push({
      from: from.ident,
      to: to.ident,
      distanceNm,
      courseTrue,
      courseMagnetic: toMagnetic(courseTrue, variation),
      variation,
      departAt: times.departAt.toISOString(),
      arriveAt: times.arriveAt.toISOString(),
      minutes: times.minutes,
      alternates: legAlternates,
    });
  }
  const unique = uniqueAirports(route);
  // The user chose the departure and destination; only stops the generator
  // picked can be "a hub used because nothing else fit".
  const chosen = new Set([plan.departure.ident, plan.destination?.ident]);
  for (const airport of unique) {
    if (plan.avoidHubs && isHub(airport) && !chosen.has(airport.ident)) {
      warnings.push({ code: WarningCode.hubUsed, ident: airport.ident });
    }
    if (airport.closed) warnings.push({ code: WarningCode.closedAirport, ident: airport.ident });
    if (airport.military) {
      warnings.push({ code: WarningCode.militaryAirport, ident: airport.ident });
    }
  }
  const darkLegs = schedule.legs.filter((leg) => leg.dark).length;
  return {
    airports: route,
    legs,
    totalNm: legs.reduce((sum, leg) => sum + leg.distanceNm, 0),
    flightMinutes: legs.reduce((sum, leg) => sum + leg.minutes, 0),
    days: schedule.days,
    score: score(plan, unique, legs, darkLegs),
    warnings,
  };
}

function uniqueAirports(route: readonly GeneratorAirport[]): GeneratorAirport[] {
  return [...new Map(route.map((airport) => [airport.ident, airport])).values()];
}

/** P0 baseline score (section 4): each part 0–100, and their weighted mean. */
export function score(
  plan: Pick<Plan, 'legMin' | 'legMax' | 'aircraft' | 'avoidHubs'>,
  airports: readonly GeneratorAirport[],
  legs: readonly Pick<RouteLeg, 'distanceNm' | 'alternates'>[],
  darkLegs = 0,
): ScoreBreakdown {
  const middle = (plan.legMin + plan.legMax) * Half;
  const halfRange = Math.max((plan.legMax - plan.legMin) * Half, 1);
  const legFit = mean(
    legs.map((leg) => clamp01(1 - Math.abs(leg.distanceNm - middle) / halfRange)),
  );

  const surfaces = new Set(airports.map((airport) => mainSurface(airport)));
  const sizes = new Set(
    airports.map((airport) => sizeBucket(usableRunwayMeters(airport, plan.aircraft))),
  );
  const variety = mean([
    surfaces.size / Math.min(SurfaceVarietyCap, airports.length),
    sizes.size / Math.min(SizeVarietyCap, airports.length),
  ]);
  const scenery = mean(airports.map((airport) => (airport.installedScenery ? 1 : 0)));
  const gaSuitability = plan.avoidHubs
    ? mean(airports.map((airport) => (isHub(airport) || airport.scheduledService ? 0 : 1)))
    : 1;
  const alternates = mean(legs.map((leg) => (leg.alternates.length > 0 ? 1 : 0)));
  const spread = clamp01(meanPairwiseNm(airports) / plan.legMax);
  const daylight = legs.length === 0 ? 1 : 1 - darkLegs / legs.length;

  const parts = { legFit, variety, scenery, gaSuitability, alternates, spread, daylight };
  let weighted = 0;
  let weights = 0;
  for (const key of Object.keys(ScoreWeight) as (keyof typeof ScoreWeight)[]) {
    weighted += parts[key] * ScoreWeight[key];
    weights += ScoreWeight[key];
  }
  return {
    legFit: asScore(legFit),
    variety: asScore(variety),
    scenery: asScore(scenery),
    gaSuitability: asScore(gaSuitability),
    alternates: asScore(alternates),
    spread: asScore(spread),
    daylight: asScore(daylight),
    total: asScore(weighted / weights),
  };
}

function mainSurface(airport: GeneratorAirport): string {
  let best = airport.runways[0];
  for (const runway of airport.runways) {
    if (best === undefined || runway.lengthMeters > best.lengthMeters) best = runway;
  }
  return best?.surface ?? '';
}

function sizeBucket(meters: number): number {
  const bucket = SizeBuckets.findIndex((limit) => meters < limit);
  return bucket === -1 ? SizeBuckets.length : bucket;
}

function meanPairwiseNm(airports: readonly GeneratorAirport[]): number {
  let sum = 0;
  let pairs = 0;
  for (let i = 0; i < airports.length; i += 1) {
    for (let j = i + 1; j < airports.length; j += 1) {
      sum += greatCircleDistanceNm(
        airports[i] as GeneratorAirport,
        airports[j] as GeneratorAirport,
      );
      pairs += 1;
    }
  }
  return pairs === 0 ? 0 : sum / pairs;
}

function mean(values: readonly number[]): number {
  return values.length === 0 ? 0 : values.reduce((sum, value) => sum + value, 0) / values.length;
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function asScore(share: number): number {
  return Math.round(share * ScoreScale * ScoreDecimals) / ScoreDecimals;
}
