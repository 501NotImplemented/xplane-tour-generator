/**
 * Tour series (plan, section 13): a template that makes many tours with the
 * same pattern ("every gravel strip within 100 NM of PAMR", "loops over
 * Poland"). The template is kept with the series, so more tours can be made
 * later and each tour of it is the same again for the same index.
 */
import type { FolderScenery } from '../airports/scenery-folder';
import type { AircraftClassId, RouteTopology, StopSurface } from '../generator/generator.constants';
import type {
  GeneratorProblem,
  GeneratorRequest,
  RouteCandidate,
} from '../generator/generator-types';
import type { LegRules, TourRules } from '../tour/tour-types';
import type { SeriesFormat } from './series.constants';

export interface SeriesTemplate {
  readonly name: string;
  readonly aircraftClass: AircraftClassId;
  readonly topology: RouteTopology;
  /** As in a generator request: stops, or spokes of a hub and spoke tour. */
  readonly stops: number;
  readonly spokeStops?: number;
  /** ISO 3166-1 alpha-2; empty: no country limit. */
  readonly countries: readonly string[];
  /** The centre of the area: departures and stops lie within `radiusNm` of it. */
  readonly base?: string;
  readonly radiusNm?: number;
  /** Departures taken in turn; empty: drawn from the area. */
  readonly departures: readonly string[];
  /** Stops (and drawn departures) only with this runway surface. */
  readonly stopSurface?: StopSurface;
  /** Stops (and drawn departures) only with installed custom scenery. */
  readonly sceneryOnly: boolean;
  /** Airports whose scenery waits in a scenery folder; absent: ignored. */
  readonly folderScenery?: FolderScenery | undefined;
  /** Clear customs at the border (customs.ts); absent in older templates: off. */
  readonly clearCustoms?: boolean | undefined;
  /** No airport is a stop in two tours of the series. */
  readonly distinctStops: boolean;
  /** Airports the pilot has landed at are not stops. */
  readonly skipVisited: boolean;
  readonly avoidHubs?: boolean;
  readonly allowClosed: boolean;
  readonly allowMilitary: boolean;
  readonly legMinNm?: number;
  readonly legMaxNm?: number;
  readonly seed: number;
  /** Planned departure of every tour's first leg, ISO 8601 UTC. */
  readonly plannedAt: string;
  /** Rules every tour of the series gets; absent: the class's defaults. */
  readonly rules?: TourRules;
  /** Rules every leg of every tour gets (sharedLegRules); absent: none. */
  readonly legRules?: LegRules | undefined;
}

/** One tour of a series as planned: not saved yet. */
export interface SeriesEntry {
  /** From 0; the tour's number is index + 1. */
  readonly index: number;
  /** The request of the last draw, the one that gave the candidate. */
  readonly request: GeneratorRequest | null;
  readonly candidate: RouteCandidate | null;
  readonly problem: GeneratorProblem | null;
}

export interface SeriesTourRef {
  readonly index: number;
  readonly tourId: string;
}

/** The stored series (`series/<id>.json`). */
export interface Series {
  readonly format: typeof SeriesFormat.name;
  readonly formatVersion: number;
  readonly id: string;
  readonly name: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly template: SeriesTemplate;
  /** The saved tours, by index. */
  readonly tours: readonly SeriesTourRef[];
  /** Indexes planned so far: the next go starts here. */
  readonly planned: number;
}
