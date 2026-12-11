/**
 * Airspaces a leg crosses, from openAIP (www.openaip.net, CC BY-NC 4.0):
 * what the source's numeric codes mean, and how far the search goes.
 */

/** What an airspace is, as the UI names it. */
export const AirspaceKind = {
  restricted: 'restricted',
  danger: 'danger',
  prohibited: 'prohibited',
  ctr: 'ctr',
  tmz: 'tmz',
  rmz: 'rmz',
  tma: 'tma',
  cta: 'cta',
  tra: 'tra',
  tsa: 'tsa',
  atz: 'atz',
  matz: 'matz',
  gliding: 'gliding',
  sporting: 'sporting',
  militaryTraining: 'military-training',
  other: 'other',
} as const;
export type AirspaceKind = (typeof AirspaceKind)[keyof typeof AirspaceKind];

/**
 * openAIP's airspace type codes (api.core.openaip.net), checked against the
 * German data on 2026-12-05. Codes not listed here are shown as "other";
 * those in `AirspaceIgnoredTypes` are not shown at all.
 */
export const AirspaceTypes: Readonly<Record<number, AirspaceKind>> = {
  1: AirspaceKind.restricted,
  2: AirspaceKind.danger,
  3: AirspaceKind.prohibited,
  4: AirspaceKind.ctr,
  5: AirspaceKind.tmz,
  6: AirspaceKind.rmz,
  7: AirspaceKind.tma,
  8: AirspaceKind.tra,
  9: AirspaceKind.tsa,
  13: AirspaceKind.atz,
  14: AirspaceKind.matz,
  21: AirspaceKind.gliding,
  25: AirspaceKind.militaryTraining,
  26: AirspaceKind.cta,
  28: AirspaceKind.sporting,
  36: AirspaceKind.ctr, // military CTR
};

/**
 * Types that cover whole countries or sit above VFR flight: FIR, UIR, ACC
 * sector, FIS sector, upper and lower traffic areas. Every leg is in them.
 */
export const AirspaceIgnoredTypes: ReadonlySet<number> = new Set([10, 11, 27, 33, 34, 35]);

/** openAIP's ICAO class codes: 0–6 are A–G; 8 is unclassified. */
export const AirspaceClassLetters: readonly string[] = ['A', 'B', 'C', 'D', 'E', 'F', 'G'];

/** Units of a vertical limit. */
export const AltitudeUnit = { feet: 'ft', meters: 'm', flightLevel: 'fl' } as const;
export type AltitudeUnit = (typeof AltitudeUnit)[keyof typeof AltitudeUnit];

/** What a vertical limit is measured from. */
export const AltitudeDatum = { ground: 'gnd', sea: 'msl', standard: 'std' } as const;
export type AltitudeDatum = (typeof AltitudeDatum)[keyof typeof AltitudeDatum];

/** openAIP's unit and datum codes. */
export const OpenAipAltitudeUnit: Readonly<Record<number, AltitudeUnit>> = {
  0: AltitudeUnit.meters,
  1: AltitudeUnit.feet,
  6: AltitudeUnit.flightLevel,
};
export const OpenAipAltitudeDatum: Readonly<Record<number, AltitudeDatum>> = {
  0: AltitudeDatum.ground,
  1: AltitudeDatum.sea,
  2: AltitudeDatum.standard,
};

export const AirspaceLimit = {
  /** Airspaces starting above this are flown over by VFR traffic (FL 195). */
  maxFloorFeet: 19_500,
  /**
   * Larger areas (a country-wide class E above 2500 ft) are the background
   * of every leg, not something on the way: degrees of latitude across.
   */
  maxSpanDegrees: 4,
  /** The course line is tested at points this far apart. */
  sampleNm: 0.5,
  /** The course line is tested this often for the countries it flies over. */
  countrySampleNm: 2,
  /** Countries flown over between the airports whose airspaces are fetched, at most. */
  maxCountriesOnTheWay: 4,
  /** Airspaces shown per leg at most, in the order they are met. */
  perLeg: 30,
  /** A country's airspaces are fetched again after this many days. */
  cacheDays: 30,
  /** Polygon corners are kept to this many decimals (about a metre). */
  coordinateDecimals: 5,
} as const;

/** Where the airspaces come from, or why there are none. */
export const AirspaceSource = {
  openAip: 'openaip',
  /** No openAIP API key in the settings. */
  noKey: 'no-key',
} as const;
export type AirspaceSource = (typeof AirspaceSource)[keyof typeof AirspaceSource];
