import type { GeoPoint } from '../geo/great-circle';
import type { NavPointKind, ProcedureKind } from './navdata.constants';

/** A fix, VOR or NDB. */
export interface NavPoint extends GeoPoint {
  readonly ident: string;
  /** ICAO region code ("EP", "K2"). */
  readonly region: string;
  readonly kind: NavPointKind;
  /** "ENRT", or the airport whose terminal point it is. */
  readonly terminal: string;
}

/** One airway segment of earth_awy.dat, in the direction it may be flown. */
export interface AirwayEdge {
  readonly to: string;
  readonly airways: readonly string[];
  /** Flight levels (hundreds of feet) the segment is open between. */
  readonly baseLevel: number;
  readonly topLevel: number;
  readonly nm: number;
}

/** A procedure fix as CIFP names it. */
export interface ProcedureFix {
  readonly ident: string;
  readonly region: string;
  /** D navaid, E enroute, P terminal. */
  readonly section: string;
  readonly subsection: string;
}

/** One transition or common part of a procedure: its fixes in order. */
export interface ProcedurePart {
  /** A runway ("RW15", "RW15B", "ALL"), a transition fix, or "" for the common route. */
  readonly transition: string;
  readonly fixes: readonly ProcedureFix[];
}

export interface Procedure {
  readonly kind: ProcedureKind;
  /** "BAMS6K", or for an approach its CIFP id ("I11-Y"). */
  readonly name: string;
  /** SID: runway parts; STAR: runway parts at the end. */
  readonly runwayParts: readonly ProcedurePart[];
  readonly common: readonly ProcedureFix[];
  /** SID: transitions out to the airways; STAR and approach: transitions in. */
  readonly transitions: readonly ProcedurePart[];
}

export interface ProcedureRunway extends GeoPoint {
  /** "RW11", "RW15L". */
  readonly id: string;
}

/** Everything CIFP says about one airport. */
export interface AirportProcedures {
  readonly airport: string;
  readonly runways: readonly ProcedureRunway[];
  readonly sids: readonly Procedure[];
  readonly stars: readonly Procedure[];
  readonly approaches: readonly Procedure[];
}

/** The route between two airports for an IFR leg (section 22). */
export interface IfrRoute {
  /** AIRAC cycle of the data it was made from ("2612"), when known. */
  readonly cycle: string | null;
  readonly cruiseFeet: number;
  readonly departureRunway: string | null;
  readonly sid: { readonly name: string; readonly transition: string | null } | null;
  /** The points between the SID and the STAR, each with how it is reached. */
  readonly points: readonly IfrRoutePoint[];
  readonly star: { readonly name: string; readonly transition: string | null } | null;
  readonly arrivalRunway: string | null;
  readonly approach: {
    /** CIFP id: "I11-Y". */
    readonly name: string;
    /** "ILS 11 Y". */
    readonly label: string;
    readonly transition: string | null;
  } | null;
  /** ICAO route field: "BAMS6K BAMSO UL29 TOXAR DCT KOVAN AGAV5P". */
  readonly routeString: string;
  /** Along the route, procedures included as far as their fixes are known. */
  readonly distanceNm: number;
  /**
   * The METARs whose wind picked the runways ("EPWA 101230Z 29008KT"),
   * when the route was planned by the wind; absent: by the shortest way.
   */
  readonly wind?: {
    readonly departure: string | null;
    readonly arrival: string | null;
  };
}

export interface IfrRoutePoint extends GeoPoint {
  readonly ident: string;
  readonly region: string;
  readonly kind: NavPointKind;
  /** The airway flown to this point, or null for direct. */
  readonly airway: string | null;
}
