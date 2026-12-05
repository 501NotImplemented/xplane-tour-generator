/** Numbers of Surprise Me (surprise.ts). */
import { RouteTopology } from './generator.constants';

/** The shapes a surprise is drawn from, with how often. */
export const SurpriseShapes: readonly {
  readonly topology: RouteTopology;
  readonly weight: number;
}[] = [
  { topology: RouteTopology.pointToPoint, weight: 0.4 },
  { topology: RouteTopology.radialLoop, weight: 0.4 },
  { topology: RouteTopology.hubAndSpoke, weight: 0.2 },
];

export const SurpriseLimit = {
  /** Stops of a point-to-point route or a loop. */
  stops: { min: 2, max: 5 },
  /** Spokes of a hub and spoke tour, and stops on each. */
  spokes: { min: 2, max: 4 },
  spokeStops: { min: 1, max: 2 },
  /** A destination at most this share of what the legs could cover at most. */
  reachShare: 0.7,
  /** Draws tried before giving up. */
  draws: 8,
  /** How much more often a departure or destination with scenery is drawn. */
  installedSceneryWeight: 3,
  gateway3dWeight: 2,
} as const;
