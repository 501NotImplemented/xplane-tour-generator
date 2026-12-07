/**
 * Progress of a grand tour (plan, section 3.10, "Progress"): which target
 * airports are visited, which are in the stage being flown, which remain;
 * counts per region; each stage's completion.
 *
 * A landing at a target counts as a visit even when flown out of order or
 * outside the tour: the caller passes the airports visited by the logbook
 * and the recorder, and the stages' completed legs are added here.
 */
import type { AirlineRouteProgress } from '../airline/airline-tour';
import type { GeneratorAirport } from '../generator/generator-types';
import { TourStatus } from '../tour/tour.constants';
import type { Tour } from '../tour/tour-types';
import { GrandTargetStatus } from './grand-tour.constants';
import type { GrandTarget, GrandTour } from './grand-tour-types';

export interface GrandStageView {
  readonly number: number;
  readonly tourId: string;
  /** The stage's tour; null when it was deleted from the library. */
  readonly name: string | null;
  readonly idents: readonly string[];
  readonly legs: number;
  readonly completedLegs: number;
  readonly status: TourStatus | null;
}

export interface GrandTourCounts {
  readonly total: number;
  readonly visited: number;
  readonly planned: number;
  readonly remaining: number;
  /** Visited share, whole percent. */
  readonly percent: number;
}

export interface GrandTourView {
  readonly grandTour: GrandTour;
  readonly start: GrandTarget | null;
  readonly targets: readonly GrandTarget[];
  readonly counts: GrandTourCounts;
  readonly regions: readonly {
    readonly code: string;
    /** The region's name (OurAirports), when known. */
    readonly name?: string | undefined;
    readonly total: number;
    readonly visited: number;
  }[];
  readonly stages: readonly GrandStageView[];
  /** The first stage not completed, by number; null when all are. */
  readonly currentStage: number | null;
  /** An airline tour: the network's routes flown (section 22.1). */
  readonly airline?: AirlineRouteProgress | undefined;
}

const Percent = 100;

/** Airports a stage's completed legs landed at, its first departure included. */
export function stageVisits(tour: Tour): string[] {
  const visits: string[] = [];
  for (const index of tour.progress.completedLegs) {
    const leg = tour.legs[index];
    if (leg === undefined) continue;
    visits.push(leg.from, leg.to);
  }
  return visits;
}

export function grandTourProgress(
  grandTour: GrandTour,
  pool: readonly GeneratorAirport[],
  visitedElsewhere: ReadonlySet<string>,
  stageTours: ReadonlyMap<string, Tour>,
): GrandTourView {
  const byIdent = new Map(pool.map((airport) => [airport.ident, airport]));
  const visited = new Set(visitedElsewhere);
  for (const tour of stageTours.values()) {
    for (const ident of stageVisits(tour)) visited.add(ident);
  }

  const stages: GrandStageView[] = grandTour.stages.map((stage) => {
    const tour = stageTours.get(stage.tourId);
    return {
      number: stage.number,
      tourId: stage.tourId,
      name: tour?.name ?? null,
      idents: stage.idents,
      legs: Math.max(0, stage.idents.length - 1),
      completedLegs: tour?.progress.completedLegs.length ?? 0,
      status: tour?.progress.status ?? null,
    };
  });
  const current = stages.find(
    (stage) => stage.status !== null && stage.status !== TourStatus.completed,
  );
  const planned = new Set(current?.idents ?? []);

  const asTarget = (ident: string): GrandTarget | null => {
    const airport = byIdent.get(ident);
    if (airport === undefined) return null;
    return {
      ident,
      name: airport.name,
      latitude: airport.latitude,
      longitude: airport.longitude,
      region: airport.isoRegion ?? null,
      status: visited.has(ident)
        ? GrandTargetStatus.visited
        : planned.has(ident)
          ? GrandTargetStatus.planned
          : GrandTargetStatus.remaining,
    };
  };
  const targets = grandTour.targets
    .map(asTarget)
    .filter((target): target is GrandTarget => target !== null);

  const count = (status: GrandTargetStatus) =>
    targets.filter((target) => target.status === status).length;
  const visitedCount = count(GrandTargetStatus.visited);
  const regions = new Map<string, { total: number; visited: number }>();
  for (const target of targets) {
    if (target.region === null) continue;
    const entry = regions.get(target.region) ?? { total: 0, visited: 0 };
    entry.total += 1;
    if (target.status === GrandTargetStatus.visited) entry.visited += 1;
    regions.set(target.region, entry);
  }

  return {
    grandTour,
    start: asTarget(grandTour.request.start),
    targets,
    counts: {
      total: targets.length,
      visited: visitedCount,
      planned: count(GrandTargetStatus.planned),
      remaining: count(GrandTargetStatus.remaining),
      percent: targets.length === 0 ? 0 : Math.floor((visitedCount / targets.length) * Percent),
    },
    regions: [...regions]
      .map(([code, entry]) => ({ code, ...entry }))
      .sort((a, b) => b.total - a.total || a.code.localeCompare(b.code)),
    stages,
    currentStage: current?.number ?? null,
  };
}
