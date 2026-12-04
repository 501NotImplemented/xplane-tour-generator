/**
 * The parts of X-Plane's `apt.dat` (format 1200, X-Plane 12) that the
 * application reads. One line is one row; its first number is the row code.
 * Only airport headers, runways, start locations, metadata and frequencies
 * matter here; taxiways, signs and the rest are skipped.
 *
 * Field positions count whitespace-separated tokens from 0 (the row code).
 * Checked against the global apt.dat of X-Plane 12.4.4 (38,886 airports).
 */

export const AptDatRowCode = {
  landAirport: '1',
  seaplaneBase: '16',
  heliport: '17',
  landRunway: '100',
  waterRunway: '101',
  helipad: '102',
  startLocation: '1300',
  metadata: '1302',
  endOfFile: '99',
} as const;

/** Frequency rows of format 1200, in kHz (8.33 kHz spacing), and what they are. */
export const AptDatFrequencyRow = {
  '1050': 'recorded',
  '1051': 'unicom',
  '1052': 'delivery',
  '1053': 'ground',
  '1054': 'tower',
  '1055': 'approach',
  '1056': 'departure',
} as const;
export type FrequencyKind = (typeof AptDatFrequencyRow)[keyof typeof AptDatFrequencyRow];

export const KilohertzPerMegahertz = 1000;

/** `1054 <kHz> <name...>` */
export const FrequencyField = { kilohertz: 1, nameStart: 2 } as const;

/** A runway (land or water) is described by its two ends. */
export const EndsPerRunway = 2;

/** `1 <elevation ft> <unused> <unused> <ident> <name...>` (same for 16 and 17). */
export const AirportHeaderField = { elevationFeet: 1, ident: 4, nameStart: 5 } as const;

/**
 * `100 <width m> <surface> <shoulder> <smoothness> <centre lights> <edge
 * lights> <signs>`, then per end: `<number> <lat> <lon> <displaced m>
 * <overrun m> <markings> <approach lights> <TDZ> <REIL>`.
 */
export const LandRunwayField = {
  widthMeters: 1,
  surface: 2,
  firstEnd: 8,
  endLength: 9,
} as const;

/** Offsets inside one runway end of a land runway. */
export const LandRunwayEndField = {
  number: 0,
  latitude: 1,
  longitude: 2,
  displacedThresholdMeters: 3,
} as const;

/** `101 <width m> <buoys>`, then per end: `<number> <lat> <lon>`. */
export const WaterRunwayField = { widthMeters: 1, firstEnd: 3, endLength: 3 } as const;
export const WaterRunwayEndField = { number: 0, latitude: 1, longitude: 2 } as const;

/** `102 <designator> <lat> <lon> <heading> <length m> <width m> <surface> ...` */
export const HelipadField = {
  designator: 1,
  latitude: 2,
  longitude: 3,
  headingDegrees: 4,
  lengthMeters: 5,
  widthMeters: 6,
  surface: 7,
} as const;

/**
 * `1300 <lat> <lon> <heading> <type> <aircraft types> <name...>`: a ramp
 * start. Its name is what XPLMInitFlight's `ramp_start.ramp` takes.
 */
export const StartLocationField = {
  latitude: 1,
  longitude: 2,
  headingDegrees: 3,
  type: 4,
  aircraftTypes: 5,
  nameStart: 6,
} as const;

/** Start location types of row 1300. */
export const StartLocationType = {
  gate: 'gate',
  hangar: 'hangar',
  tieDown: 'tie_down',
  misc: 'misc',
} as const;
export type StartLocationType = (typeof StartLocationType)[keyof typeof StartLocationType];

/** `1302 <key> <value...>`: the keys the application stores. */
export const AptDatMetadataKey = {
  city: 'city',
  country: 'country',
  state: 'state',
  regionCode: 'region_code',
  icaoCode: 'icao_code',
  iataCode: 'iata_code',
  faaCode: 'faa_code',
  localCode: 'local_code',
  datumLatitude: 'datum_lat',
  datumLongitude: 'datum_lon',
  closed: 'closed',
  /** '3D' when the airport ships with 3D Gateway scenery, else '2D'. */
  guiLabel: 'gui_label',
} as const;

/** Values Gateway airports carry for "not known". */
export const AptDatUnassignedValues: ReadonlySet<string> = new Set(['(unassigned)', '']);

/** `country` is "UKR Ukraine", "UKR", or (rarely) free text. */
export const CountryWithCodePattern = /^([A-Z]{3})(?:\s+(.+))?$/;

/** Name prefixes that are flags, not part of the name: "[X] Closed field", "[H] Pad". */
export const NamePrefix = { closed: '[X]', heliport: '[H]', seaplane: '[S]' } as const;

/**
 * Surface codes (row 100 field 2, row 102 field 7) grouped into the
 * categories filters use. 20–38 are asphalt and 50–57 concrete variants
 * (X-Plane 12 colour shades).
 */
export const SurfaceCategory = {
  asphalt: 'asphalt',
  concrete: 'concrete',
  grass: 'grass',
  dirt: 'dirt',
  gravel: 'gravel',
  lakebed: 'lakebed',
  water: 'water',
  snow: 'snow',
  transparent: 'transparent',
  unknown: 'unknown',
} as const;
export type SurfaceCategory = (typeof SurfaceCategory)[keyof typeof SurfaceCategory];

const AsphaltVariantCodes = { first: 20, last: 38 } as const;
const ConcreteVariantCodes = { first: 50, last: 57 } as const;

const SurfaceByCode: Readonly<Record<number, SurfaceCategory>> = {
  1: SurfaceCategory.asphalt,
  2: SurfaceCategory.concrete,
  3: SurfaceCategory.grass,
  4: SurfaceCategory.dirt,
  5: SurfaceCategory.gravel,
  12: SurfaceCategory.lakebed,
  13: SurfaceCategory.water,
  14: SurfaceCategory.snow,
  15: SurfaceCategory.transparent,
};

export function surfaceCategory(code: number): SurfaceCategory {
  if (code >= AsphaltVariantCodes.first && code <= AsphaltVariantCodes.last) {
    return SurfaceCategory.asphalt;
  }
  if (code >= ConcreteVariantCodes.first && code <= ConcreteVariantCodes.last) {
    return SurfaceCategory.concrete;
  }
  return SurfaceByCode[code] ?? SurfaceCategory.unknown;
}
