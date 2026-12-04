/**
 * The application API (plan, section 15: `packages/api`; milestone M4): the
 * operations the UI server, the CLI and the MCP server share. Inputs are
 * already checked against the schemas of api-inputs.ts; every result says
 * where its data comes from.
 *
 * Saving does not take a route from the caller: it takes the request and
 * the rank, and makes the candidate again (the generator is deterministic
 * for a seed and a time). A saved route is therefore always one the engine
 * produced, never one a client edited or invented.
 */
import {
  AircraftClasses,
  GeneratorLimit,
  alternatesNear,
  canBeAlternate,
  generateRoutes,
  magneticVariation,
  type Alternate,
  type AirportDetail,
  type AirportSearchFilters,
  type AirportSummary,
  type GeneratorResult,
} from '@xtour/core';
import type { AirportSource } from './airport-source';
import {
  toGeneratorRequest,
  type GenerateCandidatesInput,
  type GetAirportInput,
  type GetAlternatesInput,
  type SaveTourInput,
  type SearchAirportsInput,
} from './api-inputs';
import { ApiLimit, TourDraftFormat } from './api.constants';
import { calculatedRoutes, sourcedAirports, type Provenance } from './provenance';
import { TourDraftApplication, type TourDraft, type TourStore } from './tour-store';

export const ApiErrorCode = {
  notFound: 'not-found',
  /** The airport exists but is no land airport the generator can use. */
  notUsable: 'not-usable',
  noSuchCandidate: 'no-such-candidate',
  noTourStore: 'no-tour-store',
} as const;
export type ApiErrorCode = (typeof ApiErrorCode)[keyof typeof ApiErrorCode];

export class ApiError extends Error {
  constructor(
    readonly code: ApiErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export interface TourApiOptions {
  readonly airports: AirportSource;
  /** Absent: saving is not offered (for example in read-only use). */
  readonly tours?: TourStore;
  readonly now?: () => Date;
  readonly drawSeed?: () => number;
}

export interface WithProvenance {
  readonly provenance: Provenance;
}

export interface SearchAirportsResult extends WithProvenance {
  readonly airports: readonly AirportSummary[];
}

export interface GetAirportResult extends WithProvenance {
  readonly airport: AirportDetail;
}

export type GenerateCandidatesResult = GeneratorResult & WithProvenance;

export interface GetAlternatesResult extends WithProvenance {
  readonly ident: string;
  readonly radiusNm: number;
  /** Magnetic variation at the airport, degrees east. */
  readonly variation: number;
  readonly alternates: readonly Alternate[];
}

export interface SaveTourResult {
  readonly file: string;
  readonly tour: TourDraft;
}

export class TourApi {
  private readonly now: () => Date;

  constructor(private readonly options: TourApiOptions) {
    this.now = options.now ?? (() => new Date());
  }

  searchAirports(input: SearchAirportsInput): SearchAirportsResult {
    const { query, limit, ...rest } = input;
    const filters = Object.fromEntries(
      Object.entries(rest).filter(([, value]) => value !== undefined),
    ) as AirportSearchFilters;
    return {
      airports: this.options.airports.search(
        query,
        filters,
        limit ?? ApiLimit.defaultSearchResults,
      ),
      provenance: this.sourced(),
    };
  }

  getAirport(input: GetAirportInput): GetAirportResult {
    const airport = this.options.airports.airport(input.ident.toUpperCase());
    if (airport === undefined) {
      throw new ApiError(ApiErrorCode.notFound, `No airport ${input.ident} in the database.`);
    }
    return { airport, provenance: this.sourced() };
  }

  generateCandidates(input: GenerateCandidatesInput): GenerateCandidatesResult {
    const request = toGeneratorRequest(input, this.options.drawSeed, this.now);
    return {
      ...generateRoutes(request, this.options.airports.generatorPool()),
      provenance: this.calculated(),
    };
  }

  getAlternates(input: GetAlternatesInput): GetAlternatesResult {
    const ident = input.ident.toUpperCase();
    const pool = this.options.airports.generatorPool();
    const destination = pool.find((airport) => airport.ident === ident);
    if (destination === undefined) {
      throw this.options.airports.airport(ident) === undefined
        ? new ApiError(ApiErrorCode.notFound, `No airport ${input.ident} in the database.`)
        : new ApiError(
            ApiErrorCode.notUsable,
            `${ident} is not a land airport; alternates are for land airports only.`,
          );
    }
    const aircraft = AircraftClasses[input.aircraftClass];
    const radiusNm = input.radiusNm ?? aircraft.diversionNm;
    const rules = {
      aircraft,
      avoidHubs: input.avoidHubs ?? aircraft.avoidHubs,
      ...(input.allowClosed === undefined ? {} : { allowClosed: input.allowClosed }),
      ...(input.allowMilitary === undefined ? {} : { allowMilitary: input.allowMilitary }),
      ...(input.countries === undefined ? {} : { countries: input.countries }),
    };
    const variation = magneticVariation(
      destination,
      input.at === undefined ? this.now() : new Date(input.at),
    );
    const candidates = pool.filter((airport) => canBeAlternate(airport, rules));
    return {
      ident,
      radiusNm,
      variation,
      alternates: alternatesNear(destination, candidates, aircraft, radiusNm, variation).slice(
        0,
        input.count ?? GeneratorLimit.alternatesPerLeg,
      ),
      provenance: this.calculated(),
    };
  }

  async saveTour(input: SaveTourInput): Promise<SaveTourResult> {
    const store = this.options.tours;
    if (store === undefined) {
      throw new ApiError(ApiErrorCode.noTourStore, 'Saving tours is not available here.');
    }
    const request = toGeneratorRequest(input.request);
    const result = generateRoutes(request, this.options.airports.generatorPool());
    const candidate = result.candidates[input.rank - 1];
    if (candidate === undefined) {
      throw new ApiError(
        ApiErrorCode.noSuchCandidate,
        `The request gives ${result.candidates.length} candidates; there is no number ${input.rank}.`,
      );
    }
    const tour: TourDraft = {
      format: TourDraftFormat.name,
      version: TourDraftFormat.version,
      name: input.name,
      savedAt: this.now().toISOString(),
      application: TourDraftApplication,
      request: result.request,
      rank: input.rank,
      candidate,
      provenance: this.calculated(),
    };
    return { file: await store.save(tour), tour };
  }

  private sourced(): Provenance {
    return sourcedAirports(this.options.airports.ourAirportsSnapshot(), this.now());
  }

  private calculated(): Provenance {
    return calculatedRoutes(this.options.airports.ourAirportsSnapshot(), this.now());
  }
}
