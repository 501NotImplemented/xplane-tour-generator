/**
 * Making the tours of a series (plan, section 13). Each tour gets its own
 * seed from the template's seed and its index; its departure is the next
 * of the template's list, or drawn from the area (installed scenery more
 * often); a point-to-point tour draws its destination from the area too.
 *
 * With `distinctStops`, the stops of earlier tours are avoided, so the
 * tours of a series are planned in order: tour N is always the same for
 * the same template, however many tours are made in one go.
 */
import { greatCircleDistanceNm } from '../geo/great-circle';
import { fitsAircraft, isHub } from '../generator/airport-suitability';
import {
  AircraftClasses,
  RouteTopology,
  StopSurfaces,
  type AircraftClass,
} from '../generator/generator.constants';
import {
  GeneratorProblem,
  type GeneratorAirport,
  type GeneratorRequest,
} from '../generator/generator-types';
import { generateRoutes } from '../generator/route-generator';
import { seededRandom, type Random } from '../generator/seeded-random';
import { FolderScenery } from '../airports/scenery-folder';
import { folderSceneryPool, sceneryAllows } from '../generator/folder-scenery';
import { pickEnd } from '../generator/surprise';
import { SurpriseLimit } from '../generator/surprise.constants';
import { SeriesLimit } from './series.constants';
import type { LegRules, Tour } from '../tour/tour-types';
import type { SeriesEntry, SeriesTemplate } from './series-types';

export const SeriesErrorCode = {
  /** Neither countries, a base nor departures: the whole world. */
  noArea: 'no-area',
  unknownAirport: 'unknown-airport',
} as const;
export type SeriesErrorCode = (typeof SeriesErrorCode)[keyof typeof SeriesErrorCode];

export class SeriesError extends Error {
  constructor(
    readonly code: SeriesErrorCode,
    message: string,
    readonly ident?: string,
  ) {
    super(message);
    this.name = 'SeriesError';
  }
}

const Uint32 = 0x1_0000_0000;
/** Golden-ratio step: neighbouring indexes get unrelated seeds. */
const IndexStep = 0x9e37_79b9;

/** The seed of one tour of a series. */
export function seriesTourSeed(seed: number, index: number): number {
  return (seed + Math.imul(index + 1, IndexStep)) >>> 0;
}

/**
 * A series kept from before scenery folders knows nothing of them, so the
 * tours it already has are planned the same when more are added.
 */
const folderChoice = (template: SeriesTemplate): FolderScenery =>
  template.folderScenery ?? FolderScenery.ignore;

interface Area {
  readonly aircraft: AircraftClass;
  readonly avoidHubs: boolean;
  /** Airports a drawn departure or destination may be. */
  readonly ends: readonly GeneratorAirport[];
  readonly departures: readonly GeneratorAirport[];
  /** The pool the generator gets: the area with room for alternates. */
  readonly pool: readonly GeneratorAirport[];
}

function seriesArea(template: SeriesTemplate, allAirports: readonly GeneratorAirport[]): Area {
  const pool = folderSceneryPool(allAirports, folderChoice(template));
  const aircraft = AircraftClasses[template.aircraftClass];
  const avoidHubs = template.avoidHubs ?? aircraft.avoidHubs;
  const byIdent = new Map(pool.map((airport) => [airport.ident, airport]));
  const known = (ident: string): GeneratorAirport => {
    const airport = byIdent.get(ident.toUpperCase());
    if (airport === undefined) {
      throw new SeriesError(SeriesErrorCode.unknownAirport, `No airport ${ident}.`, ident);
    }
    return airport;
  };
  const base = template.base === undefined ? undefined : known(template.base);
  const departures = template.departures.map(known);
  if (template.countries.length === 0 && base === undefined && departures.length === 0) {
    throw new SeriesError(
      SeriesErrorCode.noArea,
      'A series needs countries, a base with a radius, or departures.',
    );
  }
  const countries = template.countries.length > 0 ? new Set(template.countries) : undefined;
  const inCountries = (airport: GeneratorAirport): boolean =>
    countries === undefined || (airport.isoCountry !== null && countries.has(airport.isoCountry));
  const radius = base === undefined ? undefined : template.radiusNm;
  const within = (airport: GeneratorAirport, margin: number): boolean =>
    base === undefined ||
    radius === undefined ||
    greatCircleDistanceNm(base, airport) <= radius + margin;
  const surfaces =
    template.stopSurface === undefined ? undefined : StopSurfaces[template.stopSurface];

  const ends = pool.filter(
    (airport) =>
      fitsAircraft(airport, aircraft) &&
      (template.allowClosed || !airport.closed) &&
      (template.allowMilitary || !airport.military) &&
      !(avoidHubs && isHub(airport)) &&
      inCountries(airport) &&
      within(airport, 0) &&
      (surfaces === undefined ||
        airport.runways.some((runway) => surfaces.includes(runway.surface))) &&
      sceneryAllows(airport, template.sceneryOnly, folderChoice(template)),
  );
  // Alternates may lie a diversion beyond the area; the generator filters the rest.
  const margin = aircraft.diversionNm + (template.legMaxNm ?? aircraft.legNm.max);
  const kept = new Set<GeneratorAirport>(departures);
  if (base !== undefined) kept.add(base);
  const generatorPool =
    countries === undefined && radius === undefined
      ? pool
      : pool.filter(
          (airport) => kept.has(airport) || (inCountries(airport) && within(airport, margin)),
        );
  return { aircraft, avoidHubs, ends, departures, pool: generatorPool };
}

function seriesRequest(
  template: SeriesTemplate,
  area: Area,
  index: number,
  random: Random,
  used: ReadonlySet<string>,
  avoided: readonly string[],
): GeneratorRequest | undefined {
  const fresh = area.ends.filter((airport) => !used.has(airport.ident));
  const departure =
    area.departures.length > 0
      ? area.departures[index % area.departures.length]
      : pickEnd(fresh.length > 0 ? fresh : area.ends, random);
  if (departure === undefined) return undefined;

  let destination: GeneratorAirport | undefined;
  if (template.topology === RouteTopology.pointToPoint) {
    // As Surprise Me: far enough for the stops, not so far that every leg is long.
    const legs = template.stops + 1;
    const nearest = legs * (template.legMinNm ?? area.aircraft.legNm.min);
    const farthest =
      legs * (template.legMaxNm ?? area.aircraft.legNm.max) * SurpriseLimit.reachShare;
    destination = pickEnd(
      (fresh.length > 0 ? fresh : area.ends).filter((airport) => {
        if (airport.ident === departure.ident) return false;
        const distance = greatCircleDistanceNm(departure, airport);
        return distance >= nearest && distance <= farthest;
      }),
      random,
    );
    if (destination === undefined) return undefined;
  }

  return {
    topology: template.topology,
    departure: departure.ident,
    ...(destination === undefined ? {} : { destination: destination.ident }),
    stops: template.stops,
    ...(template.topology === RouteTopology.hubAndSpoke && template.spokeStops !== undefined
      ? { spokeStops: template.spokeStops }
      : {}),
    aircraftClass: template.aircraftClass,
    ...(template.legMinNm === undefined ? {} : { legMinNm: template.legMinNm }),
    ...(template.legMaxNm === undefined ? {} : { legMaxNm: template.legMaxNm }),
    avoidHubs: area.avoidHubs,
    allowClosed: template.allowClosed,
    allowMilitary: template.allowMilitary,
    ...(template.countries.length > 0 ? { countries: [...template.countries] } : {}),
    ...(avoided.length > 0 ? { avoided: [...avoided] } : {}),
    ...(template.base !== undefined && template.radiusNm !== undefined
      ? { within: { ident: template.base.toUpperCase(), radiusNm: template.radiusNm } }
      : {}),
    ...(template.stopSurface === undefined ? {} : { stopSurface: template.stopSurface }),
    ...(template.sceneryOnly ? { sceneryOnly: true } : {}),
    folderScenery: folderChoice(template),
    ...(template.clearCustoms === true ? { clearCustoms: true } : {}),
    candidates: SeriesLimit.candidatesPerTour,
    seed: Math.floor(random() * Uint32),
    plannedAt: template.plannedAt,
  };
}

/**
 * The tours of a series with indexes `from` to `to - 1`. Earlier indexes
 * are planned too (not returned), because their stops are avoided.
 */
export function planSeries(
  template: SeriesTemplate,
  pool: readonly GeneratorAirport[],
  visited: readonly string[],
  to: number,
  from = 0,
): SeriesEntry[] {
  const area = seriesArea(template, pool);
  const skipped = template.skipVisited ? visited.map((ident) => ident.toUpperCase()) : [];
  const used = new Set<string>();
  const entries: SeriesEntry[] = [];
  for (let index = 0; index < to; index += 1) {
    const random = seededRandom(seriesTourSeed(template.seed, index));
    const avoided = template.distinctStops ? [...new Set([...skipped, ...used])] : skipped;
    let entry: SeriesEntry = { index, request: null, candidate: null, problem: null };
    for (let draw = 0; draw < SeriesLimit.drawsPerTour; draw += 1) {
      const request = seriesRequest(template, area, index, random, used, avoided);
      if (request === undefined) {
        entry = { ...entry, problem: GeneratorProblem.noRoute };
        break;
      }
      const result = generateRoutes(request, area.pool);
      const candidate = result.candidates[0];
      if (candidate !== undefined) {
        entry = { index, request: result.request, candidate, problem: null };
        break;
      }
      entry = { index, request: result.request, candidate: null, problem: result.problem ?? null };
      // A fixed departure that fits nothing will not fit on the next draw either.
      if (result.problem !== GeneratorProblem.noRoute) break;
    }
    // Its stops are not stops again, and a drawn departure is not drawn again while others are left.
    for (const airport of entry.candidate?.airports ?? []) used.add(airport.ident);
    if (index >= from) entries.push(entry);
  }
  return entries;
}

/** A departure window by date belongs to one leg; one by time of day may be shared. */
const DateTimeMark = 'T';

/**
 * A leg's rules as every leg of a series gets them (plan, section 13):
 * its route string and a departure window by date stay with that leg.
 * Null when nothing is left to share.
 */
export function sharedLegRules(rules: LegRules | null): LegRules | null {
  if (rules === null) return null;
  const shared: { -readonly [Key in keyof LegRules]: LegRules[Key] } = { ...rules };
  delete shared.routeString;
  const window = shared.departureWindow;
  if (
    window !== undefined &&
    (window.from.includes(DateTimeMark) || window.to.includes(DateTimeMark))
  ) {
    delete shared.departureWindow;
  }
  return Object.keys(shared).length === 0 ? null : shared;
}

/**
 * Every leg of the tour with the shared rules; a leg keeps its own route
 * string. Null shared rules clear what a leg shared, the route string kept.
 */
export function withSharedLegRules(tour: Tour, shared: LegRules | null): Tour {
  return {
    ...tour,
    legs: tour.legs.map((leg) => {
      const own = leg.rules?.routeString;
      const rules: LegRules | null =
        shared === null
          ? own === undefined
            ? null
            : { routeString: own }
          : own === undefined
            ? shared
            : { ...shared, routeString: own };
      return { ...leg, rules };
    }),
  };
}
