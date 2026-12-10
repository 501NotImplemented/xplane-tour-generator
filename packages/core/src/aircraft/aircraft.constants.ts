/** Cruise speeds, knots, at and above which a profile's class is guessed. */
export const ClassGuessKts = {
  /** Below it, on piston fuel: an ultralight. */
  ultralight: 75,
  /** On jet fuel: a regional turboprop (ATR, Dash 8). */
  regionalTurboprop: 220,
  /** On jet fuel: a jet. */
  jet: 330,
} as const;
