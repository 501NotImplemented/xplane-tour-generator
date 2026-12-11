/** The replay's altitude profile, in the chart's own units. */
export const ProfileSize = {
  width: 1000,
  height: 100,
  /** Points drawn at most: a long flight is thinned to this. */
  maxPoints: 600,
  /** Fewer points are not a profile. */
  minPoints: 2,
  /** A level flight still fills some height: the span is at least this, ft. */
  minSpanFeet: 500,
  /** Coordinates to a tenth. */
  precision: 10,
} as const;
