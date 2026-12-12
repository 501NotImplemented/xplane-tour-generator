/** Limits and fixed texts of the application API (M4). */

export const ApiLimit = {
  maxIdentLength: 12,
  /** A link the pilot gives, such as an event's website. */
  maxUrlLength: 2000,
  /** When an event usually takes place, in words. */
  maxRecurrenceLength: 200,
  maxEventNoteLength: 500,
  /** Overflow airports an event lists. */
  maxEventAlternates: 10,
  /** Airlines a search returns at most. */
  maxAirlineResults: 30,
  /** "Show more" grows the page up to this many airlines. */
  maxAirlineResultsShown: 600,
  maxAirlineCodeLength: 4,
  /** Routes an airline tour flies at most. */
  maxAirlineTourRoutes: 1000,
  /** Bases of one fly-in group: one tour each. */
  minFlyInBases: 2,
  maxFlyInBases: 10,
  maxQueryLength: 100,
  maxSearchResults: 50,
  defaultSearchResults: 20,
  maxListItems: 50,
  /** Fields asked about at once for places to eat (one Overpass request each). */
  maxFoodFields: 10,
  /** Longer than any runway on Earth; a guard against nonsense, not a rule. */
  maxRunwayMeters: 20_000,
  maxLegNm: 5000,
  /** A guard against nonsense: a tour round the world many times over is still a tour. */
  maxTotalNm: 1_000_000,
  maxExcluded: 200,
  /** Visited airports a request may avoid. */
  maxAvoided: 5000,
  maxAlternates: 10,
  maxTourNameLength: 100,
  maxEdits: 50,
  maxFileNameLength: 260,
  /** A folder's or file's whole path on disk. */
  maxPathLength: 1024,
  /** Seeds drawn by the server: 0 … 2³² − 1. */
  seedRange: 0x1_0000_0000,
} as const;

/** Where data comes from, as tool results cite it (plan, section 23.1). */
export const SourceName = {
  aptDat: 'X-Plane apt.dat (the scenery pack X-Plane uses for each airport)',
  ourAirports: 'OurAirports (public domain)',
  generator: 'X-Plane Tour Generator route engine',
  tourPackage: 'Imported .xtour package',
  magneticModel: 'World Magnetic Model 2025 (NOAA/BGS)',
} as const;

/** How the engine reached its figures, for the provenance of candidates. */
export const GeneratorMethod =
  'Seeded random walk over the airport pool, P0 baseline score; great-circle ' +
  'distances on a sphere; magnetic variation from WMM2025; VFR legs within civil ' +
  'twilight (sun above −6°); leg times from a typical cruise speed per aircraft class.';

/** Saves of M4, before the canonical tour; the library turns them into tours. */
export const TourDraftFormat = {
  name: 'xtour-draft',
  version: 1,
  folder: 'tours',
  extension: '.json',
} as const;

/** Where an airline comes in the browsed list: lower first. */
export const AirlineBrowseRank = {
  opened: 0,
  /** Both codes: an airline that flies. */
  flying: 1,
  /** An IATA code alone: reservation systems and the like. */
  other: 2,
} as const;
