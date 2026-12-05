/**
 * The application API (plan, section 15: `packages/api`; milestone M4): the
 * operations the UI server, the CLI and the MCP server share. Inputs are
 * already checked against the schemas of api-inputs.ts; every result says
 * where its data comes from.
 *
 * Saving does not take a route from the caller: it takes the request and
 * the rank, and makes the candidate again (the generator is deterministic
 * for a seed and a time). A saved route is therefore always one the engine
 * produced, never one a client edited or invented. Edits (M5) name
 * airports; every figure of the edited route is worked out here again.
 */
import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import {
  AircraftClasses,
  Application,
  BuiltInLocales,
  CoverFormat,
  GeneratorLimit,
  TourEditError,
  TourEditKind,
  alternatesNear,
  applyEdits,
  buildRoute,
  canBeAlternate,
  checkTour,
  editableIdents,
  fileSlug,
  generateRoutes,
  isLoopType,
  magneticVariation,
  rerouteTour,
  keepProgress,
  reversedLegExtras,
  reversedRoute,
  withoutTestFlight,
  TourFormat,
  routeContext,
  tourFms,
  tourFromCandidate,
  tourLnmpln,
  parseLnmpln,
  seedFromText,
  surpriseRoutes,
  type SurpriseRequest,
  planWaypoints,
  defaultRules,
  FlightRules,
  LnmplnError,
  TourSource,
  TourStatus,
  TourType,
  type LnmplnPlan,
  userChosen,
  type Alternate,
  type AirportDetail,
  type AirportSearchFilters,
  type AirportSummary,
  type CheckFinding,
  type CoverMediaType,
  type GeneratorAirport,
  type GeneratorResult,
  type Tour,
  type TourWaypoint,
  type TourPicture,
  type TourProvenance,
} from '@xtour/core';
import type { AirportSource } from './airport-source';
import {
  toGeneratorRequest,
  type CopyTourInput,
  type ReverseTourInput,
  type EditTourInput,
  type FindTourPictureInput,
  type GenerateCandidatesInput,
  type GetAirportInput,
  type GetAlternatesInput,
  type SurpriseInput,
  type ImportLnmplnInput,
  type LegInput,
  type ListToursInput,
  type SaveTourInput,
  type SearchAirportsInput,
  type TourIdInput,
  type UpdateTourInput,
} from './api-inputs';
import { ApiLimit } from './api.constants';
import { calculatedRoutes, sourcedAirports, type Provenance } from './provenance';
import { cleanText } from './tour-schema';
import type { TourLibrary, TourListing } from './tour-library';
import { coverPackageName, readPackage, writePackage } from './tour-package';
import { coverMediaType, coverVersion } from './tour-cover';
import type { PicturePlace } from './wikimedia-picture';

export const ApiErrorCode = {
  notFound: 'not-found',
  /** The airport exists but is no land airport the generator can use. */
  notUsable: 'not-usable',
  noSuchCandidate: 'no-such-candidate',
  noTourStore: 'no-tour-store',
  noSuchTour: 'no-such-tour',
  badEdit: 'bad-edit',
  /** X-Plane's folder is not known, so there is nowhere to put FMS plans. */
  noFmsFolder: 'no-fms-folder',
  /** Not a JPEG, PNG or WebP image, or too large. */
  badCover: 'bad-cover',
  noCover: 'no-cover',
  /** A file is not a Little Navmap plan from airport to airport. */
  badPlan: 'bad-plan',
  noSuchLeg: 'no-such-leg',
  /** Little Navmap's plan folder is not known here. */
  noLittleNavmap: 'no-little-navmap',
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
  /** Absent: the tour operations are not offered (for example in read-only use). */
  readonly tours?: TourLibrary;
  /** X-Plane's `Output/FMS plans` folder, when X-Plane is known. */
  readonly fmsFolder?: () => string | undefined;
  readonly now?: () => Date;
  readonly drawSeed?: () => number;
  readonly newId?: () => string;
  /** Looks for a tour picture online (Wikimedia); absent: tours get none. */
  readonly findPicture?: (
    places: readonly PicturePlace[],
    avoid: readonly string[],
  ) => Promise<TourPicture | null>;
  /** The languages the application speaks, for the check before publishing. */
  readonly languages?: () => readonly string[];
  /** Little Navmap's folder for flight plans. */
  readonly littleNavmapFolder?: () => Promise<string | undefined>;
  /** Opens a plan file in Little Navmap (the `.lnmpln` handler). */
  readonly openPlan?: (file: string) => void;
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

export interface TourResult {
  readonly tour: Tour;
}

export interface CheckTourResult {
  readonly id: string;
  /** Problems first, then notes; empty when nothing was found. */
  readonly findings: readonly CheckFinding[];
}

export interface RemoveTourResult {
  readonly id: string;
  /** Deleted tours are moved to the library's trash folder. */
  readonly movedToTrash: boolean;
}

export interface ImportPlansResult {
  readonly tour: Tour;
  readonly warnings: readonly ImportWarning[];
}

export interface ExportFmsResult {
  readonly folder: string;
  readonly files: readonly string[];
}

export const ImportWarningCode = {
  unresolvedAirport: 'unresolved-airport',
  airportMoved: 'airport-moved',
  airportRenamed: 'airport-renamed',
  distanceChanged: 'distance-changed',
  noScenery: 'no-scenery',
  skippedFile: 'skipped-file',
  /** Plans did not join up: a leg between them was added (`ident`: where it ends). */
  addedLeg: 'added-leg',
  /** Not every airport is in the database: the route keeps the package's figures. */
  notRecalculated: 'not-recalculated',
} as const;
export type ImportWarningCode = (typeof ImportWarningCode)[keyof typeof ImportWarningCode];

export interface ImportWarning {
  readonly code: ImportWarningCode;
  readonly ident?: string;
  readonly file?: string;
  /** Nautical miles: how far the airport moved, or by how much the route changed. */
  readonly nm?: number;
}

export const ImportAction = {
  created: 'created',
  /** A newer version of a tour in the library: it replaced the old, progress kept. */
  replaced: 'replaced',
  /** The library has this tour in the same or a newer version: added as a copy. */
  copied: 'copied',
} as const;
export type ImportAction = (typeof ImportAction)[keyof typeof ImportAction];

export interface ImportTourResult {
  readonly tour: Tour;
  readonly action: ImportAction;
  readonly warnings: readonly ImportWarning[];
}

/** An airport this far from where the package put it has moved. */
const MovedNm = 1;
/** A route this much longer or shorter than in the package has changed. */
const ChangedNm = 1;
const NmPerDegree = 60;
const HalfTurnDegrees = 180;
const Half = 0.5;
const DegreesPerRadian = HalfTurnDegrees / Math.PI;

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
    // As typed first: a few X-Plane idents are lowercase ("hcsh").
    const airport =
      this.options.airports.airport(input.ident) ??
      this.options.airports.airport(input.ident.toUpperCase());
    if (airport === undefined) {
      throw new ApiError(ApiErrorCode.notFound, `No airport ${input.ident} in the database.`);
    }
    return { airport, provenance: this.sourced() };
  }

  /**
   * Surprise Me: the shape, the base (when not given), the stops and the
   * destination are drawn from the seed; the result carries the complete
   * request it ran, to save a candidate or make the same routes again.
   */
  surprise(input: SurpriseInput): GenerateCandidatesResult {
    const { seed, plannedAt, ...rest } = input;
    const given = Object.fromEntries(
      Object.entries(rest).filter(([, value]) => value !== undefined),
    ) as unknown as Omit<SurpriseRequest, 'seed' | 'plannedAt'>;
    const drawn =
      seed === undefined
        ? (this.options.drawSeed ?? (() => Math.floor(Math.random() * ApiLimit.seedRange)))()
        : typeof seed === 'string'
          ? seedFromText(seed)
          : seed;
    const result = surpriseRoutes(
      { ...given, seed: drawn, plannedAt: new Date(plannedAt ?? this.now()).toISOString() },
      this.options.airports.generatorPool(),
    );
    return { ...result, provenance: this.calculated() };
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

  /** Saves a candidate as a new tour in the library. */
  async saveTour(input: SaveTourInput): Promise<TourResult> {
    const library = this.library();
    const request = toGeneratorRequest(input.request);
    const result = generateRoutes(request, this.options.airports.generatorPool());
    const candidate = result.candidates[input.rank - 1];
    if (candidate === undefined) {
      throw new ApiError(
        ApiErrorCode.noSuchCandidate,
        `The request gives ${result.candidates.length} candidates; there is no number ${input.rank}.`,
      );
    }
    const tour = tourFromCandidate(candidate, result.request, input.rank, {
      id: this.newId(),
      name: cleanText(input.name),
      now: this.now(),
      provenance: this.tourProvenance(),
      ...(input.description === undefined ? {} : { description: cleanText(input.description) }),
      ...(input.tags === undefined ? {} : { tags: input.tags.map(cleanText) }),
    });
    await library.create(tour);
    return { tour: (await library.get(tour.id)) ?? tour };
  }

  async listTours(input: ListToursInput = {}): Promise<TourListing> {
    const filter = Object.fromEntries(
      Object.entries(input).filter(([, value]) => value !== undefined),
    );
    return this.library().list(filter);
  }

  async getTour(input: TourIdInput): Promise<TourResult> {
    return { tour: await this.tour(input.id) };
  }

  async copyTour(input: CopyTourInput): Promise<TourResult> {
    const original = await this.tour(input.id);
    const at = this.now().toISOString();
    const tour: Tour = {
      ...original,
      id: this.newId(),
      name: cleanText(input.name ?? `${original.name} (2)`),
      createdAt: at,
      updatedAt: at,
      favorite: false,
      progress: {
        status: 'planned',
        completedLegs: [],
        legs: [],
        startedAt: null,
        completedAt: null,
      },
    };
    await this.library().create(tour);
    if (original.cover) {
      const bytes = await this.library().readCover(original.id, original.cover.mediaType);
      if (bytes !== undefined)
        await this.library().writeCover(tour.id, original.cover.mediaType, bytes);
    }
    return { tour };
  }

  /**
   * The tour flown the other way round, as a new tour beside the original:
   * stops in reverse order, every figure worked out again, its own
   * progress. Leg rules come along where they do not depend on the
   * direction (reversedLegExtras).
   */
  async reverseTour(input: ReverseTourInput): Promise<TourResult> {
    const original = await this.tour(input.id);
    const at = this.now().toISOString();
    const rerouted = this.reroute(withoutTestFlight(original), reversedRoute(original), {});
    const tour: Tour = {
      ...rerouted,
      id: this.newId(),
      version: TourFormat.firstVersion,
      name: cleanText(input.name ?? `${original.name} (reverse)`),
      createdAt: at,
      updatedAt: at,
      favorite: false,
      legs: reversedLegExtras(original.legs, rerouted.legs),
      progress: {
        status: 'planned',
        completedLegs: [],
        legs: [],
        startedAt: null,
        completedAt: null,
      },
    };
    await this.library().create(tour);
    if (original.cover) {
      const bytes = await this.library().readCover(original.id, original.cover.mediaType);
      if (bytes !== undefined)
        await this.library().writeCover(tour.id, original.cover.mediaType, bytes);
    }
    return { tour };
  }

  async updateTour(input: UpdateTourInput): Promise<TourResult> {
    const original = await this.tour(input.id);
    const legChanges = new Map((input.legs ?? []).map((change) => [change.index, change]));
    const missing = [...legChanges.keys()].find((index) => index >= original.legs.length);
    if (missing !== undefined) {
      throw new ApiError(ApiErrorCode.badEdit, `the tour has no leg ${missing + 1}`);
    }
    let tour: Tour = {
      ...original,
      ...(input.name === undefined ? {} : { name: cleanText(input.name) }),
      ...(input.description === undefined ? {} : { description: cleanText(input.description) }),
      ...(input.tags === undefined ? {} : { tags: input.tags.map(cleanText) }),
      ...(input.favorite === undefined ? {} : { favorite: input.favorite }),
      ...(input.authorName === undefined
        ? {}
        : {
            author: {
              ...original.author,
              name: cleanText(input.authorName ?? '').trim() || null,
            },
          }),
      ...(input.rules === undefined ? {} : { rules: input.rules }),
      ...(input.briefings === undefined ? {} : { briefings: input.briefings }),
      ...(input.coverCredit === undefined || !original.cover
        ? {}
        : { cover: { ...original.cover, credit: cleanText(input.coverCredit) } }),
      ...(legChanges.size === 0
        ? {}
        : {
            legs: original.legs.map((leg, index) => {
              const change = legChanges.get(index);
              if (change === undefined) return leg;
              return {
                ...leg,
                ...(change.rules === undefined ? {} : { rules: change.rules }),
                ...(change.waypoints === undefined
                  ? {}
                  : { waypoints: change.waypoints.map((point) => this.airportPoint(point)) }),
                ...(change.booklet === undefined ? {} : { booklet: change.booklet }),
              };
            }),
          }),
      updatedAt: this.now().toISOString(),
    };
    const plannedAt =
      input.plannedAt === undefined ? undefined : new Date(input.plannedAt).toISOString();
    if (plannedAt !== undefined && plannedAt !== original.plannedAt) {
      tour = this.reroute(
        tour,
        tour.stops.map((stop) => stop.ident),
        { plannedAt },
      );
    }
    await this.library().update(tour);
    return { tour };
  }

  /** Adds, removes, moves or replaces stops; every figure is worked out again. */
  async editTour(input: EditTourInput): Promise<TourResult> {
    const original = await this.tour(input.id);
    let route: string[];
    try {
      route = applyEdits(editableIdents(original), isLoopType(original.type), input.edits);
    } catch (error) {
      if (error instanceof TourEditError) throw new ApiError(ApiErrorCode.badEdit, error.message);
      throw error;
    }
    const added = input.edits.flatMap((edit) =>
      edit.kind === TourEditKind.add || edit.kind === TourEditKind.replace
        ? [edit.ident.toUpperCase()]
        : [],
    );
    const tour = this.reroute(original, route, { added });
    await this.library().update(tour);
    return { tour };
  }

  async removeTour(input: TourIdInput): Promise<RemoveTourResult> {
    const moved = await this.library().remove(input.id, this.now());
    if (!moved) throw this.noSuchTour(input.id);
    return { id: input.id, movedToTrash: true };
  }

  /** One FMS plan per leg into X-Plane's `Output/FMS plans` (or `folder`). */
  async exportFms(input: TourIdInput & { readonly folder?: string }): Promise<ExportFmsResult> {
    const tour = await this.tour(input.id);
    const folder = input.folder ?? this.options.fmsFolder?.();
    if (folder === undefined) {
      throw new ApiError(
        ApiErrorCode.noFmsFolder,
        'X-Plane 12 was not found, so there is no Output/FMS plans folder to write to.',
      );
    }
    await mkdir(folder, { recursive: true });
    const files: string[] = [];
    // FMS files are made from the tour each time: writing one again is safe.
    for (const plan of tourFms(tour, fileSlug(tour.name), this.now())) {
      const file = path.join(folder, plan.name);
      await writeFile(file, plan.content, 'utf8');
      files.push(file);
    }
    return { folder, files };
  }

  /**
   * One Little Navmap plan per leg, into Little Navmap's plan folder (or
   * `folder`), in a folder named after the tour.
   */
  async exportLnmpln(input: TourIdInput & { readonly folder?: string }): Promise<ExportFmsResult> {
    const tour = await this.tour(input.id);
    const folder = await this.plansFolder(tour, input.folder);
    await mkdir(folder, { recursive: true });
    const files: string[] = [];
    for (const plan of tourLnmpln(tour, fileSlug(tour.name), this.now())) {
      const file = path.join(folder, plan.name);
      await writeFile(file, plan.content, 'utf8');
      files.push(file);
    }
    return { folder, files };
  }

  /** Writes one leg's Little Navmap plan and opens it in Little Navmap. */
  async openLegInLittleNavmap(input: LegInput): Promise<{ readonly file: string }> {
    const tour = await this.tour(input.id);
    const plan = tourLnmpln(tour, fileSlug(tour.name), this.now())[input.leg];
    if (plan === undefined) {
      throw new ApiError(ApiErrorCode.noSuchLeg, `The tour has no leg ${input.leg + 1}.`);
    }
    const folder = await this.plansFolder(tour);
    await mkdir(folder, { recursive: true });
    const file = path.join(folder, plan.name);
    await writeFile(file, plan.content, 'utf8');
    this.options.openPlan?.(file);
    return { file };
  }

  /**
   * A tour from Little Navmap plans, one leg each, flown in the order given.
   * The airports must be in the database; the route is worked out again,
   * with the plans' points between the airports as the legs' waypoints.
   */
  async importLnmpln(input: ImportLnmplnInput): Promise<ImportPlansResult> {
    const plans = input.plans.map((file): LnmplnPlan => {
      try {
        return parseLnmpln(file.text);
      } catch (error) {
        if (error instanceof LnmplnError)
          throw new ApiError(ApiErrorCode.badPlan, `${file.name}: ${error.message}`);
        throw error;
      }
    });
    const ident = (point: { readonly ident: string }) => point.ident.trim().toUpperCase();
    const route: string[] = [];
    const waypoints = new Map<number, ReturnType<typeof planWaypoints>>();
    const warnings: ImportWarning[] = [];
    for (const plan of plans) {
      const departure = ident(plan.departure);
      const last = route.at(-1);
      if (last === undefined) route.push(departure);
      else if (last !== departure) {
        route.push(departure);
        warnings.push({ code: ImportWarningCode.addedLeg, ident: departure });
      }
      waypoints.set(route.length - 1, planWaypoints(plan));
      route.push(ident(plan.destination));
    }
    const aircraft = AircraftClasses[input.aircraftClass];
    const rules = plans.every((plan) => plan.flightRules === FlightRules.ifr)
      ? { ...defaultRules(false), flightRules: FlightRules.ifr }
      : plans.every((plan) => plan.flightRules === FlightRules.vfr)
        ? { ...defaultRules(true), flightRules: FlightRules.vfr }
        : defaultRules(aircraft.visualRules);
    const at = this.now().toISOString();
    const first = input.plans[0]?.name.replace(/\.lnmpln$/i, '').trim();
    const name =
      input.name ??
      (input.plans.length === 1 && first !== undefined && first !== ''
        ? first.slice(0, ApiLimit.maxTourNameLength)
        : `${route[0]} – ${route.at(-1)}`);
    const skeleton: Tour = {
      schemaVersion: TourFormat.schemaVersion,
      id: this.newId(),
      version: TourFormat.firstVersion,
      name: cleanText(name),
      description: '',
      type: TourType.free,
      tags: [],
      favorite: false,
      author: { name: null, source: TourSource.import },
      createdAt: at,
      updatedAt: at,
      aircraft: { classId: aircraft.id, profile: aircraft },
      plannedAt: input.plannedAt ?? at,
      settings: {
        avoidHubs: aircraft.avoidHubs,
        allowClosed: false,
        allowMilitary: false,
        countries: [],
        legMinNm: aircraft.legNm.min,
        legMaxNm: aircraft.legNm.max,
      },
      generation: null,
      stops: [],
      legs: [],
      rules,
      sideLoops: [],
      event: null,
      totals: { totalNm: 0, flightMinutes: 0, days: 0 },
      score: null,
      warnings: [],
      provenance: this.tourProvenance(),
      progress: {
        status: TourStatus.planned,
        completedLegs: [],
        legs: [],
        startedAt: null,
        completedAt: null,
      },
    };
    const routed = this.reroute(skeleton, route, { added: route });
    const tour: Tour = {
      ...routed,
      version: TourFormat.firstVersion,
      legs: routed.legs.map((leg, index) => ({ ...leg, waypoints: waypoints.get(index) ?? [] })),
    };
    await this.library().create(tour);
    return { tour: (await this.library().get(tour.id)) ?? tour, warnings };
  }

  /**
   * Looks for a picture of the tour once: found, it is kept with the tour;
   * none found, that is kept too (null), so it is not looked for again.
   * `again` looks once more, for a tour that has a picture or none.
   */
  async findTourPicture(input: FindTourPictureInput): Promise<TourResult> {
    const tour = await this.tour(input.id);
    const find = this.options.findPicture;
    if (find === undefined || (tour.picture !== undefined && input.again !== true)) {
      return { tour };
    }
    const places: PicturePlace[] = tour.stops.map((stop) => ({
      ident: stop.ident,
      name: stop.name,
      latitude: stop.latitude,
      longitude: stop.longitude,
      wikipediaLink: this.options.airports.airport(stop.ident)?.wikipediaLink ?? null,
    }));
    // Looking again means another photo than the one shown.
    const avoid = input.again === true && tour.picture ? [tour.picture.title] : [];
    const picture = (await find(places, avoid)) ?? tour.picture ?? null;
    const updated: Tour = { ...tour, picture };
    await this.library().update(updated);
    return { tour: updated };
  }

  /** Sets the author's cover image (JPEG, PNG or WebP, told from its bytes). */
  async setCover(input: TourIdInput & { readonly bytes: Uint8Array }): Promise<TourResult> {
    const tour = await this.tour(input.id);
    if (input.bytes.byteLength > CoverFormat.maxBytes) {
      throw new ApiError(ApiErrorCode.badCover, 'The image is larger than 5 MB.');
    }
    const mediaType = coverMediaType(input.bytes);
    if (mediaType === undefined) {
      throw new ApiError(ApiErrorCode.badCover, 'The image is not a JPEG, PNG or WebP file.');
    }
    await this.library().writeCover(tour.id, mediaType, input.bytes);
    const updated: Tour = {
      ...tour,
      cover: { mediaType, version: coverVersion(input.bytes), credit: tour.cover?.credit ?? '' },
      updatedAt: this.now().toISOString(),
    };
    await this.library().update(updated);
    return { tour: updated };
  }

  /** Removes the author's cover image; the photo is shown again. */
  async removeCover(input: TourIdInput): Promise<TourResult> {
    const tour = await this.tour(input.id);
    await this.library().removeCover(tour.id);
    const updated: Tour = { ...tour, cover: null, updatedAt: this.now().toISOString() };
    await this.library().update(updated);
    return { tour: updated };
  }

  /** The cover image's bytes and type. */
  async readCover(input: TourIdInput): Promise<{ mediaType: CoverMediaType; bytes: Uint8Array }> {
    const tour = await this.tour(input.id);
    const bytes = tour.cover
      ? await this.library().readCover(tour.id, tour.cover.mediaType)
      : undefined;
    if (!tour.cover || bytes === undefined) {
      throw new ApiError(ApiErrorCode.noCover, `The tour ${input.id} has no cover image.`);
    }
    return { mediaType: tour.cover.mediaType, bytes };
  }

  /** The tour as a `.xtour` package, and a file name for it. */
  /** What to fix or look at before the tour is shared (plan, section 13). */
  async checkTour(input: TourIdInput): Promise<CheckTourResult> {
    const tour = await this.tour(input.id);
    const known = new Set(this.options.airports.generatorPool().map((airport) => airport.ident));
    return {
      id: tour.id,
      findings: checkTour(tour, {
        now: this.now(),
        knows: (ident) => known.has(ident),
        languages: this.options.languages?.() ?? BuiltInLocales,
      }),
    };
  }

  async exportPackage(input: TourIdInput): Promise<{ name: string; bytes: Uint8Array }> {
    const tour = await this.tour(input.id);
    const now = this.now();
    return {
      name: `${fileSlug(tour.name)}.xtour`,
      bytes: writePackage(tour, {
        now,
        cycleAt: now,
        ...(tour.cover
          ? await this.library()
              .readCover(tour.id, tour.cover.mediaType)
              .then((bytes) =>
                bytes === undefined || !tour.cover
                  ? {}
                  : { cover: { mediaType: tour.cover.mediaType, bytes } },
              )
          : {}),
      }),
    };
  }

  /** Reads a `.xtour` package into the library (PackageError when it is refused). */
  async importPackage(bytes: Uint8Array): Promise<ImportTourResult> {
    const library = this.library();
    const read = readPackage(bytes);
    const warnings: ImportWarning[] = read.skipped.map((file) => ({
      code: ImportWarningCode.skippedFile,
      file,
    }));
    let tour = read.tour;
    const pool = new Map(
      this.options.airports.generatorPool().map((airport) => [airport.ident, airport]),
    );
    let resolved = true;
    for (const stop of uniqueStops(tour)) {
      const airport = pool.get(stop.ident);
      if (airport === undefined) {
        resolved = false;
        warnings.push({ code: ImportWarningCode.unresolvedAirport, ident: stop.ident });
        continue;
      }
      const moved = roughNm(stop, airport);
      if (moved > MovedNm) {
        warnings.push({ code: ImportWarningCode.airportMoved, ident: stop.ident, nm: moved });
      }
      if (airport.name !== stop.name) {
        warnings.push({ code: ImportWarningCode.airportRenamed, ident: stop.ident });
      }
      if (!airport.installedScenery && !airport.gateway3d) {
        warnings.push({ code: ImportWarningCode.noScenery, ident: stop.ident });
      }
    }
    if (resolved) {
      const recalculated = this.reroute(
        tour,
        tour.stops.map((stop) => stop.ident),
        { provenance: tour.provenance, keepVersion: true },
      );
      const change = recalculated.totals.totalNm - tour.totals.totalNm;
      if (Math.abs(change) > ChangedNm) {
        warnings.push({ code: ImportWarningCode.distanceChanged, nm: change });
      }
      tour = { ...recalculated, updatedAt: tour.updatedAt };
    } else {
      warnings.push({ code: ImportWarningCode.notRecalculated });
    }

    // The cover comes only as a checked image the manifest vouches for.
    const coverBytes = tour.cover ? read.media[coverPackageName(tour.cover.mediaType)] : undefined;
    const cover =
      tour.cover && coverBytes !== undefined && coverMediaType(coverBytes) === tour.cover.mediaType
        ? { ...tour.cover, version: coverVersion(coverBytes) }
        : null;
    tour = { ...tour, cover };
    const keepCover = async (id: string): Promise<void> => {
      if (cover === null || coverBytes === undefined) await library.removeCover(id);
      else await library.writeCover(id, cover.mediaType, coverBytes);
    };

    const existing = await library.get(tour.id);
    if (existing === undefined) {
      await library.create(tour);
      await keepCover(tour.id);
      return { tour, action: ImportAction.created, warnings };
    }
    if (compareVersions(tour.version, existing.version) > 0) {
      // The legs that did not change keep what was flown on them.
      const replacement = {
        ...tour,
        progress: keepProgress(existing.progress, tour.legs, this.now()),
        favorite: existing.favorite,
      };
      await library.update(replacement);
      await keepCover(replacement.id);
      return { tour: replacement, action: ImportAction.replaced, warnings };
    }
    const copy = { ...tour, id: this.newId() };
    await library.create(copy);
    await keepCover(copy.id);
    return { tour: copy, action: ImportAction.copied, warnings };
  }

  /**
   * A touch and go or a low pass is at an airport of the database: its
   * place, name and elevation come from there, whatever the caller sent.
   * Other points stay as given.
   */
  private airportPoint(point: TourWaypoint): TourWaypoint {
    if (point.action === undefined) {
      const { ident, name, latitude, longitude, radiusNm } = point;
      return { ident, name, latitude, longitude, radiusNm };
    }
    const ident = point.ident?.trim().toUpperCase() ?? '';
    const airport = this.options.airports.generatorPool().find((each) => each.ident === ident);
    if (airport === undefined) {
      throw this.options.airports.airport(ident) === undefined
        ? new ApiError(
            ApiErrorCode.notFound,
            `No airport ${ident || '(no ident)'} in the database.`,
          )
        : new ApiError(ApiErrorCode.notUsable, `${ident} is not a land airport.`);
    }
    return {
      ident: airport.ident,
      name: airport.name,
      latitude: airport.latitude,
      longitude: airport.longitude,
      radiusNm: null,
      action: point.action,
      ...(airport.elevationFeet === undefined ? {} : { elevationFeet: airport.elevationFeet }),
    };
  }

  /** The tour through `route`, every figure worked out again. */
  private reroute(
    tour: Tour,
    route: readonly string[],
    options: {
      readonly plannedAt?: string;
      readonly added?: readonly string[];
      readonly provenance?: TourProvenance;
      readonly keepVersion?: boolean;
    },
  ): Tour {
    const pool = this.options.airports.generatorPool();
    const byIdent = new Map(pool.map((airport) => [airport.ident, airport]));
    const airports = route.map((ident): GeneratorAirport => {
      const airport = byIdent.get(ident);
      if (airport !== undefined) return airport;
      throw this.options.airports.airport(ident) === undefined
        ? new ApiError(ApiErrorCode.notFound, `No airport ${ident} in the database.`)
        : new ApiError(ApiErrorCode.notUsable, `${ident} is not a land airport.`);
    });
    const aircraft = tour.aircraft.profile;
    const settings = tour.settings;
    const rules = {
      aircraft,
      avoidHubs: settings.avoidHubs,
      allowClosed: settings.allowClosed,
      allowMilitary: settings.allowMilitary,
      countries: settings.countries,
    };
    const plannedAt = options.plannedAt ?? tour.plannedAt;
    const context = routeContext({
      aircraft,
      plannedAt: new Date(plannedAt),
      legMin: settings.legMinNm,
      legMax: settings.legMaxNm,
      avoidHubs: settings.avoidHubs,
      chosen: userChosen(tour, options.added),
      alternatePool: pool.filter((airport) => canBeAlternate(airport, rules)),
    });
    const rerouted = rerouteTour(tour, airports, (list) => buildRoute(list, context), {
      now: this.now(),
      provenance: options.provenance ?? this.tourProvenance(),
      ...(options.plannedAt === undefined ? {} : { plannedAt: options.plannedAt }),
      ...(options.added === undefined ? {} : { added: options.added }),
    });
    return options.keepVersion === true ? { ...rerouted, version: tour.version } : rerouted;
  }

  /** Where a tour's Little Navmap plans go: a folder per tour. */
  private async plansFolder(tour: Tour, folder?: string): Promise<string> {
    const base = folder ?? (await this.options.littleNavmapFolder?.());
    if (base === undefined) {
      throw new ApiError(
        ApiErrorCode.noLittleNavmap,
        "Little Navmap's folder for flight plans is not known here.",
      );
    }
    return path.join(base, fileSlug(tour.name));
  }

  private library(): TourLibrary {
    const library = this.options.tours;
    if (library === undefined) {
      throw new ApiError(ApiErrorCode.noTourStore, 'Tours are not available here.');
    }
    return library;
  }

  private async tour(id: string): Promise<Tour> {
    const tour = await this.library().get(id);
    if (tour === undefined) throw this.noSuchTour(id);
    return tour;
  }

  private noSuchTour(id: string): ApiError {
    return new ApiError(ApiErrorCode.noSuchTour, `No tour ${id} in the library.`);
  }

  private newId(): string {
    return (this.options.newId ?? randomUUID)();
  }

  private tourProvenance(): TourProvenance {
    const provenance = this.calculated();
    return {
      application: `${Application.displayName} ${Application.version}`,
      sources: provenance.sources,
      method: provenance.method ?? null,
      at: provenance.at,
    };
  }

  private sourced(): Provenance {
    return sourcedAirports(this.options.airports.ourAirportsSnapshot(), this.now());
  }

  private calculated(): Provenance {
    return calculatedRoutes(this.options.airports.ourAirportsSnapshot(), this.now());
  }
}

function uniqueStops(tour: Tour): Tour['stops'] {
  return [...new Map(tour.stops.map((stop) => [stop.ident, stop])).values()];
}

/** Short distances in nautical miles (equirectangular; enough to see a move). */
function roughNm(
  a: { latitude: number; longitude: number },
  b: { latitude: number; longitude: number },
): number {
  const x =
    (b.longitude - a.longitude) * Math.cos(((a.latitude + b.latitude) * Half) / DegreesPerRadian);
  const y = b.latitude - a.latitude;
  return Math.hypot(x, y) * NmPerDegree;
}

/** Semantic versions: negative, zero or positive as `a` is older, the same or newer. */
export function compareVersions(a: string, b: string): number {
  const parts = (version: string) => version.split('.').map(Number);
  const [x, y] = [parts(a), parts(b)];
  for (let index = 0; index < Math.max(x.length, y.length); index += 1) {
    const difference = (x[index] ?? 0) - (y[index] ?? 0);
    if (difference !== 0) return difference;
  }
  return 0;
}
