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
  legProgressOf,
  matchLeg,
  recordLegResult,
  selfReportedLeg,
  startTour,
  validateLeg,
  type FlightPlace,
  type FlightRecord,
  type FlightSample,
  type FlightSummary,
  type RecorderStatus,
  type Tour,
  type XPlaneAircraft,
} from '@xtour/core';
import { summarizeFlight, type FlightLibrary } from '@xtour/api';
import { SimEventKind } from '@xtour/xplane';
import type { Logger } from '../logging';

/** Degrees of latitude per NM: a cheap box before the exact distance. */
const NmPerDegree = 60;
const DegreesPerNm = 1 / NmPerDegree;
/** The current flight's distance is shown to a tenth of a NM. */
const DistanceTenths = 10;
const UserAircraftIndex = 0;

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
  private lastFlight: FlightSummary | null = null;
  private queue: Promise<void> = Promise.resolve();
  /** When the UI last heard about the flight under way. */
  private lastProgressMs = 0;

  constructor(private readonly options: FlightServiceOptions) {
    this.recorder = new FlightRecorder({
      newId: options.newId,
      application: options.application,
    });
  }

  /** Reads the active tour and the last flight. */
  async load(): Promise<void> {
    this.activeTourId = await this.options.flights.activeTour();
    this.lastFlight = (await this.options.flights.list(1))[0] ?? null;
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

  telemetry(sample: FlightSample): void {
    if (!this.enabled) return;
    const before = this.recorder.state;
    const atMs = this.options.now().getTime();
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

  /** Chooses the tour being flown; null: none (flights go to the logbook only). */
  async setActiveTour(tourId: string | null): Promise<RecorderStatus> {
    if (tourId !== null) {
      const tour = await this.tour(tourId);
      const started = startTour(tour, this.options.now());
      if (started !== tour) await this.options.tours.update(started);
    }
    await this.options.flights.setActiveTour(tourId);
    this.activeTourId = tourId;
    this.changed();
    return this.status();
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

    const legIndex = tour === undefined ? undefined : matchLeg(flight, tour);
    if (tour !== undefined && legIndex !== undefined) {
      const validation = validateLeg(flight, tour, legIndex);
      flight = { ...flight, validation };
      const now = this.options.now();
      await this.options.tours.update(
        recordLegResult(tour, legProgressOf(validation, flight.id, flight.endedAt), now),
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
