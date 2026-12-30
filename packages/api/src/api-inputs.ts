/**
 * Inputs of the API operations, as Zod schemas (plan, section 15: "validate
 * every API input with the same Zod schemas used by the UI, CLI, and MCP
 * server"). The HTTP server parses request bodies with them; the MCP server
 * hands them to the SDK as tool input schemas, so a model sees the same
 * rules, with the descriptions below.
 */
import { AircraftPerformanceSchema } from './aircraft-profile-library';
import { z } from 'zod';
import {
  AirlineSort,
  AircraftClassId,
  FerryDefaults,
  FerryLimit,
  MustPassLimit,
  CoverFormat,
  FolderScenery,
  GeneratorLimit,
  GrandStageBy,
  AirlineTourDefaultPartLegs,
  AirlineTourStyle,
  GrandTourLimit,
  HybridLimit,
  PlanFileMaxBytes,
  PlanFolderLimit,
  anyScorePartOn,
  RouteTopology,
  ScoreWeightLimit,
  seedFromText,
  SeriesLimit,
  StopSurface,
  TourEditKind,
  TourLimit,
  TourStatus,
  validEventDates,
  type GeneratorRequest,
} from '@xtour/core';
import { AirportKind, OurAirportType, SurfaceCategory } from '@xtour/data';
import { ApiLimit } from './api.constants';
import { BriefingsSchema, LegBriefingSchema } from './briefing-schema';
import { OriginSchema } from './origin-schema';
import { SceneryListSchema } from './scenery-schema';
import {
  Distance,
  LegRulesSchema,
  Latitude as RuleLatitude,
  Longitude as RuleLongitude,
  Text,
  TourRulesSchema,
  WaypointSchema,
} from './rule-schema';

/** ISO 3166-1 alpha-2. */
const CountryCodeLength = 2;

const enumValues = <T extends Record<string, string>>(values: T) =>
  Object.values(values) as [T[keyof T], ...T[keyof T][]];

const Ident = z
  .string()
  .trim()
  .min(1)
  .max(ApiLimit.maxIdentLength)
  .describe('Airport identifier as X-Plane uses it (ICAO such as EDFE, or a local code)');
const CountryCode = z
  .string()
  .length(CountryCodeLength)
  .toUpperCase()
  .describe('ISO 3166-1 alpha-2 country code, e.g. UA');
const AircraftClass = z
  .enum(enumValues(AircraftClassId))
  .describe(
    'Aircraft class: ultralight (microlight, trike, autogyro; 150 m strips, 15-60 NM legs), ' +
      'stol (An-2, Cub; 200 m strips), light-piston (C172), turboprop ' +
      '(Kodiak, Caravan), regional-turboprop (ATR, Dash 8), jet',
  );
const Instant = z.iso.datetime({ offset: true });

// --- search_airports, get_airport ------------------------------------------

export const SearchAirportsInput = z.object({
  query: z
    .string()
    .max(ApiLimit.maxQueryLength)
    .default('')
    .describe('Words of the ident, IATA code, name or city; Cyrillic and Latin both work'),
  kinds: z
    .array(z.enum(enumValues(AirportKind)))
    .max(ApiLimit.maxListItems)
    .optional()
    .describe('Airport kinds to keep'),
  surfaces: z
    .array(z.enum(enumValues(SurfaceCategory)))
    .max(ApiLimit.maxListItems)
    .optional()
    .describe('Runway surfaces to keep'),
  minRunwayMeters: z
    .number()
    .min(0)
    .max(ApiLimit.maxRunwayMeters)
    .optional()
    .describe('Shortest acceptable longest runway, meters'),
  countries: z.array(CountryCode).max(ApiLimit.maxListItems).optional(),
  types: z
    .array(z.enum(enumValues(OurAirportType)))
    .max(ApiLimit.maxListItems)
    .optional()
    .describe('OurAirports types'),
  openOnly: z.boolean().optional(),
  installedOnly: z.boolean().optional().describe('Only airports with custom scenery installed'),
  toInstallOnly: z
    .boolean()
    .optional()
    .describe('Only airports whose scenery waits in a scenery folder, not installed yet'),
  scheduledOnly: z.boolean().optional().describe('Only airports with airline service'),
  limit: z.number().int().min(1).max(ApiLimit.maxSearchResults).optional(),
});
export type SearchAirportsInput = z.output<typeof SearchAirportsInput>;

export const GetAirportInput = z.object({ ident: Ident });
export type GetAirportInput = z.output<typeof GetAirportInput>;

// --- generate_candidates ---------------------------------------------------

const ScoreWeightValue = z.number().min(ScoreWeightLimit.min).max(ScoreWeightLimit.max).optional();

/** The user's weights of the score's parts: 0 turns a part off, at least one stays on. */
export const ScoreWeightsSchema = z
  .object({
    legFit: ScoreWeightValue.describe('How close legs are to the leg range'),
    variety: ScoreWeightValue.describe('Mix of runway surfaces and sizes'),
    scenery: ScoreWeightValue.describe('Airports with installed or 3D Gateway scenery'),
    gaSuitability: ScoreWeightValue.describe('Small airfields rather than hubs'),
    alternates: ScoreWeightValue.describe('Legs with alternates'),
    spread: ScoreWeightValue.describe('Stops spread over the region'),
    daylight: ScoreWeightValue.describe('VFR legs in civil daylight'),
    sights: ScoreWeightValue.describe('Places worth seeing along the legs, with preferSights'),
  })
  .refine((weights) => anyScorePartOn(weights), 'At least one weight must be above 0');

const FolderSceneryChoice = z.enum(enumValues(FolderScenery));

const generatorFields = {
  topology: z
    .enum(enumValues(RouteTopology))
    .describe(
      'point-to-point (needs a destination), radial-loop (returns to the departure) or ' +
        'hub-and-spoke (separate out-and-back routes from the departure)',
    ),
  departure: Ident,
  destination: Ident.optional().describe('Point-to-point only'),
  event: z
    .object({
      name: z.string().trim().min(1).max(TourLimit.maxNameLength),
      url: z
        .url({ protocol: /^https?$/ })
        .max(ApiLimit.maxUrlLength)
        .nullable()
        .default(null)
        .describe("The event's official website"),
      startDate: z.iso.date().describe('First day of the event, YYYY-MM-DD'),
      endDate: z.iso.date().describe('Last day of the event, YYYY-MM-DD'),
      arrivalUrl: z
        .url({ protocol: /^https?$/ })
        .max(ApiLimit.maxUrlLength)
        .optional()
        .describe("The year's arrival procedure: a NOTAM or the organiser's arrival page"),
      alternates: z
        .array(Ident)
        .max(ApiLimit.maxEventAlternates)
        .optional()
        .describe(
          "Airports that take the event's overflow traffic, as the organiser or the NOTAM lists them: first among the last leg's alternates",
        ),
    })
    .refine(validEventDates, 'The event must not end before it starts.')
    .optional()
    .describe(
      'An airshow, fly-in or festival at the destination (point to point): the tour lands before its first day unless plannedAt is given',
    ),
  stops: z
    .number()
    .int()
    .min(0)
    .max(GeneratorLimit.maxStops)
    .describe(
      'Intermediate stops (point-to-point), stops before returning (loop), or the number of ' +
        'spokes (hub-and-spoke)',
    ),
  spokeStops: z
    .number()
    .int()
    .min(1)
    .max(GeneratorLimit.maxSpokeStops)
    .optional()
    .describe('Hub-and-spoke only: stops on each spoke before it returns; default 1'),
  aircraftClass: AircraftClass,
  legMinNm: z.number().positive().max(ApiLimit.maxLegNm).optional().describe('Shortest leg, NM'),
  legMaxNm: z.number().positive().max(ApiLimit.maxLegNm).optional().describe('Longest leg, NM'),
  avoidHubs: z
    .boolean()
    .optional()
    .describe('Keep away from large airports; default from the aircraft class'),
  allowClosed: z
    .boolean()
    .optional()
    .describe('Closed airfields may be stops (simulation-only regions)'),
  allowMilitary: z.boolean().optional().describe('Military airfields may be stops'),
  maxTotalNm: z
    .number()
    .positive()
    .max(ApiLimit.maxTotalNm)
    .optional()
    .describe('Longest route, NM'),
  maxRadiusNm: z
    .number()
    .positive()
    .max(ApiLimit.maxLegNm)
    .optional()
    .describe('Loop only: farthest stop from the base, NM'),
  countries: z.array(CountryCode).max(ApiLimit.maxListItems).optional(),
  excluded: z.array(Ident).max(ApiLimit.maxExcluded).optional().describe('Airports never to use'),
  avoided: z
    .array(Ident)
    .max(ApiLimit.maxAvoided)
    .optional()
    .describe(
      'Airports not to stop at (already visited); still fine as departure, destination or alternate',
    ),
  preferred: z
    .array(Ident)
    .max(ApiLimit.maxAvoided)
    .optional()
    .describe('Airports to prefer as stops'),
  within: z
    .object({ ident: Ident, radiusNm: z.number().positive().max(ApiLimit.maxLegNm) })
    .optional()
    .describe('Stops only within radiusNm of this airport'),
  stopSurface: z
    .enum(enumValues(StopSurface))
    .optional()
    .describe('Stops only with a paved or an unpaved runway'),
  sceneryOnly: z.boolean().optional().describe('Stops only at airports with installed scenery'),
  folderScenery: FolderSceneryChoice.optional().describe(
    "Airports whose scenery is in one of the pilot's scenery folders (downloaded, not " +
      'installed; list_scenery_folders): prefer (default) makes them most of the stops where ' +
      'they fit, only stops nowhere else (with sceneryOnly: or where scenery is installed), ' +
      'ignore plans as if the folders were not there',
  ),
  clearCustoms: z
    .boolean()
    .optional()
    .describe(
      'Clear customs at the border (more realistic; the app turns it on by default): a leg ' +
        'into another country, unless both are in Schengen, leaves from and lands at an ' +
        'airport of entry, put in as a stop where needed. Only countries with a list of ' +
        'airports of entry are covered; list_customs_countries names them',
    ),
  preferSights: z
    .boolean()
    .optional()
    .describe(
      'Prefer routes past well-known sights (castles, lakes, mountains… known to 10+ ' +
        'Wikipedias, a set shipped with the app): the score part "sights" counts the ' +
        'places within 5 NM of each leg, 3 or more for full marks',
    ),
  mustPass: z
    .array(
      z.object({
        ident: Ident.nullable().optional().describe('An airport given by its code'),
        name: Text(ApiLimit.maxTourNameLength).nullable().optional(),
        latitude: RuleLatitude,
        longitude: RuleLongitude,
        radiusNm: Distance.nullable().optional().describe('Pass within, NM; absent: 2'),
      }),
    )
    .max(MustPassLimit.maxPoints)
    .optional()
    .describe(
      'Places to fly over (a sight, a landmark): each becomes a mandatory waypoint of the ' +
        'leg it bends least, and that leg is as long as the way through it; routes whose ' +
        'bent legs stay within the longest leg come first. The flight check asks the track ' +
        'to pass within the radius',
    ),
  scoreWeights: ScoreWeightsSchema.optional().describe(
    'Weights 0-5 of the score parts that order the candidates; absent: balanced (all 1)',
  ),
  candidates: z.number().int().min(1).max(GeneratorLimit.maxCandidates).optional(),
};

/** A request as clients send it: seed and planned time may be left out. */
export const GenerateCandidatesInput = z.object({
  ...generatorFields,
  seed: z
    .union([z.number().int().nonnegative(), z.string().trim().min(1)])
    .optional()
    .describe('Same seed and time, same routes; a text such as "alaska" works too'),
  plannedAt: Instant.optional().describe('Departure of the first leg, ISO 8601; default now'),
});
export type GenerateCandidatesInput = z.output<typeof GenerateCandidatesInput>;

/** A complete request, as every result returns it: what `save_tour` takes back. */
export const CompleteGeneratorRequest = z.object({
  ...generatorFields,
  seed: z.number().int().nonnegative(),
  plannedAt: Instant,
});

/**
 * The generator's request. The seed is drawn when absent (or made from a
 * text); the planned time is now when absent. Both are returned with the
 * result, so any result can be made again.
 */
export function toGeneratorRequest(
  input: GenerateCandidatesInput | z.output<typeof CompleteGeneratorRequest>,
  drawSeed: () => number = () => Math.floor(Math.random() * ApiLimit.seedRange),
  now: () => Date = () => new Date(),
): GeneratorRequest {
  const { seed, plannedAt, ...rest } = input;
  // Leave absent options out rather than set to undefined (exactOptionalPropertyTypes).
  const given = Object.fromEntries(
    Object.entries(rest).filter(([, value]) => value !== undefined),
  ) as unknown as Omit<GeneratorRequest, 'seed' | 'plannedAt'>;
  return {
    ...given,
    plannedAt: new Date(plannedAt ?? now()).toISOString(),
    seed: seed === undefined ? drawSeed() : typeof seed === 'string' ? seedFromText(seed) : seed,
  };
}

// --- surprise_me -------------------------------------------------------------

export const SurpriseInput = z.object({
  aircraftClass: AircraftClass,
  departure: Ident.optional().describe('The base; absent: drawn too'),
  countries: z
    .array(CountryCode)
    .max(ApiLimit.maxListItems)
    .optional()
    .describe('Only these countries for every airport of the route'),
  avoidHubs: z.boolean().optional(),
  allowClosed: z.boolean().optional(),
  allowMilitary: z.boolean().optional(),
  clearCustoms: generatorFields.clearCustoms,
  preferSights: generatorFields.preferSights,
  folderScenery: generatorFields.folderScenery,
  avoided: generatorFields.avoided,
  preferred: generatorFields.preferred,
  candidates: generatorFields.candidates,
  scoreWeights: generatorFields.scoreWeights,
  seed: z
    .union([z.number().int().nonnegative(), z.string().trim().min(1)])
    .optional()
    .describe('Same seed, same surprise; absent: a new one'),
  plannedAt: Instant.optional().describe('Departure of the first leg, ISO 8601; default now'),
});
export type SurpriseInput = z.output<typeof SurpriseInput>;

// --- hundred_dollar_hamburger -------------------------------------------------

export const HamburgerInput = z.object({
  departure: Ident.describe('The home airport: out from here to a nearby field and back'),
  aircraftClass: AircraftClass,
  allowClosed: z.boolean().optional(),
  allowMilitary: z.boolean().optional(),
  avoided: generatorFields.avoided,
  preferred: generatorFields.preferred,
  preferSights: generatorFields.preferSights,
  folderScenery: generatorFields.folderScenery,
  candidates: generatorFields.candidates,
  seed: z
    .union([z.number().int().nonnegative(), z.string().trim().min(1)])
    .optional()
    .describe('Same seed, same fields; absent: a new one'),
  plannedAt: Instant.optional().describe('Departure of the first leg, ISO 8601; default now'),
});
export type HamburgerInput = z.output<typeof HamburgerInput>;

// --- field_food ----------------------------------------------------------------

export const FieldFoodInput = z.object({
  idents: z
    .array(Ident)
    .min(1)
    .max(ApiLimit.maxFoodFields)
    .describe('The fields to look at, such as the turn fields of hundred_dollar_hamburger'),
  language: z
    .string()
    .regex(/^[a-z]{2,3}(-[A-Za-z]+)?$/)
    .optional()
    .describe('Names in this language when OpenStreetMap has them; default English'),
});
export type FieldFoodInput = z.output<typeof FieldFoodInput>;

// --- get_alternates ----------------------------------------------------------

export const GetAlternatesInput = z.object({
  ident: Ident.describe('The airport to find alternates for (a leg destination)'),
  aircraftClass: AircraftClass,
  radiusNm: z
    .number()
    .positive()
    .max(ApiLimit.maxLegNm)
    .optional()
    .describe('Diversion radius, NM; default from the aircraft class'),
  count: z.number().int().min(1).max(ApiLimit.maxAlternates).optional(),
  avoidHubs: z.boolean().optional(),
  allowClosed: z.boolean().optional(),
  allowMilitary: z.boolean().optional(),
  countries: z.array(CountryCode).max(ApiLimit.maxListItems).optional(),
  at: Instant.optional().describe('Date for the magnetic variation; default now'),
});
export type GetAlternatesInput = z.output<typeof GetAlternatesInput>;

// --- tours (M5) -----------------------------------------------------------

const TourId = z.uuid().describe('Tour id (UUID), as list_tours returns it');
const TourName = z.string().trim().min(1).max(TourLimit.maxNameLength);
const Tags = z
  .array(z.string().trim().min(1).max(TourLimit.maxTagLength))
  .max(TourLimit.maxTags)
  .describe('Short labels to find the tour by');

export const SaveTourInput = z.object({
  name: TourName.describe('Name of the tour'),
  request: CompleteGeneratorRequest.describe(
    'The request exactly as generate_candidates returned it (with its seed and plannedAt)',
  ),
  rank: z
    .number()
    .int()
    .min(1)
    .max(GeneratorLimit.maxCandidates)
    .describe('Which candidate to save: 1 is the first one returned'),
  description: z.string().max(TourLimit.maxDescriptionLength).optional(),
  tags: Tags.optional(),
});
export type SaveTourInput = z.output<typeof SaveTourInput>;

// --- hybrid tours --------------------------------------------------------------

const AirportIndex = z.number().int().min(0).max(TourLimit.maxStops);

export const HybridSectionSchema = z
  .object({
    run: z
      .number()
      .int()
      .min(0)
      .max(HybridLimit.maxOtherRuns)
      .optional()
      .describe(
        'The run the candidate comes from: 0 or absent is `request`, 1 is the first of `otherRequests`',
      ),
    rank: z
      .number()
      .int()
      .min(1)
      .max(GeneratorLimit.maxCandidates)
      .describe('The candidate: 1 is the first one returned'),
    from: AirportIndex.describe(
      "Index of the piece's first airport in the candidate (0 is the departure)",
    ),
    to: AirportIndex.describe("Index of the piece's last airport in the candidate"),
  })
  .refine((section) => section.to > section.from, 'to must come after from');

export const ComposeHybridInput = z.object({
  request: CompleteGeneratorRequest.describe(
    'The request exactly as generate_candidates returned it (with its seed and plannedAt)',
  ),
  otherRequests: z
    .array(CompleteGeneratorRequest)
    .max(HybridLimit.maxOtherRuns)
    .optional()
    .describe(
      'Other runs to take pieces from, each request exactly as generate_candidates returned it, ' +
        'for the same aircraft class. The hybrid is scored in the context of `request`',
    ),
  sections: z
    .array(HybridSectionSchema)
    .min(1)
    .max(HybridLimit.maxSections)
    .describe('Pieces of the candidates, joined in this order'),
});
export type ComposeHybridInput = z.output<typeof ComposeHybridInput>;

export const SaveHybridTourInput = ComposeHybridInput.extend({
  name: TourName.describe('Name of the tour'),
  description: z.string().max(TourLimit.maxDescriptionLength).optional(),
  tags: Tags.optional(),
});
export type SaveHybridTourInput = z.output<typeof SaveHybridTourInput>;

export const ListToursInput = z.object({
  query: z
    .string()
    .max(ApiLimit.maxQueryLength)
    .optional()
    .describe('Words of the name, description, tags, airport idents or names'),
  tag: z.string().max(TourLimit.maxTagLength).optional(),
  favorite: z.boolean().optional(),
  status: z.enum(enumValues(TourStatus)).optional(),
});
export type ListToursInput = z.output<typeof ListToursInput>;

export const TourIdInput = z.object({ id: TourId });
export type TourIdInput = z.output<typeof TourIdInput>;

export const PlanIfrRoutesInput = z.object({
  id: TourId,
  legs: z
    .array(z.number().int().min(0).max(TourLimit.maxStops))
    .max(TourLimit.maxStops)
    .optional()
    .describe('Leg numbers, 0-based; all legs when left out'),
  byWind: z
    .boolean()
    .optional()
    .describe(
      "Pick runways by the wind of the airports' latest METARs (online): for a leg flown soon",
    ),
});
export type PlanIfrRoutesInput = z.output<typeof PlanIfrRoutesInput>;

export const FindTourPictureInput = z.object({
  id: TourId,
  again: z.boolean().optional().describe('Look for another picture than the one shown'),
});
export type FindTourPictureInput = z.output<typeof FindTourPictureInput>;

export const CopyTourInput = z.object({
  id: TourId,
  name: TourName.optional().describe('Name of the copy; default: the name with " (2)"'),
});
export type CopyTourInput = z.output<typeof CopyTourInput>;

export const ReverseTourInput = z.object({
  id: TourId,
  name: TourName.optional().describe(
    'Name of the reversed tour; default: the name with " (reverse)"',
  ),
});
export type ReverseTourInput = z.output<typeof ReverseTourInput>;

export const ImportLnmplnInput = z.object({
  plans: z
    .array(
      z.object({
        name: z.string().max(ApiLimit.maxFileNameLength).describe('File name, for messages'),
        text: z
          .string()
          .max(PlanFileMaxBytes)
          .describe('The plan file: Little Navmap .lnmpln, X-Plane .fms, GPX or MSFS .pln'),
      }),
    )
    .min(1)
    .max(TourLimit.maxStops)
    .describe('Flight plan files, one leg each, in the order they are flown'),
  aircraftClass: AircraftClass,
  name: TourName.optional().describe('Name of the tour; default: from the plans'),
  plannedAt: z.iso
    .datetime({ offset: true })
    .optional()
    .describe('ISO 8601 time of the first departure; default: now'),
  origin: OriginSchema.optional().describe(
    'Where the plans were published, by whom and under which terms; kept with the tour',
  ),
  splitAtAirports: z
    .boolean()
    .optional()
    .describe(
      'Cut a plan at the airports between its ends, one leg each (a tour in one file); ' +
        'default: false, airports between the ends are waypoints',
    ),
});
export type ImportLnmplnInput = z.output<typeof ImportLnmplnInput>;

/** Where a folder of plans comes from: a folder on disk, or its files read by the page. */
const PlanFolderSource = {
  folder: z
    .string()
    .min(1)
    .max(ApiLimit.maxPathLength)
    .optional()
    .describe('The folder of flight plans, a whole path on disk'),
  name: z
    .string()
    .max(ApiLimit.maxFileNameLength)
    .optional()
    .describe("The folder's name, when its files are given instead"),
  files: z
    .array(
      z.object({
        path: z.string().max(ApiLimit.maxPathLength),
        text: z.string().max(PlanFileMaxBytes),
        modifiedMs: z.number().nonnegative(),
      }),
    )
    .max(PlanFolderLimit.maxFiles)
    .optional()
    .describe("The folder's files, paths below it with '/'; instead of folder"),
  splitAtAirports: z
    .boolean()
    .optional()
    .describe('Cut a plan that stops at airports on its way into legs; default true'),
};

export const PreviewPlanFolderInput = z.object(PlanFolderSource);
export type PreviewPlanFolderInput = z.output<typeof PreviewPlanFolderInput>;

export const ImportPlanFolderInput = z.object({
  ...PlanFolderSource,
  tours: z
    .array(
      z.object({
        folder: z
          .string()
          .max(ApiLimit.maxPathLength)
          .describe("The tour's folder as the preview gives it; '' for the folder itself"),
        name: TourName.optional().describe("Default: the preview's suggested name"),
        description: z.string().max(TourLimit.maxDescriptionLength).optional(),
        legs: z
          .array(z.string().max(ApiLimit.maxPathLength))
          .max(TourLimit.maxStops)
          .optional()
          .describe("The legs' ids from the preview, in the order flown; default the preview's"),
        aircraftClass: AircraftClass.optional().describe("Default: the plans' aircraft type's"),
        profileId: z.uuid().optional().describe('An aircraft profile to check the runways with'),
        positioning: z
          .boolean()
          .optional()
          .describe('Mark legs added between plans that do not join as positioning; default true'),
        markFlown: z
          .boolean()
          .optional()
          .describe('Mark the legs the logbooks have flown already as flown; default true'),
        update: z
          .boolean()
          .optional()
          .describe(
            'Update the tour made of this folder before, keeping its flown legs; default true',
          ),
      }),
    )
    .max(PlanFolderLimit.maxFiles)
    .optional()
    .describe('The tours to import; default every tour of the preview as it suggests'),
});
export type ImportPlanFolderInput = z.output<typeof ImportPlanFolderInput>;

export const LegInput = z.object({
  id: TourId,
  leg: z.number().int().nonnegative().max(TourLimit.maxStops).describe('Leg number, 0-based'),
});
export type LegInput = z.output<typeof LegInput>;

export const UpdateTourInput = z.object({
  id: TourId,
  name: TourName.optional(),
  description: z.string().max(TourLimit.maxDescriptionLength).optional(),
  tags: Tags.optional(),
  favorite: z.boolean().optional(),
  authorName: z
    .string()
    .max(TourLimit.maxAuthorLength)
    .nullable()
    .optional()
    .describe('Who made the tour, as the licence credits them; empty or null: nobody named'),
  plannedAt: Instant.optional().describe('New departure of the first leg; times are recalculated'),
  coverCredit: z
    .string()
    .max(CoverFormat.maxCreditLength)
    .optional()
    .describe("Who made the tour's cover image, and its licence"),
  rules: TourRulesSchema.optional().describe(
    'The tour rules, whole: what a flight must do to count',
  ),
  reviewed: z
    .literal(true)
    .optional()
    .describe('Marks a tour made by a series as looked over by its author'),
  aircraftClass: AircraftClass.optional().describe(
    'The aircraft class the tour is flown in; times are worked out again',
  ),
  aircraftPerformance: z
    .union([z.literal('littleNavmap'), z.object({ profileId: z.uuid() })])
    .nullable()
    .optional()
    .describe(
      "'littleNavmap': take the aircraft Little Navmap has open (its .lnmperf: runway " +
        'length and type, cruise speed) and check the runways against it; ' +
        '{ profileId }: take one of the aircraft profiles (list_aircraft_profiles); ' +
        'null: stop checking',
    ),
  legs: z
    .array(
      z.object({
        index: z.number().int().min(0).max(TourLimit.maxStops).describe('Leg number, from 0'),
        rules: LegRulesSchema.nullable()
          .optional()
          .describe('The leg rules, whole; null: none of its own'),
        waypoints: z
          .array(WaypointSchema)
          .max(TourLimit.maxWaypoints)
          .optional()
          .describe(
            'Points the track must pass within their radius, and airports with an action ' +
              '(touch-and-go, low-pass) on the way, in the order flown',
          ),
        booklet: LegBriefingSchema.nullable()
          .optional()
          .describe('The leg briefing, Markdown by language code, whole'),
      }),
    )
    .max(TourLimit.maxStops)
    .optional()
    .describe('Rules, waypoints and briefing of single legs; what is left out stays'),
  briefings: BriefingsSchema.optional().describe(
    'The tour briefing by language code, whole: a title and Markdown text each',
  ),
  scenery: SceneryListSchema.optional().describe(
    'Scenery the tour recommends or requires, whole: a name, an http(s) link, the airport ' +
      'it is for (or null), payware or not, required or only recommended',
  ),
});
export type UpdateTourInput = z.output<typeof UpdateTourInput>;

const Position = z.number().int().min(0).max(TourLimit.maxStops);

export const TourEditInput = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal(TourEditKind.add),
    index: Position.describe('Insert before this position (the count of airports appends)'),
    ident: Ident,
  }),
  z.object({ kind: z.literal(TourEditKind.remove), index: Position }),
  z.object({ kind: z.literal(TourEditKind.move), from: Position, to: Position }),
  z.object({ kind: z.literal(TourEditKind.replace), index: Position, ident: Ident }),
]);

export const EditTourInput = z.object({
  id: TourId,
  edits: z
    .array(TourEditInput)
    .min(1)
    .max(ApiLimit.maxEdits)
    .describe(
      'Edits applied in order. Positions count the airports from 0: every stop of a ' +
        'point-to-point tour; for a loop every stop but the return, which follows the departure.',
    ),
});
export type EditTourInput = z.output<typeof EditTourInput>;

// --- grand tours (plan, section 3.10) ----------------------------------------

const RegionCode = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{2}-[A-Z0-9-]{1,6}$/)
  .describe('ISO 3166-2 region code as OurAirports gives it, e.g. UA-46 or US-AK');

const Longitude = z.number().min(-GrandTourLimit.maxLongitude).max(GrandTourLimit.maxLongitude);
const Latitude = z.number().min(-GrandTourLimit.maxLatitude).max(GrandTourLimit.maxLatitude);
export const GrandPolygon = z
  .array(z.tuple([Longitude, Latitude]))
  .min(GrandTourLimit.minPolygonPoints)
  .max(GrandTourLimit.maxPolygonPoints);

export const GrandTourRequestInput = z.object({
  countries: z
    .array(CountryCode)
    .max(GrandTourLimit.maxCountries)
    .default([])
    .describe(
      'The area: every matching airport of these countries; may be empty when polygon gives the area',
    ),
  polygon: GrandPolygon.optional().describe(
    'An area drawn on the map, corners as [longitude, latitude]; with countries too, an airport must be in both',
  ),
  regions: z
    .array(RegionCode)
    .max(GrandTourLimit.maxRegions)
    .default([])
    .describe(
      'Only these regions of the countries; airports without a known region are left out then',
    ),
  aircraftClass: AircraftClass,
  start: Ident.describe('The home base: the first stage starts there'),
  returnHome: z.boolean().default(false).describe('The last stage ends back at the start'),
  stageLegs: z
    .number()
    .int()
    .min(GrandTourLimit.minStageLegs)
    .max(GrandTourLimit.maxStageLegs)
    .default(GrandTourLimit.defaultStageLegs)
    .describe(
      'Legs per stage; each stage is a tour of its own. With stageBy hours or region: the most legs a stage may have',
    ),
  stageBy: z
    .enum(Object.values(GrandStageBy) as [GrandStageBy, ...GrandStageBy[]])
    .optional()
    .describe(
      'How stages are cut; default legs: every stageLegs legs, by flying hours (stageHours at cruise speed) or one stage per region (ISO 3166-2)',
    ),
  stageHours: z
    .number()
    .min(GrandTourLimit.minStageHours)
    .max(GrandTourLimit.maxStageHours)
    .optional()
    .describe(
      `With stageBy hours: the most flying hours of a stage at cruise speed; default ${GrandTourLimit.defaultStageHours}`,
    ),
  skipVisited: z
    .boolean()
    .default(true)
    .describe('Leave out airports already visited (logbook and recorded flights)'),
  onlyInstalledScenery: z
    .boolean()
    .default(false)
    .describe('Only airports with a custom scenery pack installed'),
  folderScenery: FolderSceneryChoice.optional().describe(
    "Airports whose scenery waits in a scenery folder, not installed: prefer (default) adds the area's " +
      'airports only such a folder has, only takes no others (with onlyInstalledScenery: ' +
      'either kind), ignore leaves out what X-Plane does not have',
  ),
  avoidHubs: z.boolean().optional().describe("Leave out large hubs; default: the class's own"),
  allowClosed: z.boolean().default(false),
  allowMilitary: z.boolean().default(false),
  clearCustoms: z
    .boolean()
    .optional()
    .describe(
      'Clear customs at the border: a leg into another country, unless both are in ' +
        'Schengen, leaves from and lands at an airport of entry, put in as a stop where ' +
        'a target is not one (list_customs_countries names the covered countries)',
    ),
});
export type GrandTourRequestInput = z.output<typeof GrandTourRequestInput>;

export const CreateGrandTourInput = GrandTourRequestInput.extend({
  name: z
    .string()
    .trim()
    .min(1)
    .max(GrandTourLimit.maxNameLength)
    .optional()
    .describe('Name of the grand tour; its stages are named after it'),
  plannedAt: Instant.optional().describe('Departure of the first stage, ISO 8601; default now'),
});
export type CreateGrandTourInput = z.output<typeof CreateGrandTourInput>;

export const GrandTourIdInput = z.object({ id: TourId.describe('The grand tour id') });
export type GrandTourIdInput = z.output<typeof GrandTourIdInput>;

export const ReplanGrandTourInput = GrandTourIdInput.extend({
  from: Ident.optional().describe(
    'Where the new stages start; default: where the last stage being flown ends, ' +
      'or the home base',
  ),
});
export type ReplanGrandTourInput = z.output<typeof ReplanGrandTourInput>;

// --- tour series (plan, section 13) ----------------------------------------

export const SeriesTemplateInput = z.object({
  name: z
    .string()
    .trim()
    .min(1)
    .max(SeriesLimit.maxNameLength)
    .describe('Name of the series; its tours are named after it'),
  aircraftClass: AircraftClass,
  topology: z.enum(enumValues(RouteTopology)),
  stops: z
    .number()
    .int()
    .min(0)
    .max(GeneratorLimit.maxStops)
    .describe('Stops of each tour, or spokes of a hub-and-spoke tour'),
  spokeStops: z.number().int().min(1).max(GeneratorLimit.maxSpokeStops).optional(),
  countries: z
    .array(CountryCode)
    .max(SeriesLimit.maxCountries)
    .default([])
    .describe('Every airport of the tours in these countries'),
  base: Ident.optional().describe('Centre of the area; with radiusNm'),
  radiusNm: z
    .number()
    .positive()
    .max(SeriesLimit.maxRadiusNm)
    .optional()
    .describe('Departures and stops within this distance of the base, NM'),
  departures: z
    .array(Ident)
    .max(SeriesLimit.maxDepartures)
    .default([])
    .describe('Departures taken in turn; empty: drawn from the area'),
  stopSurface: z.enum(enumValues(StopSurface)).optional(),
  sceneryOnly: z.boolean().default(false).describe('Only airports with installed scenery'),
  folderScenery: FolderSceneryChoice.optional().describe(
    'Airports whose scenery waits in a scenery folder, as folderScenery in generate_candidates',
  ),
  clearCustoms: z
    .boolean()
    .optional()
    .describe('Clear customs at the border on each tour, as clearCustoms in generate_candidates'),
  distinctStops: z
    .boolean()
    .default(true)
    .describe('No airport is a stop in two tours of the series'),
  skipVisited: z.boolean().default(false).describe('Airports already landed at are not stops'),
  avoidHubs: z.boolean().optional(),
  allowClosed: z.boolean().default(false),
  allowMilitary: z.boolean().default(false),
  legMinNm: z.number().positive().max(ApiLimit.maxLegNm).optional(),
  legMaxNm: z.number().positive().max(ApiLimit.maxLegNm).optional(),
  seed: z
    .union([z.number().int().nonnegative(), z.string().trim().min(1)])
    .optional()
    .describe('Same seed, same tours; drawn when absent'),
  plannedAt: Instant.optional().describe("Departure of each tour's first leg; default now"),
});
export type SeriesTemplateInput = z.output<typeof SeriesTemplateInput>;

const SeriesCount = z
  .number()
  .int()
  .min(SeriesLimit.minTours)
  .max(SeriesLimit.maxTours)
  .default(SeriesLimit.defaultTours)
  .describe('How many tours to make');

const SeriesIndexes = z
  .array(
    z
      .number()
      .int()
      .min(0)
      .max(SeriesLimit.maxIndex - 1),
  )
  .min(1)
  .max(SeriesLimit.maxTours)
  .describe('Which of the previewed tours to save, by index');

export const PreviewSeriesInput = SeriesTemplateInput.extend({ count: SeriesCount });
export type PreviewSeriesInput = z.output<typeof PreviewSeriesInput>;

export const CreateSeriesInput = z.object({
  template: SeriesTemplateInput.describe('The template as preview_series returned it'),
  count: SeriesCount,
  indexes: SeriesIndexes,
});
export type CreateSeriesInput = z.output<typeof CreateSeriesInput>;

export const SeriesIdInput = z.object({ id: TourId.describe('The series id') });
export type SeriesIdInput = z.output<typeof SeriesIdInput>;

export const MoreSeriesInput = SeriesIdInput.extend({ count: SeriesCount });
export type MoreSeriesInput = z.output<typeof MoreSeriesInput>;

export const ApplySeriesRulesInput = SeriesIdInput.extend({
  tourId: TourId.describe('The tour of the series whose rules every tour gets'),
  leg: z
    .number()
    .int()
    .nonnegative()
    .optional()
    .describe(
      "A leg of that tour (from 0) whose rules every leg of every tour gets, the legs' own route strings kept; absent: leg rules stay as they are",
    ),
});
export type ApplySeriesRulesInput = z.output<typeof ApplySeriesRulesInput>;

export const AddToSeriesInput = SeriesIdInput.extend({
  count: SeriesCount,
  indexes: SeriesIndexes,
});
export type AddToSeriesInput = z.output<typeof AddToSeriesInput>;

// --- events (plan, section 3.9) ----------------------------------------------

export const AddEventInput = z
  .object({
    name: z.string().trim().min(1).max(TourLimit.maxNameLength),
    ident: Ident.describe('The host airport'),
    startDate: z.iso
      .date()
      .optional()
      .describe('First day, YYYY-MM-DD; with endDate or not at all'),
    endDate: z.iso.date().optional().describe('Last day, YYYY-MM-DD'),
    url: z
      .url({ protocol: /^https?$/ })
      .max(ApiLimit.maxUrlLength)
      .nullable()
      .default(null)
      .describe("The event's official website"),
    arrivalUrl: z
      .url({ protocol: /^https?$/ })
      .max(ApiLimit.maxUrlLength)
      .optional()
      .describe("The year's arrival procedure: a NOTAM or the organiser's arrival page"),
    alternates: z
      .array(Ident)
      .max(ApiLimit.maxEventAlternates)
      .optional()
      .describe(
        "Airports that take the event's overflow traffic, as the organiser or the NOTAM lists them: first among the last leg's alternates",
      ),
    recurrence: z
      .string()
      .trim()
      .max(ApiLimit.maxRecurrenceLength)
      .default('')
      .describe('When it usually takes place'),
  })
  .refine(
    (event) =>
      event.startDate === undefined && event.endDate === undefined
        ? true
        : event.startDate !== undefined &&
          event.endDate !== undefined &&
          validEventDates({ startDate: event.startDate, endDate: event.endDate }),
    'Give both dates or none; the event must not end before it starts.',
  );
export type AddEventInput = z.output<typeof AddEventInput>;

/**
 * A fly-in group (plan, section 3.9): one tour from each base to the same
 * event, from the same request; the tours share a tag.
 */
export const PlanFlyInInput = z.object({
  bases: z
    .array(Ident)
    .min(ApiLimit.minFlyInBases)
    .max(ApiLimit.maxFlyInBases)
    .describe('The departure airport of each tour, each once'),
  request: GenerateCandidatesInput.describe(
    'The point-to-point request with the event and its airport as the destination; ' +
      'its departure is replaced by each base',
  ),
});
export type PlanFlyInInput = z.output<typeof PlanFlyInInput>;

// --- airline routes (plan, section 22.1) ---------------------------------------

export const SearchAirlinesInput = z.object({
  query: z
    .string()
    .trim()
    .max(ApiLimit.maxQueryLength)
    .default('')
    .describe('An ICAO or IATA code (LOT, LO) or part of the name'),
  // A query string brings "true"/"false"; MCP a boolean.
  historic: z
    .union([z.boolean(), z.enum(['true', 'false']).transform((value) => value === 'true')])
    .default(false)
    .describe(
      'Historic airlines (OpenFlights, routes as of June 2014, ODbL) instead of current ones',
    ),
  schedules: z
    .union([z.boolean(), z.enum(['true', 'false']).transform((value) => value === 'true')])
    .default(false)
    .describe(
      "The pilot's own airline schedules (Random Flight Database file, read with import_schedules) instead of downloaded routes",
    ),
  withRoutes: z
    .union([z.boolean(), z.enum(['true', 'false']).transform((value) => value === 'true')])
    .default(false)
    .describe(
      'Only airlines with routes in the data (most of the list has none); historic airlines and schedules only, as the current list knows routes once an airline is opened',
    ),
  country: z
    .string()
    .trim()
    .max(ApiLimit.maxQueryLength)
    .default('')
    .describe('Only airlines of this country (English name, as listed); empty: any'),
  base: z
    .string()
    .trim()
    .toUpperCase()
    .max(ApiLimit.maxQueryLength)
    .default('')
    .describe('Only airlines whose base is this airport (ICAO ident); empty: any'),
  merged: z
    .union([z.boolean(), z.enum(['true', 'false']).transform((value) => value === 'true')])
    .default(false)
    .describe(
      'One list of all sources (today, 2014, own schedules), each airline once with its code in each',
    ),
  source: z
    .enum(['', 'current', 'historic', 'schedules', 'board'])
    .default('')
    .describe('With merged: only airlines this source has; empty: any'),
  sort: z
    .enum([
      AirlineSort.none,
      AirlineSort.code,
      AirlineSort.name,
      AirlineSort.country,
      AirlineSort.base,
      AirlineSort.routes,
    ])
    .default(AirlineSort.none)
    .describe("Sort by this column; empty: the list's own order"),
  descending: z
    .union([z.boolean(), z.enum(['true', 'false']).transform((value) => value === 'true')])
    .default(false)
    .describe('With sort: from Z to A, most routes first'),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(ApiLimit.maxAirlineResultsShown)
    .default(ApiLimit.maxAirlineResults)
    .describe('How many airlines to answer with at most'),
  language: z
    .string()
    .trim()
    .max(ApiLimit.maxQueryLength)
    .default('en')
    .describe('The language whose alphabet sorts names, and that names the countries'),
});
export type SearchAirlinesInput = z.output<typeof SearchAirlinesInput>;

export const RefreshAirlinesInput = z.object({
  historic: z
    .boolean()
    .default(false)
    .describe(
      'Historic airlines (OpenFlights, routes as of June 2014, ODbL) instead of current ones',
    ),
});
export type RefreshAirlinesInput = z.output<typeof RefreshAirlinesInput>;

const AirlineCode = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9]{2,4}$/u)
  .max(ApiLimit.maxAirlineCodeLength);

export const AirlineNetworkInput = z.object({
  code: AirlineCode.describe('The airline code search_airlines gives (ICAO, else IATA)'),
  aircraftClass: AircraftClass.optional().describe(
    'Absent: each route with the aircraft the airline would fly it with, as its fleet (a jet for an airliner route, a regional turboprop for a short one)',
  ),
  hubsOnly: z
    .boolean()
    .default(true)
    .describe("Only routes through the airline's hubs (the airports with the most routes)"),
  refresh: z
    .boolean()
    .default(false)
    .describe("Download the airline's routes again even when they are kept"),
  historic: z
    .boolean()
    .default(false)
    .describe(
      'Historic airlines (OpenFlights, routes as of June 2014, ODbL) instead of current ones',
    ),
  schedules: z
    .boolean()
    .default(false)
    .describe(
      "The pilot's own airline schedules (Random Flight Database file, read with import_schedules) instead of downloaded routes",
    ),
  sources: z
    .object({
      current: AirlineCode.optional(),
      historic: AirlineCode.optional(),
      schedules: AirlineCode.optional(),
      board: AirlineCode.optional(),
    })
    .optional()
    .describe(
      "The airline's code in each source (search_airlines with merged): its routes from all of them together",
    ),
  with2014: z
    .boolean()
    .default(false)
    .describe(
      "With sources: add OpenFlights' routes of 2014 even when today's list or the schedules have the airline",
    ),
});
export type AirlineNetworkInput = z.output<typeof AirlineNetworkInput>;

export const AirlineTourInput = z.object({
  code: AirlineNetworkInput.shape.code
    .optional()
    .describe("The airline code; absent: the pilot's own list of routes"),
  historic: z
    .boolean()
    .default(false)
    .describe(
      'Historic airlines (OpenFlights, routes as of June 2014, ODbL) instead of current ones',
    ),
  schedules: z
    .boolean()
    .default(false)
    .describe(
      "The pilot's own airline schedules: the legs leave on the airline's days and at its times, from plannedAt on",
    ),
  sources: AirlineNetworkInput.shape.sources.describe(
    "The airline's code in each source (search_airlines with merged): named as today's list names it, legs the schedules have leave at their times, 2014's aircraft types pick the fleet",
  ),

  style: z
    .enum(Object.values(AirlineTourStyle) as [AirlineTourStyle, ...AirlineTourStyle[]])
    .default(AirlineTourStyle.chain)
    .describe(
      'chain: every route once, positioning legs where the chain breaks; out-and-back: from ' +
        'the hub (start, default the airport with the most routes) to each destination and ' +
        'back, routes away from the hub left out',
    ),
  aircraftClass: AircraftClass.optional().describe(
    'Absent: each route with the aircraft the airline would fly it with; the parts are split by aircraft, each part its own class',
  ),
  routes: z
    .array(z.tuple([Ident, Ident]))
    .min(1)
    .max(ApiLimit.maxAirlineTourRoutes)
    .describe('The routes to fly, each two airport idents (airline_network gives them)'),
  start: Ident.optional().describe(
    'Where the tour starts; default: an end of the network. An airport with an even number of routes cannot start an open chain, so the nearest end is taken',
  ),
  partLegs: z
    .number()
    .int()
    .min(GrandTourLimit.minStageLegs)
    .max(GrandTourLimit.maxStageLegs)
    .default(AirlineTourDefaultPartLegs)
    .describe('Legs per part; each part is a tour of its own'),
  name: z
    .string()
    .trim()
    .min(1)
    .max(GrandTourLimit.maxNameLength)
    .optional()
    .describe("Name of the tour; default: the airline's name"),
  source: z
    .string()
    .trim()
    .min(1)
    .max(GrandTourLimit.maxSourceLength)
    .optional()
    .describe(
      'Where the routes come from, kept with the tour: the timetable read from a scan or a page ("Aerosvit timetable, summer 1998")',
    ),
  plannedAt: Instant.optional().describe('Departure of the first part, ISO 8601; default now'),
  timetableId: z
    .uuid()
    .optional()
    .describe(
      'A saved timetable (list_timetables): its legs leave on the days and at the times printed, from plannedAt on',
    ),
});
export type AirlineTourInput = z.output<typeof AirlineTourInput>;

export const ImportSchedulesInput = z.object({
  file: z
    .string()
    .trim()
    .min(1)
    .max(ApiLimit.maxPathLength)
    .describe(
      "On this computer: the Random Flight Database program's archive (Random Flight Database.zip) or one of its databases (Database.db); or OpenSky Network's monthly flight lists the pilot downloaded (flightlist_….csv.gz), one file or their folder",
    ),
});
export type ImportSchedulesInput = z.output<typeof ImportSchedulesInput>;

export const EventIdInput = z.object({ id: TourId.describe("The pilot's own event") });

/** A Little Navmap performance file's text, at most this long. */
export const MaxLnmPerfLength = 200_000;
const MaxFileNameLength = 260;

export const ImportLnmPerfInput = z.object({
  fileName: z
    .string()
    .trim()
    .min(1)
    .max(MaxFileNameLength)
    .describe("The .lnmperf file's name, for the briefing"),
  text: z.string().min(1).max(MaxLnmPerfLength).describe('The whole .lnmperf file (XML)'),
});
export type ImportLnmPerfInput = z.output<typeof ImportLnmPerfInput>;

export const SaveAircraftProfileInput = z.object({
  id: TourId.optional().describe('A profile to replace; absent: a new one'),
  profile: AircraftPerformanceSchema.describe(
    'Fuel in fuelUnit (lbs or gal) and per hour; speeds are true airspeed in knots; null: not known',
  ),
});
export type SaveAircraftProfileInput = z.output<typeof SaveAircraftProfileInput>;

export const AircraftProfileIdInput = z.object({ id: TourId.describe('An aircraft profile') });
export type AircraftProfileIdInput = z.output<typeof AircraftProfileIdInput>;

export const PlanFerryInput = z.object({
  departure: Ident.describe('Where the ferry starts'),
  destination: Ident.describe('Where the aircraft is delivered'),
  profileId: TourId.describe('The aircraft profile (list_aircraft_profiles) for fuel and speed'),
  aircraftClass: AircraftClass.describe('For the runways and surfaces the aircraft can use'),
  reserveMinutes: z
    .number()
    .min(0)
    .max(FerryLimit.maxReserveMinutes)
    .optional()
    .describe(
      `Final reserve at cruise fuel flow, minutes; default ${FerryDefaults.reserveMinutes}`,
    ),
  reservePercent: z
    .number()
    .min(0)
    .max(FerryLimit.maxReservePercent)
    .optional()
    .describe(`Contingency, percent of the trip fuel; default ${FerryDefaults.reservePercent}`),
  crewDayHours: z
    .number()
    .min(FerryLimit.minCrewDayHours)
    .max(FerryLimit.maxCrewDayHours)
    .optional()
    .describe(`Flying hours a day before an overnight stop; default ${FerryDefaults.crewDayHours}`),
  at: Instant.optional().describe('When the ferry starts; default now'),
});
export type PlanFerryInput = z.output<typeof PlanFerryInput>;

export const CheckWeatherInput = z
  .object({
    tourId: TourId.optional().describe('A saved tour: its legs at their planned times'),
    legs: z
      .array(
        z.object({
          from: Ident,
          to: Ident,
          departAt: Instant.describe('Planned departure, ISO 8601 UTC'),
          arriveAt: Instant.describe('Planned arrival, ISO 8601 UTC'),
        }),
      )
      .min(1)
      .max(TourLimit.maxStops)
      .optional()
      .describe('Legs not saved as a tour, for example those of a generate_candidates candidate'),
    visualRules: z
      .boolean()
      .optional()
      .describe("Check against VFR minima (true) or IFR minima; default the tour's rules, or VFR"),
  })
  .refine((input) => (input.tourId === undefined) !== (input.legs === undefined), {
    message: 'Give either tourId or legs',
  });
export type CheckWeatherInput = z.output<typeof CheckWeatherInput>;

export const SaveFerryInput = PlanFerryInput.extend({
  name: TourName.optional().describe('Name of the tour; default the route and the aircraft'),
  description: z.string().max(TourLimit.maxDescriptionLength).optional(),
});
export type SaveFerryInput = z.output<typeof SaveFerryInput>;
export type EventIdInput = z.output<typeof EventIdInput>;

export const CyclingTourInput = z.object({
  edition: z
    .string()
    .max(ApiLimit.maxTourNameLength)
    .describe('Edition id from list_cycling_editions'),
  aircraftClass: AircraftClass,
  stages: z
    .array(z.number().int().min(0).max(TourLimit.maxStops))
    .max(TourLimit.maxStops)
    .optional()
    .describe('Stage numbers to fly; all when left out'),
  landings: z
    .boolean()
    .optional()
    .describe(
      'For a one-day race: true lands at the fields along the course, a tour of short legs; ' +
        'default one flight over all its points',
    ),
  name: TourName.optional().describe('Default: the race and year'),
  plannedAt: z.iso
    .datetime({ offset: true })
    .optional()
    .describe('ISO 8601 time of the first departure; default: now'),
});
export type CyclingTourInput = z.output<typeof CyclingTourInput>;

/** Badge levels told in one call at most. */
const MaxBadgeKeys = 500;
/** Badge levels the pilot has been told about, "grass-roots:2". */
export const MarkBadgesSeenInput = z.object({
  keys: z
    .array(z.string().regex(/^[a-z0-9-]{1,40}:\d{1,2}$/))
    .max(MaxBadgeKeys)
    .describe('Badge levels seen, "id:level"'),
});
export type MarkBadgesSeenInput = z.infer<typeof MarkBadgesSeenInput>;
