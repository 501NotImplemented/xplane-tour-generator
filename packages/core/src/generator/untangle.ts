/**
 * Untangling a route (found while taking the help screenshots, plan,
 * section 22.1): a random walk can cross itself, which a pilot sees at
 * once on the map. 2-opt reverses a stretch of stops while that shortens
 * the route, which takes every crossing out; the ends stay, and a change
 * is made only when both new legs are still legs the aircraft may fly.
 */
import { greatCircleDistanceNm, type GeoPoint } from '../geo/great-circle';

/** Shorter by less than this, NM, is no better: rounding must not loop. */
const Gain = 0.01;
const MaxPasses = 20;
/** Two edges apart by at least one stop: i, i+1, …, j, j+1. */
const EdgeGap = 2;

export function untangle<T extends GeoPoint>(
  route: readonly T[],
  legFits: (legNm: number) => boolean,
): T[] {
  const order = [...route];
  const d = (a: number, b: number) => greatCircleDistanceNm(order[a] as T, order[b] as T);
  for (let pass = 0; pass < MaxPasses; pass += 1) {
    let improved = false;
    // Edges (i, i+1) and (j, j+1); the first and last airports stay.
    for (let i = 0; i + EdgeGap + 1 < order.length; i += 1) {
      for (let j = i + EdgeGap; j + 1 < order.length; j += 1) {
        const before = d(i, i + 1) + d(j, j + 1);
        const first = d(i, j);
        const second = d(i + 1, j + 1);
        if (first + second >= before - Gain) continue;
        if (!legFits(first) || !legFits(second)) continue;
        const middle = order.slice(i + 1, j + 1).reverse();
        order.splice(i + 1, middle.length, ...middle);
        improved = true;
      }
    }
    if (!improved) break;
  }
  return order;
}
