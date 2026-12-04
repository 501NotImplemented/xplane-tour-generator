/** How OurAirports rows are tied to apt.dat airports (see airport-matcher.ts). */
export const MatchDistanceMeters = {
  /** A shared code counts only this close: local codes repeat across countries. */
  byCode: 20_000,
  /** Without a shared code, the nearest airport of the same kind this close. */
  byPosition: 2_000,
  /** The country of an unmatched airport: from the nearest OurAirports entry this close. */
  forCountry: 30_000,
} as const;

/** Side of a cell of the position index, in degrees. */
export const GridCellDegrees = 0.5;
export const MetersPerDegreeLatitude = 111_320;
/** Longitude cells around the globe (360 / GridCellDegrees); a search looks at most half each side. */
export const MaxLongitudeCells = 720;
