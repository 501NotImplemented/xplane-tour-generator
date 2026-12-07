/**
 * The Airlines section (plan, section 22.1): an airline's routes as the
 * card lists them and the map draws them, apart from the component so
 * they can be tested without a page.
 */
import { CommonKey, RouteGap, type AirlineRoute } from '@xtour/core';
import type { AirlineNetwork } from './api-client';
import type { DrawnRoute } from './map/route-layers';

/** A route's key: its two airports. */
export const routeKey = (route: Pick<AirlineRoute, 'from' | 'to'>): string =>
  `${route.from}-${route.to}`;

export const GapKeys: Readonly<Record<RouteGap, CommonKey>> = {
  [RouteGap.unknownAirport]: CommonKey.airlinesGapUnknown,
  [RouteGap.closed]: CommonKey.airlinesGapClosed,
  [RouteGap.unsuitable]: CommonKey.airlinesGapUnsuitable,
  [RouteGap.tooLong]: CommonKey.airlinesGapTooLong,
};

/** The routes the class can fly, and those it cannot, each list as the API ordered it. */
export function splitRoutes(routes: readonly AirlineRoute[]): {
  readonly flyable: AirlineRoute[];
  readonly gaps: AirlineRoute[];
} {
  return {
    flyable: routes.filter((route) => route.gap === null),
    gaps: routes.filter((route) => route.gap !== null),
  };
}

/** The ticked flyable routes on the map, each its own line; undefined when none. */
export function drawnNetwork(
  network: AirlineNetwork,
  unticked: ReadonlySet<string>,
): DrawnRoute | undefined {
  const ticked = splitRoutes(network.routes).flyable.filter(
    (route) => !unticked.has(routeKey(route)),
  );
  if (ticked.length === 0) return undefined;
  const used = new Set(ticked.flatMap((route) => [route.from, route.to]));
  return {
    airports: network.airports.filter((airport) => used.has(airport.ident)),
    legs: [],
    segments: ticked.map((route) => [route.from, route.to] as const),
    key: `airline-${network.airline.code}`,
  };
}
