/**
 * Navaids, fixes and the airway graph in memory, with the lookups a
 * route needs: a procedure fix by ident and region near its airport, and
 * the airway points near a place.
 */
import { greatCircleDistanceNm, type GeoPoint } from '../geo/great-circle';
import {
  AirwayDirection,
  EnrouteTerminal,
  FixSection,
  NavPointKind,
  NdbSubsection,
  TerminalNdbSubsection,
} from './navdata.constants';
import type { AirwaySegment } from './navdata-files';
import type { AirwayEdge, NavPoint, ProcedureFix } from './navdata-types';

export interface AirwayNode {
  readonly key: string;
  readonly point: NavPoint;
  readonly edges: AirwayEdge[];
}

export const navKey = (ident: string, region: string, kind: string): string =>
  `${ident}:${region}:${kind}`;

/** Grid cells of this many degrees for the "near a place" lookups. */
const CellDegrees = 1;
const NmPerDegreeLatitude = 60;
const MinCosine = 0.05;
const DegreesPerHalfTurn = 180;
const DegreesToRadians = Math.PI / DegreesPerHalfTurn;

const cellKey = (latitude: number, longitude: number): string =>
  `${Math.floor(latitude / CellDegrees)}:${Math.floor(longitude / CellDegrees)}`;

export class NavDatabase {
  private readonly byIdent = new Map<string, NavPoint[]>();
  private readonly nodes = new Map<string, AirwayNode>();
  private readonly grid = new Map<string, AirwayNode[]>();
  /** Points with an airway segment in either direction. */
  private readonly connected = new Set<string>();

  constructor(
    points: readonly NavPoint[],
    segments: readonly AirwaySegment[],
    readonly cycle: string | null,
  ) {
    for (const point of points) {
      const list = this.byIdent.get(point.ident) ?? [];
      list.push(point);
      this.byIdent.set(point.ident, list);
    }
    for (const segment of segments) {
      const from = this.node(segment.from.ident, segment.from.region, segment.from.kind);
      const to = this.node(segment.to.ident, segment.to.region, segment.to.kind);
      if (from === undefined || to === undefined) continue;
      this.connected.add(from.key);
      this.connected.add(to.key);
      const nm = greatCircleDistanceNm(from.point, to.point);
      const edge = (target: AirwayNode): AirwayEdge => ({
        to: target.key,
        airways: segment.airways,
        baseLevel: segment.baseLevel,
        topLevel: segment.topLevel,
        nm,
      });
      if (segment.direction !== AirwayDirection.backward) from.edges.push(edge(to));
      if (segment.direction !== AirwayDirection.forward) to.edges.push(edge(from));
    }
    for (const node of this.nodes.values()) {
      if (!this.connected.has(node.key)) continue;
      const key = cellKey(node.point.latitude, node.point.longitude);
      const cell = this.grid.get(key) ?? [];
      cell.push(node);
      this.grid.set(key, cell);
    }
  }

  get airwayNodeCount(): number {
    return this.nodes.size;
  }

  airwayNode(key: string): AirwayNode | undefined {
    return this.nodes.get(key);
  }

  /** An airway point: the enroute point of that ident, region and kind. */
  private node(ident: string, region: string, kind: string): AirwayNode | undefined {
    const key = navKey(ident, region, kind);
    const known = this.nodes.get(key);
    if (known !== undefined) return known;
    const candidates = (this.byIdent.get(ident) ?? []).filter(
      (point) => point.region === region && point.kind === kind,
    );
    const point =
      candidates.find((candidate) => candidate.terminal === EnrouteTerminal) ?? candidates[0];
    if (point === undefined) return undefined;
    const node: AirwayNode = { key, point, edges: [] };
    this.nodes.set(key, node);
    return node;
  }

  /**
   * A procedure fix: the point of that ident and region, the airport's own
   * terminal point first, then the nearest to the airport.
   */
  findFix(fix: ProcedureFix, airport: string, near: GeoPoint): NavPoint | undefined {
    const kinds: readonly string[] =
      fix.section === FixSection.navaid
        ? fix.subsection === NdbSubsection
          ? [NavPointKind.ndb]
          : [NavPointKind.vor, NavPointKind.ndb]
        : fix.section === FixSection.terminal && fix.subsection === TerminalNdbSubsection
          ? [NavPointKind.ndb]
          : [NavPointKind.fix];
    const candidates = (this.byIdent.get(fix.ident) ?? []).filter(
      (point) => kinds.includes(point.kind) && (fix.region === '' || point.region === fix.region),
    );
    const own = candidates.filter((point) => point.terminal === airport);
    const pool = own.length > 0 ? own : candidates;
    let best: NavPoint | undefined;
    let bestNm = Infinity;
    for (const point of pool) {
      const nm = greatCircleDistanceNm(point, near);
      if (nm < bestNm) {
        best = point;
        bestNm = nm;
      }
    }
    return best;
  }

  /** The airway node of a point, when it lies on an airway. */
  nodeOf(point: NavPoint): AirwayNode | undefined {
    const node = this.nodes.get(navKey(point.ident, point.region, point.kind));
    return node !== undefined && this.connected.has(node.key) ? node : undefined;
  }

  /** Airway points within `radiusNm`, nearest first. */
  airwayNodesNear(place: GeoPoint, radiusNm: number, limit: number): AirwayNode[] {
    const latitudeCells = Math.ceil(radiusNm / NmPerDegreeLatitude / CellDegrees);
    const cosine = Math.max(MinCosine, Math.cos(place.latitude * DegreesToRadians));
    const longitudeCells = Math.ceil(radiusNm / (NmPerDegreeLatitude * cosine) / CellDegrees);
    const row = Math.floor(place.latitude / CellDegrees);
    const column = Math.floor(place.longitude / CellDegrees);
    const found: { node: AirwayNode; nm: number }[] = [];
    for (let dRow = -latitudeCells; dRow <= latitudeCells; dRow += 1) {
      for (let dColumn = -longitudeCells; dColumn <= longitudeCells; dColumn += 1) {
        for (const node of this.grid.get(`${row + dRow}:${column + dColumn}`) ?? []) {
          const nm = greatCircleDistanceNm(place, node.point);
          if (nm <= radiusNm) found.push({ node, nm });
        }
      }
    }
    return found
      .sort((a, b) => a.nm - b.nm)
      .slice(0, limit)
      .map((entry) => entry.node);
  }
}
