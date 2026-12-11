/** The route strip under an opened leg, in the drawing's own units. */
export const StripSize = {
  width: 1000,
  height: 100,
  /** Head room over the highest of ground and planned altitude. */
  headRoom: 1.2,
  /** The scale reaches at least this, ft, so flat country stays flat. */
  minTopFeet: 2000,
  /** Ground closer than this under the planned altitude is a warning, ft. */
  clearanceFeet: 1000,
  /** A sight's tick, from the top. */
  tickHeight: 14,
} as const;
