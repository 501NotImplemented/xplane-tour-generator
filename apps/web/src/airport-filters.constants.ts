import { LengthUnit } from '@xtour/core';

/**
 * Runway lengths the filter offers, in each unit; 0 means any length.
 *
 * The short end matters: Ukraine has hundreds of former agricultural-aviation
 * strips built for the An-2 (STOL), most 300–500 m long (in the reference
 * database 142 Ukrainian airfields at 300–399 m and 136 at 400–499 m). 300 m
 * (1000 ft) keeps them; 200 m (600 ft) is the STOL class's minimum (plan,
 * section 8).
 */
export const RunwayChoices: Readonly<Record<LengthUnit, readonly number[]>> = {
  [LengthUnit.feet]: [0, 600, 1000, 1500, 2500, 3000, 5000, 8000, 10000],
  [LengthUnit.meters]: [0, 200, 300, 500, 800, 1000, 1500, 2500, 3000],
};

/** ISO 3166-1 alpha-2 */
export const CountryCodeLength = 2;
