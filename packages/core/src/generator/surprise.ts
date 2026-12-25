/**
 * Surprise Me (plan, section 3.4): a route the pilot did not plan, within
 * the limits they set. From a seed it draws the route's shape (point to
 * point, loop, or hub and spoke), the departure when none is given (an
 * airport with scenery is drawn more often), the number of stops and, for a
 * point-to-point route, a destination; then the generator makes the
 * candidates as for any request.
 *
 * The result carries the complete request it ran, with its own seed, so the
 * same routes can be made again and saved like any others. When a draw
 * gives no route (an island, a class that fits few airports), the next
 * draw is tried, a few times.
 */
import { greatCircleDistanceNm } from '../geo/great-circle';
import { fitsAircraft, isHub } from './airport-suitability';
import {
  AircraftClasses,
  RouteTopology,
  type AircraftClassId,
  type ScoreWeights,
} from './generator.constants';
import {
  GeneratorProblem,
  type GeneratorAirport,
  type GeneratorRequest,
  type GeneratorResult,
} from './generator-types';
import { generateRoutes } from './route-generator';
import type { FolderScenery } from '../airports/scenery-folder';
import { folderSceneryPool, folderWeights } from './folder-scenery';
import type { SightIndex } from '../sights/sight-index';
import { seededRandom, weightedPick, type Random } from './seeded-random';
import { SurpriseLimit, SurpriseShapes } from './surprise.constants';

export interface SurpriseRequest {
  readonly aircraftClass: AircraftClassId;
  readonly seed: number;
  /** ISO 8601 UTC. */
  readonly plannedAt: string;
  /** The base; absent: drawn too. */
  readonly departure?: string;
  /** Only these countries (ISO alpha-2) for every airport of the route. */
  readonly countries?: readonly string[];
  readonly avoidHubs?: boolean;
  readonly allowClosed?: boolean;
  readonly allowMilitary?: boolean;
  /** Clear customs at the border (customs.ts); absent: off. */
  readonly clearCustoms?: boolean;
  /** Prefer routes past well-known sights (sight-index.ts); absent: off. */
  readonly preferSights?: boolean;
  readonly avoided?: readonly string[];
  readonly preferred?: readonly string[];
  /** Airports whose scenery waits in a scenery folder; absent: preferred. */
  readonly folderScenery?: FolderScenery;
  readonly candidates?: number;
  readonly scoreWeights?: ScoreWeights;
}

const Uint32 = 0x1_0000_0000;

const between = (random: Random, range: { readonly min: number; readonly max: number }): number =>
  range.min + Math.floor(random() * (range.max - range.min + 1));

const sceneryWeight = (airport: GeneratorAirport): number =>
  airport.installedScenery
    ? SurpriseLimit.installedSceneryWeight
    : airport.gateway3d === true
      ? SurpriseLimit.gateway3dWeight
      : 1;

/** A departure or a destination drawn from these: airports with scenery more often. */
export function pickEnd(
  airports: readonly GeneratorAirport[],
  random: Random,
): GeneratorAirport | undefined {
  return weightedPick(
    airports,
    folderWeights(airports, (airport) => airport, sceneryWeight),
    random,
  );
}

/** The concrete generator request of one draw; undefined when nothing fits. */
export function surpriseDraw(
  input: SurpriseRequest,
  allAirports: readonly GeneratorAirport[],
  random: Random,
): GeneratorRequest | undefined {
  const pool = folderSceneryPool(allAirports, input.folderScenery);
  const aircraft = AircraftClasses[input.aircraftClass];
  const avoidHubs = input.avoidHubs ?? aircraft.avoidHubs;
  const countries = input.countries?.length ? new Set(input.countries) : undefined;
  const usable = pool.filter(
    (airport) =>
      fitsAircraft(airport, aircraft) &&
      (input.allowClosed === true || !airport.closed) &&
      (input.allowMilitary === true || !airport.military) &&
      !(avoidHubs && isHub(airport)) &&
      (countries === undefined ||
        (airport.isoCountry !== null && countries.has(airport.isoCountry))),
  );
  const given = input.departure?.trim().toUpperCase();
  const departure =
    given === undefined || given === ''
      ? pickEnd(usable, random)
      : pool.find((airport) => airport.ident === given);
  if (departure === undefined) return undefined;

  let topology = weightedPick(SurpriseShapes, (shape) => shape.weight, random)?.topology;
  if (topology === undefined) return undefined;
  const common = {
    departure: departure.ident,
    aircraftClass: aircraft.id,
    avoidHubs,
    ...(input.allowClosed === undefined ? {} : { allowClosed: input.allowClosed }),
    ...(input.allowMilitary === undefined ? {} : { allowMilitary: input.allowMilitary }),
    ...(input.clearCustoms === true ? { clearCustoms: true } : {}),
    ...(input.preferSights === true ? { preferSights: true } : {}),
    ...(input.countries?.length ? { countries: [...input.countries] } : {}),
    ...(input.avoided?.length ? { avoided: [...input.avoided] } : {}),
    ...(input.preferred?.length ? { preferred: [...input.preferred] } : {}),
    ...(input.folderScenery === undefined ? {} : { folderScenery: input.folderScenery }),
    ...(input.candidates === undefined ? {} : { candidates: input.candidates }),
    ...(input.scoreWeights === undefined ? {} : { scoreWeights: input.scoreWeights }),
    plannedAt: input.plannedAt,
  };

  if (topology === RouteTopology.hubAndSpoke) {
    return {
      ...common,
      topology,
      stops: between(random, SurpriseLimit.spokes),
      spokeStops: between(random, SurpriseLimit.spokeStops),
      seed: Math.floor(random() * Uint32),
    };
  }
  const stops = between(random, SurpriseLimit.stops);
  let destination: GeneratorAirport | undefined;
  if (topology === RouteTopology.pointToPoint) {
    // Far enough for the stops, near enough that the legs need not all be long.
    const legs = stops + 1;
    const nearest = legs * aircraft.legNm.min;
    const farthest = legs * aircraft.legNm.max * SurpriseLimit.reachShare;
    destination = pickEnd(
      usable.filter((airport) => {
        if (airport.ident === departure.ident) return false;
        const distance = greatCircleDistanceNm(departure, airport);
        return distance >= nearest && distance <= farthest;
      }),
      random,
    );
    if (destination === undefined) topology = RouteTopology.radialLoop;
  }
  return {
    ...common,
    topology,
    stops,
    ...(destination === undefined ? {} : { destination: destination.ident }),
    seed: Math.floor(random() * Uint32),
  };
}

/** Routes of a surprise: the first draw that gives any. */
export function surpriseRoutes(
  input: SurpriseRequest,
  pool: readonly GeneratorAirport[],
  sights?: SightIndex,
): GeneratorResult {
  const random = seededRandom(input.seed);
  let last: GeneratorResult | undefined;
  for (let draw = 0; draw < SurpriseLimit.draws; draw += 1) {
    const request = surpriseDraw(input, pool, random);
    if (request === undefined) break;
    const result = generateRoutes(request, pool, sights);
    if (result.candidates.length > 0) return result;
    last = result;
    // A departure the user gave that fits nothing will not fit on the next draw either.
    if (result.problem !== GeneratorProblem.noRoute) break;
  }
  return (
    last ?? {
      request: {
        topology: RouteTopology.radialLoop,
        departure: input.departure ?? '',
        stops: 0,
        aircraftClass: input.aircraftClass,
        seed: input.seed,
        plannedAt: input.plannedAt,
      },
      candidates: [],
      problem:
        input.departure === undefined || input.departure === ''
          ? GeneratorProblem.noRoute
          : GeneratorProblem.unknownDeparture,
    }
  );
}
