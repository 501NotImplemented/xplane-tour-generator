/** The drawn award badge's geometry, in its own 96-unit box. */
export const Badge = {
  size: 96,
  centre: 48,
  outerRadius: 40,
  innerRadius: 33,
  /** The first and last airport, above and below the middle. */
  firstLineY: 44,
  secondLineY: 60,
  starSpacing: 12,
  starY: 78,
  starRadius: 4.5,
  starPoints: 5,
  /** The inner corners' share of the star's radius. */
  starInner: 0.45,
  /** Twice the points: a star's outline has an inner corner between two points. */
  starCorners: 10,
  cornersPerPoint: 2,
  half: 0.5,
  fullTurn: Math.PI * 2,
  quarterTurn: Math.PI / 2,
  coordinateDecimals: 2,
} as const;
