/**
 * An IFR route between two airports from X-Plane's navdata (plan,
 * section 22, "Route and procedure generation from navdata").
 *
 * The departure side offers every SID exit the airport has (runway part,
 * common route, transition), the arrival side every STAR entry, or an
 * approach transition where there is no STAR; a search over the airway
 * graph (A*, airways open at the cruise level) joins the two. Where an
 * airport has no procedures, or no airway fits, the route joins the
 * airways direct or flies direct; direct legs cost a little more than
 * airways. The approach is the best type for the arrival runway, with the
 * transition that starts where the STAR ends.
 *
 * Only what the data holds is used: a procedure is named, never made up.
 */
import { greatCircleDistanceNm, type GeoPoint } from '../geo/great-circle';
import { approachLabel, approachRank, approachRunway, servesRunway } from './cifp';
import type { AirwayNode, NavDatabase } from './navdata-database';
import { IfrLevel, IfrRouting, RunwayPrefix } from './navdata.constants';
import type {
  AirportProcedures,
  IfrRoute,
  IfrRoutePoint,
  NavPoint,
  Procedure,
  ProcedureFix,
} from './navdata-types';

export interface IfrAirport extends GeoPoint {
  readonly ident: string;
  /** From CIFP; null when the airport has no procedure file. */
  readonly procedures: AirportProcedures | null;
}

export interface IfrRouteRequest {
  readonly from: IfrAirport;
  readonly to: IfrAirport;
  readonly cruiseFeet: number;
  /** Runways to prefer ("RW33"), for example by the wind; others when none fits. */
  readonly departureRunways?: readonly string[];
  readonly arrivalRunways?: readonly string[];
}

/** One way to leave the departure or to reach the destination. */
interface EndOption {
  readonly procedure: string | null;
  readonly transition: string | null;
  readonly runway: string | null;
  /** The point where the airways (or a direct leg) begin or end: the airport when null. */
  readonly point: NavPoint | null;
  readonly place: GeoPoint;
  /** Along the procedure, NM. */
  readonly nm: number;
  /** What the search counts: the length plus any penalty. */
  readonly cost: number;
  readonly approach?: IfrRoute['approach'];
}

const pathNm = (points: readonly GeoPoint[]): number =>
  points.slice(1).reduce((sum, point, index) => {
    const previous = points[index] as GeoPoint;
    return sum + greatCircleDistanceNm(previous, point);
  }, 0);

function joinFixes(...parts: (readonly ProcedureFix[])[]): ProcedureFix[] {
  const fixes: ProcedureFix[] = [];
  for (const part of parts) {
    for (const fix of part) if (fixes.at(-1)?.ident !== fix.ident) fixes.push(fix);
  }
  return fixes;
}

function resolve(db: NavDatabase, airport: IfrAirport, fixes: readonly ProcedureFix[]): NavPoint[] {
  return fixes.flatMap((fix) => {
    // Runway fixes ("RW11") are where the procedure meets the airport.
    if (fix.ident.startsWith(RunwayPrefix)) return [];
    const point = db.findFix(fix, airport.ident, airport);
    return point === undefined ? [] : [point];
  });
}

/** The runways a part serves: concrete ids from the airport's runway list. */
function runwaysOf(transition: string, procedures: AirportProcedures): (string | null)[] {
  const served = procedures.runways
    .map((runway) => runway.id)
    .filter((id) => servesRunway(transition, id));
  return served.length > 0 ? served : [null];
}

function preferred<T extends { readonly runway: string | null }>(
  options: readonly T[],
  runways: readonly string[] | undefined,
): readonly T[] {
  if (runways === undefined || runways.length === 0) return options;
  const fitting = options.filter(
    (option) => option.runway === null || runways.includes(option.runway),
  );
  return fitting.length > 0 ? fitting : options;
}

function threshold(
  procedures: AirportProcedures | null,
  runway: string | null,
  airport: GeoPoint,
): GeoPoint {
  return procedures?.runways.find((entry) => entry.id === runway) ?? airport;
}

function departureOptions(db: NavDatabase, request: IfrRouteRequest): EndOption[] {
  const airport = request.from;
  const procedures = airport.procedures;
  const bare: EndOption = {
    procedure: null,
    transition: null,
    runway: null,
    point: null,
    place: airport,
    nm: 0,
    cost: procedures !== null && procedures.sids.length > 0 ? IfrRouting.noProcedurePenaltyNm : 0,
  };
  if (procedures === null) return [bare];
  const options: EndOption[] = [bare];
  for (const sid of procedures.sids) {
    const runwayParts =
      sid.runwayParts.length > 0 ? sid.runwayParts : [{ transition: '', fixes: [] }];
    const exits = [null, ...sid.transitions];
    for (const part of runwayParts) {
      for (const runway of runwaysOf(part.transition, procedures)) {
        for (const exit of exits) {
          const points = resolve(db, airport, joinFixes(part.fixes, sid.common, exit?.fixes ?? []));
          const last = points.at(-1);
          if (last === undefined) continue;
          const nm = pathNm([threshold(procedures, runway, airport), ...points]);
          options.push({
            procedure: sid.name,
            transition: exit?.transition ?? null,
            runway,
            point: last,
            place: last,
            nm,
            cost: nm,
          });
        }
      }
    }
  }
  return [...preferred(options, request.departureRunways)];
}

function bestApproach(
  procedures: AirportProcedures,
  runway: string | null,
  entry: string | null,
): IfrRoute['approach'] {
  const candidates = procedures.approaches
    .filter((approach) => runway === null || approachRunway(approach.name) === runway)
    .sort((a, b) => approachRank(a.name) - approachRank(b.name) || a.name.localeCompare(b.name));
  const approach = candidates[0];
  if (approach === undefined) return null;
  const transition =
    entry === null
      ? undefined
      : approach.transitions.find((part) => part.fixes[0]?.ident === entry)?.transition;
  return {
    name: approach.name,
    label: approachLabel(approach.name),
    transition: transition ?? null,
  };
}

/** The final approach's fixes up to the runway (the missed approach left out). */
function finalFixes(approach: Procedure): ProcedureFix[] {
  const end = approach.common.findIndex((fix) => fix.ident.startsWith(RunwayPrefix));
  return end < 0 ? [...approach.common] : approach.common.slice(0, end + 1);
}

function arrivalOptions(db: NavDatabase, request: IfrRouteRequest): EndOption[] {
  const airport = request.to;
  const procedures = airport.procedures;
  const hasArrivals =
    procedures !== null && (procedures.stars.length > 0 || procedures.approaches.length > 0);
  const bareRunway =
    procedures === null
      ? null
      : (procedures.approaches
          .map((approach) => ({ approach, runway: approachRunway(approach.name) }))
          .filter((entry) => entry.runway !== null)
          .sort((a, b) => approachRank(a.approach.name) - approachRank(b.approach.name))[0]
          ?.runway ?? null);
  const bare: EndOption = {
    procedure: null,
    transition: null,
    runway: bareRunway,
    point: null,
    place: airport,
    nm: 0,
    cost: hasArrivals ? IfrRouting.noProcedurePenaltyNm : 0,
    approach: procedures === null ? null : bestApproach(procedures, bareRunway, null),
  };
  if (procedures === null) return [bare];
  const options: EndOption[] = [bare];
  for (const star of procedures.stars) {
    const runwayParts =
      star.runwayParts.length > 0 ? star.runwayParts : [{ transition: '', fixes: [] }];
    const entries = [null, ...star.transitions];
    for (const part of runwayParts) {
      for (const runway of runwaysOf(part.transition, procedures)) {
        for (const entry of entries) {
          const points = resolve(
            db,
            airport,
            joinFixes(entry?.fixes ?? [], star.common, part.fixes),
          );
          const first = points[0];
          if (first === undefined) continue;
          const approach = bestApproach(procedures, runway, points.at(-1)?.ident ?? null);
          const nm = pathNm([...points, threshold(procedures, runway, airport)]);
          options.push({
            procedure: star.name,
            transition: entry?.transition ?? null,
            runway,
            point: first,
            place: first,
            nm,
            cost: nm,
            approach,
          });
        }
      }
    }
  }
  if (procedures.stars.length === 0) {
    // No STAR: the approach transitions are the way in.
    for (const approach of procedures.approaches) {
      const runway = approachRunway(approach.name);
      for (const part of approach.transitions) {
        const points = resolve(db, airport, joinFixes(part.fixes, finalFixes(approach)));
        const first = points[0];
        if (first === undefined) continue;
        const nm = pathNm([...points, threshold(procedures, runway, airport)]);
        options.push({
          procedure: null,
          transition: null,
          runway,
          point: first,
          place: first,
          nm,
          // Better approaches first, as with a STAR.
          cost: nm + approachRank(approach.name),
          approach: {
            name: approach.name,
            label: approachLabel(approach.name),
            transition: part.transition,
          },
        });
      }
    }
  }
  return [...preferred(options, request.arrivalRunways)];
}

/** The cheapest option for each end point: many SIDs share an exit. */
function bestByPoint(options: readonly EndOption[]): EndOption[] {
  const best = new Map<string, EndOption>();
  for (const option of options) {
    const key =
      option.point === null
        ? ''
        : `${option.point.ident}:${option.point.region}:${option.point.kind}`;
    const known = best.get(key);
    if (known === undefined || option.cost < known.cost) best.set(key, option);
  }
  return [...best.values()];
}

interface Seed {
  readonly node: AirwayNode;
  /** Cost before the airways, the option's included. */
  readonly cost: number;
  readonly nm: number;
  readonly option: EndOption;
}

function seeds(db: NavDatabase, options: readonly EndOption[]): Seed[] {
  return options.flatMap((option) => {
    const own = option.point === null ? undefined : db.nodeOf(option.point);
    const near = db
      .airwayNodesNear(option.place, IfrRouting.maxDirectJoinNm, IfrRouting.joinCandidates)
      .filter((node) => node !== own);
    return [
      ...(own === undefined ? [] : [{ node: own, cost: option.cost, nm: option.nm, option }]),
      ...near.map((node) => {
        const nm = greatCircleDistanceNm(option.place, node.point);
        return {
          node,
          cost: option.cost + nm * IfrRouting.directFactor,
          nm: option.nm + nm,
          option,
        };
      }),
    ];
  });
}

interface Visit {
  readonly key: string;
  readonly g: number;
  readonly nm: number;
  readonly parent: Visit | null;
  readonly airway: string | null;
  readonly seed: Seed | null;
}

const HeapArity = 2;
const LevelDigits = 3;

/** A binary heap by f. */
class Queue {
  private readonly items: { f: number; visit: Visit }[] = [];

  get size(): number {
    return this.items.length;
  }

  push(f: number, visit: Visit): void {
    const items = this.items;
    items.push({ f, visit });
    let index = items.length - 1;
    while (index > 0) {
      const parent = (index - 1) >> 1;
      if ((items[parent] as { f: number }).f <= f) break;
      [items[parent], items[index]] = [items[index] as never, items[parent] as never];
      index = parent;
    }
  }

  pop(): { f: number; visit: Visit } | undefined {
    const items = this.items;
    const top = items[0];
    const last = items.pop();
    if (top === undefined || last === undefined || items.length === 0) return top;
    items[0] = last;
    let index = 0;
    for (;;) {
      const left = index * HeapArity + 1;
      const right = left + 1;
      let smallest = index;
      if (
        left < items.length &&
        (items[left] as { f: number }).f < (items[smallest] as { f: number }).f
      )
        smallest = left;
      if (
        right < items.length &&
        (items[right] as { f: number }).f < (items[smallest] as { f: number }).f
      )
        smallest = right;
      if (smallest === index) break;
      [items[smallest], items[index]] = [items[index] as never, items[smallest] as never];
      index = smallest;
    }
    return top;
  }
}

interface Arrival {
  readonly cost: number;
  readonly nm: number;
  readonly option: EndOption;
}

interface Found {
  readonly cost: number;
  readonly nm: number;
  readonly departure: EndOption;
  readonly arrival: EndOption;
  readonly points: readonly IfrRoutePoint[];
}

const routePoint = (point: NavPoint, airway: string | null): IfrRoutePoint => ({
  ident: point.ident,
  region: point.region,
  kind: point.kind,
  latitude: point.latitude,
  longitude: point.longitude,
  airway,
});

function searchAirways(
  db: NavDatabase,
  request: IfrRouteRequest,
  departures: readonly EndOption[],
  arrivals: readonly EndOption[],
): Found | undefined {
  const level = request.cruiseFeet / IfrLevel.feetPerFlightLevel;
  const targets = new Map<string, Arrival>();
  for (const seed of seeds(db, arrivals)) {
    const known = targets.get(seed.node.key);
    if (known === undefined || seed.cost < known.cost) {
      targets.set(seed.node.key, { cost: seed.cost, nm: seed.nm, option: seed.option });
    }
  }
  if (targets.size === 0) return undefined;
  const destination: GeoPoint = request.to;
  const farthest = Math.max(
    ...[...targets.keys()].map((key) =>
      greatCircleDistanceNm((db.airwayNode(key) as AirwayNode).point, destination),
    ),
  );
  const h = (node: AirwayNode): number =>
    Math.max(0, greatCircleDistanceNm(node.point, destination) - farthest);
  const best = new Map<string, number>();
  const queue = new Queue();
  for (const seed of seeds(db, departures)) {
    if ((best.get(seed.node.key) ?? Infinity) <= seed.cost) continue;
    best.set(seed.node.key, seed.cost);
    queue.push(seed.cost + h(seed.node), {
      key: seed.node.key,
      g: seed.cost,
      nm: seed.nm,
      parent: null,
      airway: null,
      seed,
    });
  }
  let found: { visit: Visit; arrival: Arrival; cost: number } | undefined;
  let expansions = 0;
  while (queue.size > 0 && expansions < IfrRouting.maxExpansions) {
    const next = queue.pop();
    if (next === undefined) break;
    if (found !== undefined && next.f >= found.cost) break;
    const visit = next.visit;
    if (visit.g > (best.get(visit.key) ?? Infinity)) continue;
    expansions += 1;
    const arrival = targets.get(visit.key);
    if (arrival !== undefined) {
      const cost = visit.g + arrival.cost;
      if (found === undefined || cost < found.cost) found = { visit, arrival, cost };
    }
    const node = db.airwayNode(visit.key) as AirwayNode;
    for (const edge of node.edges) {
      if (level < edge.baseLevel || (edge.topLevel > 0 && level > edge.topLevel)) continue;
      const airway =
        visit.airway !== null && edge.airways.includes(visit.airway)
          ? visit.airway
          : (edge.airways[0] ?? null);
      const change =
        visit.airway !== null && airway !== visit.airway ? IfrRouting.airwayChangeNm : 0;
      const g = visit.g + edge.nm + change;
      if (g >= (best.get(edge.to) ?? Infinity)) continue;
      best.set(edge.to, g);
      const target = db.airwayNode(edge.to) as AirwayNode;
      queue.push(g + h(target), {
        key: edge.to,
        g,
        nm: visit.nm + edge.nm,
        parent: visit,
        airway,
        seed: null,
      });
    }
  }
  if (found === undefined) return undefined;
  const chain: Visit[] = [];
  for (let visit: Visit | null = found.visit; visit !== null; visit = visit.parent)
    chain.unshift(visit);
  const seed = chain[0]?.seed;
  if (seed === null || seed === undefined) return undefined;
  const points: IfrRoutePoint[] = [];
  const exit = seed.option.point;
  if (exit !== null) points.push(routePoint(exit, null));
  chain.forEach((visit) => {
    const node = db.airwayNode(visit.key) as AirwayNode;
    if (points.at(-1)?.ident === node.point.ident) return;
    points.push(routePoint(node.point, visit.airway));
  });
  const entry = found.arrival.option.point;
  if (entry !== null && points.at(-1)?.ident !== entry.ident) points.push(routePoint(entry, null));
  return {
    cost: found.cost,
    nm: found.visit.nm + found.arrival.nm,
    departure: seed.option,
    arrival: found.arrival.option,
    points,
  };
}

/** The best route flown direct between a departure exit and an arrival entry. */
function directRoute(departures: readonly EndOption[], arrivals: readonly EndOption[]): Found {
  let best: Found | undefined;
  for (const departure of departures) {
    for (const arrival of arrivals) {
      const nm = greatCircleDistanceNm(departure.place, arrival.place);
      const cost = departure.cost + nm * IfrRouting.directFactor + arrival.cost;
      if (best !== undefined && cost >= best.cost) continue;
      const points = [departure.point, arrival.point]
        .filter((point): point is NavPoint => point !== null)
        .filter((point, index, all) => index === 0 || point.ident !== all[index - 1]?.ident)
        .map((point) => routePoint(point, null));
      best = { cost, nm: departure.nm + nm + arrival.nm, departure, arrival, points };
    }
  }
  return best as Found;
}

/** "FL230" from 18,000 ft up, feet below. */
export function levelText(feet: number): string {
  return feet >= IfrLevel.flightLevelFromFeet
    ? `FL${String(Math.round(feet / IfrLevel.feetPerFlightLevel)).padStart(LevelDigits, '0')}`
    : `${feet} ft`;
}

/** The ICAO route field: procedures, and each airway with the point it ends at. */
export function routeString(route: Omit<IfrRoute, 'routeString' | 'distanceNm'>): string {
  const tokens: string[] = [];
  if (route.sid !== null) tokens.push(route.sid.name);
  route.points.forEach((point, index) => {
    const next = route.points[index + 1];
    if (point.airway !== null && next?.airway === point.airway) return;
    if (index === 0) {
      tokens.push(point.ident);
      return;
    }
    tokens.push(point.airway ?? 'DCT', point.ident);
  });
  if (route.star !== null) tokens.push(route.star.name);
  return tokens.length === 0 ? 'DCT' : tokens.join(' ');
}

export function planIfrRoute(db: NavDatabase, request: IfrRouteRequest): IfrRoute {
  const departures = bestByPoint(departureOptions(db, request));
  const arrivals = bestByPoint(arrivalOptions(db, request));
  const direct = directRoute(departures, arrivals);
  const airways = searchAirways(db, request, departures, arrivals);
  const straightNm = greatCircleDistanceNm(request.from, request.to);
  const chosen =
    airways !== undefined &&
    airways.cost < direct.cost &&
    airways.nm <= straightNm * IfrRouting.maxDetourFactor
      ? airways
      : direct;
  const { departure, arrival } = chosen;
  const route = {
    cycle: db.cycle,
    cruiseFeet: request.cruiseFeet,
    departureRunway: departure.runway,
    sid:
      departure.procedure === null
        ? null
        : { name: departure.procedure, transition: departure.transition },
    points: chosen.points,
    star:
      arrival.procedure === null
        ? null
        : { name: arrival.procedure, transition: arrival.transition },
    arrivalRunway: arrival.runway,
    approach: arrival.approach ?? null,
  };
  return { ...route, routeString: routeString(route), distanceNm: Math.round(chosen.nm) };
}
