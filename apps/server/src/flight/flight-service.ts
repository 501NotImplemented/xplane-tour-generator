/**
 * Flying (M7): the recorder fed by the plugin link, finished flights
 * stored, matched to the active tour and validated, the tour's progress
 * updated (plan, section 11).
 *
 * Recording runs in the server, so it goes on with the UI window closed.
 * The tray and the UI can switch it off; switching off ends the flight
 * being recorded. Flights end early when X-Plane crashes the aircraft,
 * loads another aircraft or airport, or goes away.
 *
 * Finished flights are handled one after another (a queue), so two quick
 * endings cannot update the same tour at once.
 */
import {
  AirportMatchRadiusNm,
  FlightEndReason,
  RecorderLimit,
  RecorderState,
  FlightRecorder,
  greatCircleDistanceNm,
  lastLanding,
  legProgressOf,
  matchLeg,
  matchLogbook,
  recordLegResult,
  selfReportedLeg,
  startTour,
  validateLeg,
  testFlyView,
  recordTestResult,
  withoutTestFlight,
  flownRoutes,
  visitedAirports,
  type FlightPlace,
  type FlightRecord,
  type FlightSampleWithFailures,
  type FlightSummary,
  type LogbookEntry,
  type PilotHistory,
  type PilotStatistics,
  type StatisticsAirport,
  pilotStatistics,
  type RecorderStatus,
  type Tour,
  type XPlaneAircraft,
  metersPerSecondToKnots,
  metersToFeet,
  type AircraftPosition,
} from '@xtour/core';
import { summarizeFlight, type FlightHistory, type FlightLibrary } from '@xtour/api';
import { SimEventKind } from '@xtour/xplane';
import type { Logger } from '../logging';

/** Degrees of latitude per NM: a cheap box before the exact distance. */
const NmPerDegree = 60;
const DegreesPerNm = 1 / NmPerDegree;
/** The current flight's distance is shown to a tenth of a NM. */
const DistanceTenths = 10;
const UserAircraftIndex = 0;
/** Recorded flights that count for the visited airports. */
const HistoryFlights = 500;
/** A position older than this is not where the aircraft is, ms. */
const PositionFreshMs = 10_000;
/** Every recorded flight counts in the statistics (the library keeps them all). */
const StatisticsFlights = 100_000;

export const FlightServiceErrorCode = {
  noSuchTour: 'no-such-tour',
  noSuchLeg: 'no-such-leg',
  noSuchFlight: 'no-such-flight',
} as const;
export type FlightServiceErrorCode =
  (typeof FlightServiceErrorCode)[keyof typeof FlightServiceErrorCode];

export class FlightServiceError extends Error {
  constructor(
    readonly code: FlightServiceErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'FlightServiceError';
  }
}

export interface NamedPlace {
  readonly ident: string;
  readonly name: string;
  readonly latitude: number;
  readonly longitude: number;
}

export interface FlightServiceOptions {
  readonly flights: FlightLibrary;
  readonly tours: {
    get(id: string): Promise<Tour | undefined>;
    update(tour: Tour): Promise<void>;
  };
  /** Airports to name departure and arrival by (the generator pool). */
  readonly airports: () => readonly NamedPlace[];
  readonly newId: () => string;
  readonly application: string;
  readonly now: () => Date;
  readonly logger: Logger;
  /** X-Plane's logbooks; absent: none read. `changed`: the files differ from the last read. */
  readonly logbook?: () => Promise<{
    readonly entries: readonly LogbookEntry[];
    readonly changed: boolean;
  }>;
  /** A tour's progress changed without the UI asking (logbook matches). */
  readonly onTourChanged?: (tour: Tour) => void;
  /** The recorder status changed: tell the UI (and the tray). */
  readonly onChanged: (status: RecorderStatus) => void;
}

/** The nearest airport within the match radius, or none. */
export function nearestAirport(
  point: { latitude: number; longitude: number },
  airports: readonly NamedPlace[],
): NamedPlace | undefined {
  const box = AirportMatchRadiusNm * DegreesPerNm;
  let best: NamedPlace | undefined;
  let bestNm = AirportMatchRadiusNm;
  for (const airport of airports) {
    if (Math.abs(airport.latitude - point.latitude) > box) continue;
    const nm = greatCircleDistanceNm(point, airport);
    if (nm <= bestNm) {
      best = airport;
      bestNm = nm;
    }
  }
  return best;
}

export class FlightService {
  private readonly recorder: FlightRecorder;
  private enabled = true;
  private activeTourId: string | null = null;
  /** The active tour is flown as the author's test (plan, section 13). */
  private activeTestFly = false;
  private lastFlight: FlightSummary | null = null;
  private queue: Promise<void> = Promise.resolve();
  /** When the UI last heard about the flight under way. */
  private lastProgressMs = 0;
  /** The aircraft's last position from the simulator, and when. */
  private lastPosition: { position: AircraftPosition; atMs: number } | undefined;

  constructor(private readonly options: FlightServiceOptions) {
    this.recorder = new FlightRecorder({
      newId: options.newId,
      application: options.application,
    });
  }

  /** Reads the active tour and the last flight. */
  async load(): Promise<void> {
    this.activeTourId = await this.options.flights.activeTour();
    this.activeTestFly = this.activeTourId !== null && (await this.options.flights.activeTestFly());
    this.lastFlight = (await this.options.flights.list(1))[0] ?? null;
  }

  /** The flight so far, for the companion's live rule check; null when none. */
  /** Where the aircraft is now; undefined when X-Plane has not said lately. */
  position(): AircraftPosition | undefined {
    const last = this.lastPosition;
    if (last === undefined || this.options.now().getTime() - last.atMs > PositionFreshMs)
      return undefined;
    return last.position;
  }

  snapshot(): FlightRecord | null {
    return this.recorder.snapshot(Date.now());
  }

  status(): RecorderStatus {
    const current = this.recorder.current();
    const departure =
      current?.departure === null || current === null
        ? null
        : (nearestAirport(current.departure, this.options.airports())?.ident ?? null);
    return {
      enabled: this.enabled,
      state: this.recorder.state,
      activeTourId: this.activeTourId,
      testFly: this.activeTestFly,
      current:
        current === null
          ? null
          : {
              startedAt: current.startedAt,
              airborneSeconds: current.airborneSeconds,
              distanceNm: Math.round(current.distanceNm * DistanceTenths) / DistanceTenths,
              departure,
              startedAirborne: current.departure === null,
            },
      lastFlight: this.lastFlight,
    };
  }

  telemetry(sample: FlightSampleWithFailures): void {
    const atMs = this.options.now().getTime();
    this.lastPosition = {
      position: {
        latitude: sample.latitude,
        longitude: sample.longitude,
        headingTrue: sample.trueHeadingDegrees,
        groundSpeedKnots: metersPerSecondToKnots(sample.groundSpeedMetersPerSecond),
        altitudeFeet: metersToFeet(sample.elevationMeters),
      },
      atMs,
    };
    if (!this.enabled) return;
    const before = this.recorder.state;
    const finished = this.recorder.feed(sample, atMs);
    if (finished !== undefined) this.enqueue(finished);
    else if (
      this.recorder.state !== before ||
      (this.recorder.state !== RecorderState.idle &&
        atMs - this.lastProgressMs >= RecorderLimit.progressIntervalMs)
    ) {
      this.lastProgressMs = atMs;
      this.changed();
    }
  }

  aircraft(aircraft: XPlaneAircraft | null): void {
    this.recorder.setAircraft(aircraft);
  }

  /** Simulator messages that end a flight. */
  simEvent(event: string, index: number | undefined): void {
    if (event === SimEventKind.planeCrashed) this.end(FlightEndReason.crashed);
    else if (event === SimEventKind.airportLoaded) this.end(FlightEndReason.aborted);
    else if (
      event === SimEventKind.planeLoaded &&
      (index ?? UserAircraftIndex) === UserAircraftIndex
    ) {
      this.end(FlightEndReason.aborted);
    }
  }

  connectionLost(): void {
    this.end(FlightEndReason.disconnected);
  }

  setEnabled(enabled: boolean): RecorderStatus {
    if (this.enabled !== enabled) {
      if (!enabled) this.end(FlightEndReason.aborted);
      this.enabled = enabled;
      this.options.logger.info({ enabled }, 'recording switched');
      this.changed();
    }
    return this.status();
  }

  /**
   * Chooses the tour being flown; null: none (flights go to the logbook
   * only). A test flight (`testFly`) leaves the tour's progress alone: its
   * results go to the tour's test results, and the logbook is not matched.
   */
  async setActiveTour(tourId: string | null, testFly = false): Promise<RecorderStatus> {
    const test = tourId !== null && testFly;
    if (tourId !== null) {
      const tour = await this.tour(tourId);
      const started = test ? tour : startTour(tour, this.options.now());
      if (started !== tour) await this.options.tours.update(started);
    }
    await this.options.flights.setActiveTour(tourId, test);
    this.activeTourId = tourId;
    this.activeTestFly = test;
    if (tourId !== null && !test) await this.matchLogbook(true);
    this.changed();
    return this.status();
  }

  /** Forgets the author's test results of a tour. */
  async clearTestFlight(tourId: string): Promise<Tour> {
    const tour = await this.tour(tourId);
    const cleared = { ...withoutTestFlight(tour), updatedAt: this.options.now().toISOString() };
    await this.options.tours.update(cleared);
    return cleared;
  }

  /** A leg flown without a recording (section 11, "Completion handling"). */
  async selfReport(tourId: string, legIndex: number): Promise<Tour> {
    const tour = await this.tour(tourId);
    if (tour.legs[legIndex] === undefined) {
      throw new FlightServiceError(FlightServiceErrorCode.noSuchLeg, 'The tour has no such leg.');
    }
    const now = this.options.now();
    const updated = recordLegResult(
      startTour(tour, now),
      selfReportedLeg(tour, legIndex, now),
      now,
    );
    await this.options.tours.update(updated);
    return updated;
  }

  /** Visited airports and the last landing, from X-Plane's logbook and the recorder. */
  /** X-Plane's logbook lines, newest first (the last line of the file is the latest). */
  async logbook(): Promise<{ readonly entries: readonly LogbookEntry[] }> {
    const entries = (await this.readLogbook()).entries;
    return { entries: [...entries].reverse() };
  }

  async pilotHistory(): Promise<PilotHistory> {
    const entries = (await this.readLogbook()).entries;
    const flights = await this.options.flights.list(HistoryFlights);
    return {
      visited: visitedAirports(entries, flights),
      lastLanding: lastLanding(entries, flights),
      logbookFlights: entries.length,
      flown: flownRoutes(entries, flights),
    };
  }

  /** Totals, places and groups from X-Plane's logbook and the recorder, and the routes flown. */
  async statistics(
    airport: (ident: string) => StatisticsAirport | undefined,
  ): Promise<{ statistics: PilotStatistics; flown: [string, string][] }> {
    const entries = (await this.readLogbook()).entries;
    const flights = await this.options.flights.list(StatisticsFlights);
    return {
      statistics: pilotStatistics(entries, flights, airport),
      flown: flownRoutes(entries, flights),
    };
  }

  /** The pilot's history for the badges: logbook lines, recorded flights and their records. */
  async history(): Promise<FlightHistory> {
    const entries = (await this.readLogbook()).entries;
    const flights = await this.options.flights.list(StatisticsFlights);
    return { entries, flights, record: (id) => this.options.flights.get(id) };
  }

  /**
   * Matches the active tour's open legs to X-Plane's logbook (Evidence
   * "matched"). Quiet unless the logbook changed or `always`; returns the
   * tour when its progress changed.
   */
  async matchLogbook(always = false): Promise<Tour | undefined> {
    const read = await this.readLogbook();
    if ((!read.changed && !always) || this.activeTourId === null || this.activeTestFly)
      return undefined;
    const tour = await this.options.tours.get(this.activeTourId);
    if (tour === undefined) return undefined;
    const matched = matchLogbook(tour, read.entries, this.options.now());
    if (matched === tour) return undefined;
    await this.options.tours.update(matched);
    this.options.logger.info(
      { tour: tour.id, legs: matched.progress.completedLegs.length },
      'legs matched to the X-Plane logbook',
    );
    this.options.onTourChanged?.(matched);
    return matched;
  }

  listFlights(limit?: number): Promise<FlightSummary[]> {
    return this.options.flights.list(limit);
  }

  async flight(id: string): Promise<FlightRecord> {
    const flight = await this.options.flights.get(id);
    if (flight === undefined) {
      throw new FlightServiceError(FlightServiceErrorCode.noSuchFlight, 'No such flight.');
    }
    return flight;
  }

  /** The aircraft of the last recorded flight. */
  async lastAircraft(): Promise<XPlaneAircraft | null> {
    if (this.lastFlight === null) return null;
    return (await this.options.flights.get(this.lastFlight.id))?.aircraft ?? null;
  }

  /** Waits until every finished flight is stored (tests, shutdown). */
  settled(): Promise<void> {
    return this.queue;
  }

  private end(reason: FlightEndReason): void {
    const finished = this.recorder.end(reason, this.options.now().getTime());
    if (finished !== undefined) this.enqueue(finished);
    else this.changed();
  }

  private enqueue(flight: FlightRecord): void {
    this.queue = this.queue
      .then(() => this.complete(flight))
      .catch((error: unknown) =>
        this.options.logger.error({ error, flight: flight.id }, 'could not store a flight'),
      );
    this.changed();
  }

  private async complete(recorded: FlightRecord): Promise<void> {
    const tour =
      this.activeTourId === null ? undefined : await this.options.tours.get(this.activeTourId);
    // The tour's own stops name places too: a strip may be missing from the database.
    const airports = [...(tour?.stops ?? []), ...this.options.airports()];
    const name = (place: FlightPlace): FlightPlace => {
      const airport = nearestAirport(place, airports);
      return { ...place, ident: airport?.ident ?? null, name: airport?.name ?? null };
    };
    let flight: FlightRecord = {
      ...recorded,
      departure: name(recorded.departure),
      arrival: recorded.arrival === null ? null : name(recorded.arrival),
    };

    // A test flight is judged as if nothing were flown yet, in any order.
    const test = this.activeTestFly;
    const judged = tour === undefined ? undefined : test ? testFlyView(tour) : tour;
    const legIndex = judged === undefined ? undefined : matchLeg(flight, judged);
    if (tour !== undefined && judged !== undefined && legIndex !== undefined) {
      const validation = validateLeg(flight, judged, legIndex);
      flight = { ...flight, validation };
      const now = this.options.now();
      const result = legProgressOf(validation, flight.id, flight.endedAt);
      await this.options.tours.update(
        test
          ? { ...recordTestResult(tour, result, now), updatedAt: now.toISOString() }
          : recordLegResult(tour, result, now),
      );
    }
    await this.options.flights.save(flight);
    this.lastFlight = summarizeFlight(flight);
    this.options.logger.info(
      {
        flight: flight.id,
        endReason: flight.endReason,
        departure: flight.departure.ident,
        arrival: flight.arrival?.ident,
        leg: flight.validation === null ? null : flight.validation.legIndex + 1,
        outcome: flight.validation?.outcome,
      },
      'flight recorded',
    );
    this.changed();
  }

  private async readLogbook(): Promise<{ entries: readonly LogbookEntry[]; changed: boolean }> {
    if (this.options.logbook === undefined) return { entries: [], changed: false };
    try {
      return await this.options.logbook();
    } catch (error) {
      this.options.logger.warn({ err: error }, 'the X-Plane logbook could not be read');
      return { entries: [], changed: false };
    }
  }

  private async tour(id: string): Promise<Tour> {
    const tour = await this.options.tours.get(id);
    if (tour === undefined) {
      throw new FlightServiceError(FlightServiceErrorCode.noSuchTour, 'No such tour.');
    }
    return tour;
  }

  private changed(): void {
    this.options.onChanged(this.status());
  }
}
