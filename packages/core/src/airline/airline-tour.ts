/**
 * The airline network tour (plan, section 22.1, slice 2): the ticked
 * routes chained so each leg leaves where the last one landed, every
 * route once, in either direction.
 *
 * Each connected part of the network is an Euler path once its odd
 * airports are paired: the closest pairs first, by a positioning leg
 * between them, the last two left as the path's ends. The parts are then
 * joined nearest end first, again by positioning legs. A positioning leg
 * longer than the aircraft flies gets connecting stops. The plan is
 * deterministic: the same routes give the same chain.
 */
import { greatCircleDistanceNm, initialCourseTrue } from '../geo/great-circle';
import { fitsAircraft } from '../generator/airport-suitability';
import type { AircraftClass } from '../generator/generator.constants';
import type { GeneratorAirport } from '../generator/generator-types';
import { connectingStops } from '../grand-tour/grand-tour';
import type { GrandRouteStop, GrandStagePlan } from '../grand-tour/grand-tour-types';

/** One stop of the chain. */
export interface AirlineChainStop {
  readonly ident: string;
  /** The leg that lands here is a positioning leg, not one of the airline's routes. */
  readonly positioning: boolean;
}

export interface AirlineChain {
  /** The stops in flown order; the first is where the tour starts. */
  readonly stops: readonly AirlineChainStop[];
  /** Airline routes in the chain. */
  readonly routes: number;
  /** Positioning legs, connecting stops included. */
  readonly positioning: number;
  /** Routes left out: an airport not in the database. */
  readonly unknown: readonly (readonly [string, string])[];
  /** Positioning legs no connecting stops could bridge: the chain jumps there. */
  readonly jumps: number;
  /** Out-and-backs: routes left out because they do not touch the hub. */
  readonly skipped: readonly (readonly [string, string])[];
}

/** How the routes are flown (plan, section 22.1). */
export const AirlineTourStyle = {
  /** One chain, every route once, positioning legs where it breaks. */
  chain: 'chain',
  /** From the hub to each destination and back, as the airline flies them. */
  outAndBack: 'out-and-back',
} as const;
export type AirlineTourStyle = (typeof AirlineTourStyle)[keyof typeof AirlineTourStyle];

interface Edge {
  readonly a: string;
  readonly b: string;
  readonly positioning: boolean;
}

/** An open path has two ends; an airport with an odd number of legs is one. */
const PathEnds = 2;

/** Sorted pair, so A–B and B–A are one route. */
const pairKey = (a: string, b: string): string => (a < b ? `${a}-${b}` : `${b}-${a}`);

/** Connected parts of the graph, each its airports in alphabetical order. */
function components(airports: readonly string[], edges: readonly Edge[]): string[][] {
  const neighbours = new Map<string, string[]>(airports.map((ident) => [ident, []]));
  for (const edge of edges) {
    neighbours.get(edge.a)?.push(edge.b);
    neighbours.get(edge.b)?.push(edge.a);
  }
  const seen = new Set<string>();
  const parts: string[][] = [];
  for (const start of [...airports].sort()) {
    if (seen.has(start)) continue;
    const part: string[] = [];
    const queue = [start];
    seen.add(start);
    while (queue.length > 0) {
      const at = queue.pop() ?? '';
      part.push(at);
      for (const next of neighbours.get(at) ?? []) {
        if (!seen.has(next)) {
          seen.add(next);
          queue.push(next);
        }
      }
    }
    parts.push(part.sort());
  }
  return parts;
}

/**
 * Pairs the odd airports closest first; returns the pairs and the two left
 * over (none when there were none).
 */
function pairOdd(
  allOdd: readonly string[],
  distance: (a: string, b: string) => number,
  fixedEnd: string | undefined,
): { pairs: [string, string][]; ends: string[] } {
  // The start, when odd, is one end; the rest pair up but for one.
  const fixed = fixedEnd !== undefined && allOdd.includes(fixedEnd) ? fixedEnd : undefined;
  const odd = allOdd.filter((ident) => ident !== fixed);
  const candidates: [string, string, number][] = [];
  for (let i = 0; i < odd.length; i += 1) {
    for (let j = i + 1; j < odd.length; j += 1) {
      const a = odd[i] ?? '';
      const b = odd[j] ?? '';
      candidates.push([a, b, distance(a, b)]);
    }
  }
  candidates.sort((x, y) => x[2] - y[2] || x[0].localeCompare(y[0]) || x[1].localeCompare(y[1]));
  const left = new Set(odd);
  const pairs: [string, string][] = [];
  // Two odd airports stay unpaired: the ends of the open path.
  const keep = allOdd.length === 0 ? 0 : fixed === undefined ? PathEnds : 1;
  for (const [a, b] of candidates) {
    if (left.size <= keep) break;
    if (!left.has(a) || !left.has(b)) continue;
    pairs.push([a, b]);
    left.delete(a);
    left.delete(b);
  }
  return { pairs, ends: [...(fixed === undefined ? [] : [fixed]), ...[...left].sort()] };
}

/** Hierholzer: an Euler path from `start` over every edge once. */
function eulerPath(start: string, edges: readonly Edge[]): AirlineChainStop[] {
  const incident = new Map<string, number[]>();
  for (const [index, edge] of edges.entries()) {
    incident.set(edge.a, [...(incident.get(edge.a) ?? []), index]);
    incident.set(edge.b, [...(incident.get(edge.b) ?? []), index]);
  }
  // Each list is used from its end; reversed, the earliest edge goes first.
  for (const list of incident.values()) list.reverse();
  const used = new Set<number>();
  const stack: { ident: string; positioning: boolean }[] = [{ ident: start, positioning: false }];
  const path: AirlineChainStop[] = [];
  while (stack.length > 0) {
    const top = stack.at(-1);
    if (top === undefined) break;
    const list = incident.get(top.ident) ?? [];
    while (list.length > 0 && used.has(list.at(-1) ?? -1)) list.pop();
    const next = list.pop();
    if (next === undefined) {
      path.push(top);
      stack.pop();
      continue;
    }
    used.add(next);
    const edge = edges[next];
    if (edge === undefined) continue;
    stack.push({ ident: edge.a === top.ident ? edge.b : edge.a, positioning: edge.positioning });
  }
  // The path comes out backwards; a popped stop carries the edge to the stop
  // popped after it, which, reversed, is the leg that lands on it.
  return path.reverse();
}

/**
 * The chain of the routes. It starts at `start` when an Euler path can
 * (an airport with an odd number of routes, or a network of loops), else
 * at the end nearest to it; without a start, at an end of the biggest part.
 */
export function chainAirlineRoutes(
  routes: readonly (readonly [string, string])[],
  options: {
    readonly airport: (ident: string) => GeneratorAirport | undefined;
    readonly aircraft: AircraftClass;
    /** Airports a connecting stop may be picked from. */
    readonly connectors: readonly GeneratorAirport[];
    readonly start?: string | undefined;
  },
): AirlineChain {
  const unknown: (readonly [string, string])[] = [];
  const edges: Edge[] = [];
  const seen = new Set<string>();
  for (const [rawA, rawB] of routes) {
    const a = rawA.toUpperCase();
    const b = rawB.toUpperCase();
    if (a === b || seen.has(pairKey(a, b))) continue;
    seen.add(pairKey(a, b));
    if (options.airport(a) === undefined || options.airport(b) === undefined) {
      unknown.push([a, b]);
      continue;
    }
    edges.push({ a, b, positioning: false });
  }
  if (edges.length === 0) {
    return { stops: [], routes: 0, positioning: 0, unknown, jumps: 0, skipped: [] };
  }

  const cache = new Map<string, number>();
  const distance = (a: string, b: string): number => {
    const key = pairKey(a, b);
    let nm = cache.get(key);
    if (nm === undefined) {
      const pa = options.airport(a);
      const pb = options.airport(b);
      nm = pa === undefined || pb === undefined ? Infinity : greatCircleDistanceNm(pa, pb);
      cache.set(key, nm);
    }
    return nm;
  };

  const airports = [...new Set(edges.flatMap((edge) => [edge.a, edge.b]))];
  const start = options.start?.toUpperCase();
  const paths: AirlineChainStop[][] = [];
  for (const part of components(airports, edges)) {
    const inPart = new Set(part);
    const partEdges = edges.filter((edge) => inPart.has(edge.a));
    const degree = new Map<string, number>();
    for (const edge of partEdges) {
      degree.set(edge.a, (degree.get(edge.a) ?? 0) + 1);
      degree.set(edge.b, (degree.get(edge.b) ?? 0) + 1);
    }
    const odd = part.filter((ident) => (degree.get(ident) ?? 0) % PathEnds === 1);
    const { pairs, ends } = pairOdd(odd, distance, start);
    const all = [...partEdges, ...pairs.map(([a, b]) => ({ a, b, positioning: true }))];
    // An open path starts at one of its ends; a closed one anywhere.
    const from =
      start !== undefined && inPart.has(start) && (ends.length === 0 || ends.includes(start))
        ? start
        : start !== undefined && inPart.has(start)
          ? (ends.sort((x, y) => distance(start, x) - distance(start, y))[0] ?? start)
          : (ends[0] ?? part[0] ?? '');
    paths.push(eulerPath(from, all));
  }

  // The part with the start first (else the biggest), then the nearest end each time.
  paths.sort((x, y) => y.length - x.length);
  const first =
    start === undefined
      ? 0
      : Math.max(
          0,
          paths.findIndex((path) => path.some((s) => s.ident === start)),
        );
  const chain: AirlineChainStop[] = [...(paths.splice(first, 1)[0] ?? [])];
  while (paths.length > 0) {
    const at = chain.at(-1)?.ident ?? '';
    let best = 0;
    let bestNm = Infinity;
    let reverse = false;
    for (const [index, path] of paths.entries()) {
      const head = distance(at, path[0]?.ident ?? '');
      const tail = distance(at, path.at(-1)?.ident ?? '');
      if (head < bestNm) [best, bestNm, reverse] = [index, head, false];
      if (tail < bestNm) [best, bestNm, reverse] = [index, tail, true];
    }
    const next = paths.splice(best, 1)[0] ?? [];
    chain.push(
      ...orient(next, reverse).map((stop, index) =>
        index === 0 ? { ...stop, positioning: true } : stop,
      ),
    );
  }

  // Positioning legs longer than the aircraft flies get connecting stops.
  const legMax = options.aircraft.legNm.max;
  const usable = options.connectors.filter(
    (airport) => !airport.closed && fitsAircraft(airport, options.aircraft),
  );
  const stops: AirlineChainStop[] = [];
  let jumps = 0;
  for (const stop of chain) {
    const previous = stops.at(-1);
    if (
      previous !== undefined &&
      stop.positioning &&
      distance(previous.ident, stop.ident) > legMax
    ) {
      const from = options.airport(previous.ident);
      const to = options.airport(stop.ident);
      const bridge =
        from === undefined || to === undefined
          ? undefined
          : connectingStops(from, to, usable, legMax);
      if (bridge === undefined) jumps += 1;
      else for (const via of bridge) stops.push({ ident: via.ident, positioning: true });
    }
    stops.push(stop);
  }
  return {
    stops,
    routes: stops.filter((stop, index) => index > 0 && !stop.positioning).length,
    positioning: stops.filter((stop) => stop.positioning).length,
    unknown,
    jumps,
    skipped: [],
  };
}

/** The airport with the most routes; the first alphabetically on a tie. */
export function busiestAirport(routes: readonly (readonly [string, string])[]): string | undefined {
  const counts = new Map<string, number>();
  for (const [a, b] of routes) {
    counts.set(a.toUpperCase(), (counts.get(a.toUpperCase()) ?? 0) + 1);
    counts.set(b.toUpperCase(), (counts.get(b.toUpperCase()) ?? 0) + 1);
  }
  return [...counts].sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0]))[0]?.[0];
}

/**
 * Hub out-and-backs: from the hub to each destination and back, the
 * destinations swept clockwise from north. Routes that do not touch the
 * hub are left out (`skipped`).
 */
export function hubOutAndBacks(
  routes: readonly (readonly [string, string])[],
  options: {
    readonly airport: (ident: string) => GeneratorAirport | undefined;
    readonly hub: string;
  },
): AirlineChain {
  const hub = options.hub.toUpperCase();
  const home = options.airport(hub);
  const unknown: (readonly [string, string])[] = [];
  const skipped: (readonly [string, string])[] = [];
  const destinations = new Map<string, GeneratorAirport>();
  for (const [rawA, rawB] of routes) {
    const a = rawA.toUpperCase();
    const b = rawB.toUpperCase();
    if (a === b) continue;
    if (a !== hub && b !== hub) {
      skipped.push([a, b]);
      continue;
    }
    const other = a === hub ? b : a;
    const airport = options.airport(other);
    if (home === undefined || airport === undefined) {
      unknown.push([a, b]);
      continue;
    }
    destinations.set(other, airport);
  }
  if (home === undefined || destinations.size === 0) {
    return { stops: [], routes: 0, positioning: 0, unknown, jumps: 0, skipped };
  }
  const order = [...destinations.values()].sort(
    (x, y) =>
      initialCourseTrue(home, x) - initialCourseTrue(home, y) || x.ident.localeCompare(y.ident),
  );
  const stops: AirlineChainStop[] = [{ ident: hub, positioning: false }];
  for (const destination of order) {
    stops.push({ ident: destination.ident, positioning: false });
    stops.push({ ident: hub, positioning: false });
  }
  return {
    stops,
    routes: stops.length - 1,
    positioning: 0,
    unknown,
    jumps: 0,
    skipped,
  };
}

/** A path flown the other way: each stop keeps the flag of the leg that now lands on it. */
function orient(path: readonly AirlineChainStop[], reverse: boolean): AirlineChainStop[] {
  if (!reverse) return [...path];
  const flipped = [...path].reverse();
  return flipped.map((stop, index) => ({
    ident: stop.ident,
    positioning: index === 0 ? false : (flipped[index - 1]?.positioning ?? false),
  }));
}

/** Legs per part of an airline tour, by default (plan, section 22.1). */
export const AirlineTourDefaultPartLegs = 8;

/**
 * The chain in parts of `partLegs` legs, each starting where the one before
 * ended; the stops keep their positioning flags.
 */
export function airlineTourStages(
  stops: readonly AirlineChainStop[],
  partLegs: number,
  airport: (ident: string) => GeneratorAirport | undefined,
): GrandStagePlan[] {
  const route: GrandRouteStop[] = stops.map((stop) => ({
    ident: stop.ident,
    connector: false,
    positioning: stop.positioning,
  }));
  const legNm = (from: string, to: string): number => {
    const a = airport(from);
    const b = airport(to);
    return a === undefined || b === undefined ? 0 : greatCircleDistanceNm(a, b);
  };
  const stages: GrandStagePlan[] = [];
  for (let first = 0; first < route.length - 1; first += partLegs) {
    const part = route.slice(first, first + partLegs + 1);
    let distanceNm = 0;
    for (let index = 1; index < part.length; index += 1) {
      distanceNm += legNm(part[index - 1]?.ident ?? '', part[index]?.ident ?? '');
    }
    stages.push({ stops: part, distanceNm });
  }
  return stages;
}

/** Where an airline network stands (plan, section 22.1, slice 3). */
export interface AirlineRouteProgress {
  readonly total: number;
  readonly flown: number;
  /** Flown share, whole percent. */
  readonly percent: number;
  /** Each route of the network and whether it was flown, in either direction. */
  readonly routes: readonly {
    readonly from: string;
    readonly to: string;
    readonly flown: boolean;
  }[];
}

const Percent = 100;

/**
 * The network's routes flown: a route counts once flown either way, in the
 * tour or outside it.
 */
export function airlineRouteProgress(
  routes: readonly (readonly [string, string])[],
  flown: Iterable<readonly [string, string]>,
): AirlineRouteProgress {
  const done = new Set<string>();
  for (const [a, b] of flown) done.add(pairKey(a.toUpperCase(), b.toUpperCase()));
  const seen = new Set<string>();
  const list: { from: string; to: string; flown: boolean }[] = [];
  for (const [rawA, rawB] of routes) {
    const a = rawA.toUpperCase();
    const b = rawB.toUpperCase();
    const key = pairKey(a, b);
    if (a === b || seen.has(key)) continue;
    seen.add(key);
    list.push({ from: a, to: b, flown: done.has(key) });
  }
  const count = list.filter((route) => route.flown).length;
  return {
    total: list.length,
    flown: count,
    percent: list.length === 0 ? 0 : Math.floor((count / list.length) * Percent),
    routes: list,
  };
}
