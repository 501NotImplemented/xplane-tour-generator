/**
 * X-Plane navigation data (plan, section 22, "Route and procedure
 * generation from navdata"): the files the simulator flies with, read
 * from the installation, never shipped with the application.
 *
 * `Custom Data/` holds an AIRAC update (Navigraph or another provider)
 * and wins over `Resources/default data/`, as in X-Plane itself.
 */
export const NavdataFolders = {
  custom: ['Custom Data'],
  default: ['Resources', 'default data'],
} as const;

export const NavdataFiles = {
  navaids: 'earth_nav.dat',
  fixes: 'earth_fix.dat',
  airways: 'earth_awy.dat',
  /** Every airport the FMS knows, one per line, its code first. */
  airports: 'earth_aptmeta.dat',
  /** One file per airport: `CIFP/<ICAO>.dat`. */
  procedureFolder: 'CIFP',
  procedureExtension: '.dat',
  /** "AIRAC cycle : 2612" in an update. */
  cycleInfo: 'cycle_info.txt',
} as const;

export const NavPointKind = {
  fix: 'fix',
  vor: 'vor',
  ndb: 'ndb',
} as const;
export type NavPointKind = (typeof NavPointKind)[keyof typeof NavPointKind];

/** Row codes of earth_nav.dat (1200 format) that are points to fly to. */
export const NavaidRowCode = { ndb: 2, vor: 3 } as const;

/** Point type codes of earth_awy.dat. */
export const AirwayPointCode = { fix: 11, ndb: 2, vor: 3 } as const;

/** earth_awy.dat direction: both ways, forward only, backward only. */
export const AirwayDirection = { both: 'N', forward: 'F', backward: 'B' } as const;

/** earth_fix.dat and earth_nav.dat mark enroute points with this region. */
export const EnrouteTerminal = 'ENRT';

export const ProcedureKind = {
  sid: 'sid',
  star: 'star',
  approach: 'approach',
} as const;
export type ProcedureKind = (typeof ProcedureKind)[keyof typeof ProcedureKind];

/** CIFP line prefixes. */
export const CifpRecord = {
  sid: 'SID',
  star: 'STAR',
  approach: 'APPCH',
  runway: 'RWY',
} as const;

/**
 * ARINC 424 route types of CIFP procedures: which part of a SID or STAR
 * a line belongs to. Engine-out SIDs (0) are not used.
 */
export const SidRouteTypes = {
  runway: ['1', '4', 'F', 'T'],
  common: ['2', '5', 'M'],
  enroute: ['3', '6', 'S', 'V'],
} as const;
export const StarRouteTypes = {
  enroute: ['1', '4', '7', 'F'],
  common: ['2', '5', '8', 'M'],
  runway: ['3', '6', '9', 'S'],
} as const;
/** Approach transitions; every other route type is the final approach. */
export const ApproachTransitionRouteType = 'A';

/** Section codes of a procedure fix: navaid, enroute or terminal point. */
export const FixSection = { navaid: 'D', enroute: 'E', terminal: 'P' } as const;
/** Subsection of a navaid (D) or terminal (P) point that is an NDB. */
export const NdbSubsection = 'B';
export const TerminalNdbSubsection = 'N';

/**
 * Approach types by the first letter of the CIFP procedure name, best
 * first: what an IFR leg flies when it can choose.
 */
export const ApproachTypes = [
  { code: 'I', label: 'ILS' },
  { code: 'G', label: 'IGS' },
  { code: 'L', label: 'LOC' },
  { code: 'R', label: 'RNAV' },
  { code: 'H', label: 'RNP' },
  { code: 'X', label: 'LDA' },
  { code: 'D', label: 'VOR/DME' },
  { code: 'S', label: 'VOR' },
  { code: 'V', label: 'VOR' },
  { code: 'Q', label: 'NDB/DME' },
  { code: 'N', label: 'NDB' },
  { code: 'B', label: 'LOC BC' },
  { code: 'U', label: 'SDF' },
] as const;

/** A runway transition that serves every runway. */
export const AllRunways = 'ALL';
/** "RW15B": both (or all) parallel runways 15L, 15C, 15R. */
export const BothParallels = 'B';
export const RunwayPrefix = 'RW';

/** The planner's tuning: plain numbers, not aircraft data. */
export const IfrRouting = {
  /** A direct segment costs this much more than its length (airways first). */
  directFactor: 1.4,
  /** Leaving or joining the airways without a SID or STAR. */
  maxDirectJoinNm: 60,
  /** Airway points looked at for such a join. */
  joinCandidates: 6,
  /** Added when a leg leaves without a SID (or arrives without a STAR) where one exists. */
  noProcedurePenaltyNm: 25,
  /** Changing to another airway costs this much, so routes keep to few airways. */
  airwayChangeNm: 3,
  /** A route longer than this times the direct distance is flown direct. */
  maxDetourFactor: 1.6,
  /** Search steps before giving up on airways. */
  maxExpansions: 400_000,
} as const;

/**
 * IFR cruise levels (plan, section 22, "IFR tours"): the semicircular
 * rule by magnetic track: 000–179° odd thousands (FL050, FL070…),
 * 180–359° even thousands, below each class's ceiling and low enough to
 * climb and descend on the leg.
 */
export const IfrLevel = {
  /** Above the higher of the two airports. */
  clearanceFeet: 2000,
  minimumFeet: 4000,
  /** A leg of N NM climbs to at most N times this. */
  feetPerLegNm: 150,
  /** Levels from here up are said as flight levels in the route. */
  flightLevelFromFeet: 18_000,
  feetPerFlightLevel: 100,
} as const;
