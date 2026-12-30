/**
 * A route from an ordered list of airports: legs with courses, times and
 * alternates, the warnings, and the score (plan, section 4). The generator
 * builds its candidates with it, and editing a tour (M5) builds the edited
 * route with it, so a route is worked out by one rule wherever it comes from.
 */
import {
  checkCustomsLeg,
  customsStopIndexes,
  CustomsStatus,
  isAirportOfEntry,
  needsCustoms,
} from '../customs/customs';
import { greatCircleDistanceNm, initialCourseTrue, type GeoPoint } from '../geo/great-circle';
import { magneticVariation, toMagnetic } from '../geo/magnetic';
import { isHub, usableRunwayMeters } from './airport-suitability';
import { alternatesNear } from './alternates';
import { runwayFit, type TourAircraftPerformance } from '../aircraft/runway-need';
import {
  AircraftClassId,
  ClosedAirspaceCountries,
  GeneratorLimit,
  ScoreScale,
  SceneryValue,
  ScoreParts,
  SightScore,
  SizeBuckets,
  scoreWeightsOf,
  type AircraftClass,
  type ScorePart,
  type ScoreWeights,
} from './generator.constants';
import {
  WarningCode,
  type Alternate,
  type GeneratorAirport,
  type RouteCandidate,
  type RouteLeg,
  type RouteWarning,
  type ScoreBreakdown,
} from './generator-types';
import { scheduleLegs } from './schedule';
import { legSightPlaces, type SightIndex } from '../sights/sight-index';

const Half = 0.5;
const SurfaceVarietyCap = 3;
const SizeVarietyCap = SizeBuckets.length + 1;
const ScoreDecimals = 10;

/** What a route is worked out against. */
export interface RouteContext {
  readonly aircraft: AircraftClass;
  readonly plannedAt: Date;
  readonly legMin: number;
  readonly legMax: number;
  readonly avoidHubs: boolean;
  /** Airports the user chose: never reported as "a hub used". */
  readonly chosen: ReadonlySet<string>;
  /** Magnetic variation at an airport on the planned date, degrees east. */
  readonly variationAt: (airport: GeneratorAirport) => number;
  /**
   * Alternates of a leg, best first; never the leg's departure. With
   * ntryFirst (a border leg that clears customs), airports of entry come
   * first, so a diversion still lands where customs can be cleared.
   */
  readonly alternatesFor: (from: string, to: GeneratorAirport, entryFirst?: boolean) => Alternate[];
  /** The weight of each part of the score; absent: balanced. */
  readonly scoreWeights?: Readonly<Record<ScorePart, number>>;
  /** Clear customs at the border: border legs are checked (customs.ts). */
  readonly customs?: boolean;
  /**
   * The runway the pilot's aircraft needs, from its Little Navmap
   * performance file; absent: runways are not checked.
   */
  readonly runwayNeed?: RunwayNeed;
  /** Sights to score legs by; absent: the sights part is not counted. */
  readonly sights?: SightIndex;
}

/** What runway an aircraft needs (runway-need.ts). */
export type RunwayNeed = Pick<TourAircraftPerformance, 'name' | 'minRunwayMeters' | 'runwayType'>;

/**
 * Classes flown from field to field: a short hop is a normal leg for them,
 * not one to warn of.
 */
const NoShortestLeg: ReadonlySet<AircraftClassId> = new Set([
  AircraftClassId.ultralight,
  AircraftClassId.stol,
  AircraftClassId.lightPiston,
  AircraftClassId.seaplane,
  AircraftClassId.helicopter,
]);

export interface RouteContextOptions {
  readonly aircraft: AircraftClass;
  readonly plannedAt: Date;
  readonly legMin?: number;
  readonly legMax?: number;
  readonly avoidHubs?: boolean;
  readonly chosen?: Iterable<string>;
  /** Airports that may be alternates (already filtered by the rules). */
  readonly alternatePool: readonly GeneratorAirport[];
  readonly alternatesPerLeg?: number;
  readonly scoreWeights?: ScoreWeights | undefined;
  readonly customs?: boolean | undefined;
  readonly runwayNeed?: RunwayNeed | undefined;
  readonly sights?: SightIndex | undefined;
  /**
   * An event's overflow airports (plan, section 3.9): at the event airport
   * they come first among the alternates, in the event's order, when they
   * are within diversion range and usable.
   */
  readonly eventAlternates?:
    { readonly at: string; readonly idents: readonly string[] } | undefined;
}

/** A context that works variation and alternates out once per airport. */
/** Custom scenery counts fully, Gateway 3D partly (SceneryValue). */
export function sceneryValue(
  airport: Pick<GeneratorAirport, 'installedScenery' | 'gateway3d' | 'sceneryFolder'>,
): number {
  if (airport.installedScenery) return SceneryValue.installed;
  if (airport.sceneryFolder === true) return SceneryValue.folder;
  return airport.gateway3d === true ? SceneryValue.gateway3d : SceneryValue.none;
}

export function routeContext(options: RouteContextOptions): RouteContext {
  const { aircraft, plannedAt } = options;
  const variations = new Map<string, number>();
  const variationAt = (airport: GeneratorAirport): number => {
    let variation = variations.get(airport.ident);
    if (variation === undefined) {
      variation = magneticVariation(airport, plannedAt);
      variations.set(airport.ident, variation);
    }
    return variation;
  };
  const near = new Map<string, Alternate[]>();
  const perLeg = options.alternatesPerLeg ?? GeneratorLimit.alternatesPerLeg;
  const alternatesFor = (from: string, to: GeneratorAirport, entryFirst = false): Alternate[] => {
    let list = near.get(to.ident);
    if (list === undefined) {
      list = alternatesNear(
        to,
        options.alternatePool,
        aircraft,
        aircraft.diversionNm,
        variationAt(to),
      );
      near.set(to.ident, list);
    }
    const event = options.eventAlternates;
    const usable = list.filter((alternate) => alternate.ident !== from);
    const others =
      event === undefined || event.at !== to.ident
        ? usable
        : [
            ...event.idents.flatMap((ident) =>
              usable.filter((alternate) => alternate.ident === ident),
            ),
            ...usable.filter((alternate) => !event.idents.includes(alternate.ident)),
          ];
    const ordered = entryFirst
      ? [
          ...others.filter((alternate) => isAirportOfEntry(alternate.ident)),
          ...others.filter((alternate) => !isAirportOfEntry(alternate.ident)),
        ]
      : others;
    return ordered.slice(0, perLeg);
  };
  return {
    aircraft,
    plannedAt,
    legMin: options.legMin ?? aircraft.legNm.min,
    legMax: options.legMax ?? aircraft.legNm.max,
    avoidHubs: options.avoidHubs ?? aircraft.avoidHubs,
    chosen: new Set(options.chosen ?? []),
    variationAt,
    alternatesFor,
    scoreWeights: scoreWeightsOf(options.scoreWeights),
    ...(options.customs === true ? { customs: true } : {}),
    ...(options.runwayNeed === undefined ? {} : { runwayNeed: options.runwayNeed }),
    ...(options.sights === undefined ? {} : { sights: options.sights }),
  };
}

/** The route through `route` (at least two airports), scheduled from the planned time. */
export function buildRoute(
  route: readonly GeneratorAirport[],
  context: RouteContext,
  /**
   * The points each leg passes between its airports (an imported plan's
   * waypoints): the leg is as long as the way through them. A loop over
   * the Everest from Lukla back to Lukla is not 0 NM.
   */
  paths: readonly (readonly GeoPoint[] | undefined)[] = [],
): RouteCandidate {
  const pairs = route.slice(1).map((to, index) => {
    const from = route[index] as GeneratorAirport;
    return { from, to, distanceNm: pathDistanceNm(from, paths[index] ?? [], to) };
  });
  const schedule = scheduleLegs(pairs, context.aircraft, context.plannedAt);
  const legs: RouteLeg[] = [];
  const warnings: RouteWarning[] = [];
  for (const [index, { from, to, distanceNm }] of pairs.entries()) {
    const times = schedule.legs[index] as (typeof schedule.legs)[number];
    const borderLeg =
      context.customs === true && needsCustoms(from.isoCountry, to.isoCountry, times.departAt);
    const legAlternates = context.alternatesFor(from.ident, to, borderLeg);
    if (legAlternates.length === 0) {
      warnings.push({
        code: WarningCode.noAlternate,
        leg: index,
        radiusNm: context.aircraft.diversionNm,
      });
    }
    if (times.dark) warnings.push({ code: WarningCode.darkLeg, leg: index });
    if (distanceNm > context.legMax) {
      warnings.push({ code: WarningCode.legTooLong, leg: index, limitNm: context.legMax });
    } else if (distanceNm < context.legMin && !NoShortestLeg.has(context.aircraft.id)) {
      warnings.push({ code: WarningCode.legTooShort, leg: index, limitNm: context.legMin });
    }
    if (context.customs === true) {
      const customs = checkCustomsLeg(from, to, times.departAt);
      for (const ident of customs.missing) {
        warnings.push({ code: WarningCode.customsMissing, leg: index, ident });
      }
      if (customs.status === CustomsStatus.notCovered) {
        for (const ident of customs.notCovered) {
          warnings.push({ code: WarningCode.customsNotCovered, leg: index, ident });
        }
      }
    }
    const courseTrue = initialCourseTrue(from, to);
    const variation = context.variationAt(from);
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
  const closedCountry = unique.find(
    (airport) => airport.isoCountry !== null && ClosedAirspaceCountries.has(airport.isoCountry),
  )?.isoCountry;
  if (closedCountry != null) {
    warnings.unshift({ code: WarningCode.simulationOnly, ident: closedCountry });
  }
  // An airport of entry the rule asks for is not "a hub used because nothing else fit".
  const forCustoms = new Set(
    context.customs === true
      ? customsStopIndexes(route, context.plannedAt).map((index) => route[index]?.ident)
      : [],
  );
  for (const airport of unique) {
    if (airport.notInXPlane === true) {
      warnings.push({ code: WarningCode.notInXPlane, ident: airport.ident });
      // Nothing else is known of it, unless a scenery folder has its pack.
      if (airport.runways.length === 0) continue;
    }
    if (
      context.avoidHubs &&
      isHub(airport) &&
      !context.chosen.has(airport.ident) &&
      !forCustoms.has(airport.ident)
    ) {
      warnings.push({ code: WarningCode.hubUsed, ident: airport.ident });
    }
    const need = context.runwayNeed;
    const fit = need === undefined ? undefined : runwayFit(airport, need);
    if (need !== undefined && fit !== undefined && !fit.fits) {
      warnings.push({
        code: WarningCode.unsuitableAirport,
        ident: airport.ident,
        longestMeters: fit.longestMeters,
        needMeters: need.minRunwayMeters,
        runwayType: need.runwayType,
        aircraftName: need.name,
      });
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
    score: score(context, unique, legs, darkLegs),
    warnings,
  };
}

/** The length of the way from one point through others to the last. */
export function pathDistanceNm(from: GeoPoint, through: readonly GeoPoint[], to: GeoPoint): number {
  const points = [from, ...through, to];
  return points
    .slice(1)
    .reduce(
      (sum, point, index) => sum + greatCircleDistanceNm(points[index] as GeoPoint, point),
      0,
    );
}

function uniqueAirports(route: readonly GeneratorAirport[]): GeneratorAirport[] {
  return [...new Map(route.map((airport) => [airport.ident, airport])).values()];
}

/** P0 baseline score (section 4): each part 0–100, and their weighted mean. */
export function score(
  context: Pick<
    RouteContext,
    'legMin' | 'legMax' | 'aircraft' | 'avoidHubs' | 'scoreWeights' | 'sights'
  >,
  airports: readonly GeneratorAirport[],
  legs: readonly Pick<RouteLeg, 'distanceNm' | 'alternates' | 'from' | 'to'>[],
  darkLegs = 0,
): ScoreBreakdown {
  const middle = (context.legMin + context.legMax) * Half;
  const halfRange = Math.max((context.legMax - context.legMin) * Half, 1);
  const legFit = mean(
    legs.map((leg) => clamp01(1 - Math.abs(leg.distanceNm - middle) / halfRange)),
  );

  const surfaces = new Set(airports.map((airport) => mainSurface(airport)));
  const sizes = new Set(
    airports.map((airport) => sizeBucket(usableRunwayMeters(airport, context.aircraft))),
  );
  // More kinds than the cap (a world tour) is full marks, not more.
  const variety = mean([
    clamp01(surfaces.size / Math.min(SurfaceVarietyCap, airports.length)),
    clamp01(sizes.size / Math.min(SizeVarietyCap, airports.length)),
  ]);
  const scenery = mean(airports.map(sceneryValue));
  const gaSuitability = context.avoidHubs
    ? mean(airports.map((airport) => (isHub(airport) || airport.scheduledService ? 0 : 1)))
    : 1;
  const alternates = mean(legs.map((leg) => (leg.alternates.length > 0 ? 1 : 0)));
  const spread = clamp01(meanPairwiseNm(airports) / context.legMax);
  const daylight = legs.length === 0 ? 1 : 1 - darkLegs / legs.length;

  const sights =
    context.sights === undefined ? undefined : sightsPart(context.sights, airports, legs);
  const parts = {
    legFit,
    variety,
    scenery,
    gaSuitability,
    alternates,
    spread,
    daylight,
    sights: sights ?? 0,
  };
  const weightOf = context.scoreWeights ?? scoreWeightsOf();
  let weighted = 0;
  let weights = 0;
  for (const key of ScoreParts) {
    if (key === 'sights' && sights === undefined) continue;
    weighted += parts[key] * weightOf[key];
    weights += weightOf[key];
  }
  return {
    legFit: asScore(legFit),
    variety: asScore(variety),
    scenery: asScore(scenery),
    gaSuitability: asScore(gaSuitability),
    alternates: asScore(alternates),
    spread: asScore(spread),
    daylight: asScore(daylight),
    ...(sights === undefined ? {} : { sights: asScore(sights) }),
    // Every part turned off: no part says anything, so the total is 0.
    total: asScore(weights === 0 ? 0 : weighted / weights),
  };
}

/**
 * Places worth seeing per leg, up to `SightScore.placesPerLeg` for full
 * marks, averaged over the legs short enough to look; undefined when none is.
 */
function sightsPart(
  index: SightIndex,
  airports: readonly GeneratorAirport[],
  legs: readonly Pick<RouteLeg, 'from' | 'to'>[],
): number | undefined {
  const byIdent = new Map(airports.map((airport) => [airport.ident, airport]));
  const shares: number[] = [];
  for (const leg of legs) {
    const from = byIdent.get(leg.from);
    const to = byIdent.get(leg.to);
    if (from === undefined || to === undefined) continue;
    const places = legSightPlaces(from, to, index);
    if (places !== undefined) shares.push(clamp01(places.length / SightScore.placesPerLeg));
  }
  return shares.length === 0 ? undefined : mean(shares);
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
