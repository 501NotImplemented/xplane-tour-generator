/**
 * The automatic flight recorder (plan, section 11, "Flight Recorder").
 *
 * Fed with every telemetry sample (5 Hz) and the wall-clock time it
 * arrived, it follows the flight without anyone pressing "Start":
 *
 *   idle ──(moving ≥ 3 kt for 2 s)──▶ taxi-out ──(off the ground 2 s)──▶ airborne
 *     ▲                                  │                                  │
 *     └──(parked 10 min, no takeoff)─────┘                       (on the ground)
 *                                                                           ▼
 *   finished ◀──(below 2 kt for 3 s)── landing-roll ──(off the ground 2 s: touch-and-go)──▶ airborne
 *
 * A flight first seen in the air starts airborne and is marked so (it has
 * no departure). A crash, a newly loaded aircraft or airport, switching
 * recording off, or losing X-Plane ends the flight early (`end`).
 *
 * Along the way it notes what validation needs to know: pauses, time
 * acceleration, replay (whose samples are not recorded), and teleports:
 * position jumps longer than the aircraft could have flown since the
 * previous sample. A jump while paused shows up right after the pause.
 *
 * Pure: no clock, no files. The same samples always give the same flight,
 * so recorded telemetry streams can be replayed in tests.
 */
import type { XPlaneAircraft } from '../api.constants';
import { greatCircleDistanceNm } from '../geo/great-circle';
import { metersPerSecondToKnots, metersToFeet } from '../units.constants';
import {
  FailedValue,
  FailureFields,
  FlightEndReason,
  FlightEventKind,
  FlightFormat,
  RecorderLimit,
  RecorderState,
  TrackPrecision,
  type FailureSystem,
} from './flight.constants';
import type {
  FlightEvent,
  FlightRecord,
  FlightSample,
  FlightSampleWithFailures,
  TrackPoint,
} from './flight-types';

const MsPerSecond = 1000;
const SecondsPerHour = 3600;
const SecondsPerMinute = 60;
const NormalRate = 1;
const DegreesPerHalfTurn = 180;
const DegreesToRadians = Math.PI / DegreesPerHalfTurn;
const GDecimals = 2;
const WeatherDecimals = 1;

type Mutable<T> = { -readonly [K in keyof T]: T[K] };
const FailureList = Object.entries(FailureFields).flatMap(([system, fields]) =>
  fields.map((field, slot) => ({
    field,
    system: system as FailureSystem,
    engine: field.includes('Engine') ? slot : undefined,
  })),
);
const OnGround = 1;
const InAir = 0;

interface Interval {
  readonly kind: FlightEventKind;
  readonly startMs: number;
  rate: number;
}

interface Building {
  readonly startMs: number;
  readonly startedAirborne: boolean;
  readonly aircraft: XPlaneAircraft | null;
  readonly departure: { readonly latitude: number; readonly longitude: number };
  readonly points: TrackPoint[];
  readonly events: FlightEvent[];
  takeoffs: number;
  touchdowns: number;
  airborneMs: number;
  distanceNm: number;
  maxAltitudeFeet: number;
  lastPointMs: number;
  /** Failure fields already noted in this flight. */
  readonly failed: Set<string>;
}

export interface RecorderOptions {
  readonly newId: () => string;
  /** Application and version, stored with each flight. */
  readonly application: string;
}

export interface CurrentFlight {
  readonly startedAt: string;
  readonly airborneSeconds: number;
  readonly distanceNm: number;
  readonly departure: { readonly latitude: number; readonly longitude: number } | null;
}

const round = (value: number, decimals: number): number => Number(value.toFixed(decimals));
const sinceStart = (flight: Building, atMs: number): number =>
  round((atMs - flight.startMs) / MsPerSecond, TrackPrecision.seconds);

export class FlightRecorder {
  private stateValue: RecorderState = RecorderState.idle;
  private flight: Building | undefined;
  private aircraft: XPlaneAircraft | null = null;
  private last: { sample: FlightSample; atMs: number } | undefined;
  private readonly open = new Map<FlightEventKind, Interval>();
  /** The last touchdown, while its highest G is still looked for. */
  private landing: { event: Mutable<FlightEvent>; untilMs: number } | undefined;
  /** When each pending condition began (taxi start, liftoff, stop, parked). */
  private since: {
    moving?: number | undefined;
    offGround?: number | undefined;
    stopped?: number | undefined;
    parked?: number | undefined;
  } = {};

  constructor(private readonly options: RecorderOptions) {}

  get state(): RecorderState {
    return this.stateValue;
  }

  /** The user's aircraft; a flight keeps the one it started with. */
  setAircraft(aircraft: XPlaneAircraft | null): void {
    this.aircraft = aircraft;
  }

  current(): CurrentFlight | null {
    const flight = this.flight;
    if (flight === undefined) return null;
    return {
      startedAt: new Date(flight.startMs).toISOString(),
      airborneSeconds: Math.round(flight.airborneMs / MsPerSecond),
      distanceNm: flight.distanceNm,
      departure: flight.startedAirborne ? null : flight.departure,
    };
  }

  /** One sample; returns the flight when this sample finished it. */
  feed(sample: FlightSampleWithFailures, atMs: number): FlightRecord | undefined {
    if (sample.inReplay === OnGround) {
      // Replay shows an old part of the flight: not recorded, only noted,
      // and the next live sample is not compared with a replayed position.
      this.closeInterval(FlightEventKind.timeAcceleration, atMs);
      this.openInterval(FlightEventKind.replay, atMs, NormalRate);
      this.last = undefined;
      return undefined;
    }
    this.closeInterval(FlightEventKind.replay, atMs);

    if (sample.paused === OnGround) {
      this.openInterval(FlightEventKind.pause, atMs, NormalRate);
      // The clock moves on, the aircraft does not: a jump while paused is
      // judged as if it happened in one sample.
      if (this.last !== undefined) this.last = { sample: this.last.sample, atMs };
      return undefined;
    }
    this.closeInterval(FlightEventKind.pause, atMs);

    const rate = Math.max(sample.simSpeed, sample.groundSpeedMultiplier);
    if (rate > NormalRate) this.openInterval(FlightEventKind.timeAcceleration, atMs, rate);
    else this.closeInterval(FlightEventKind.timeAcceleration, atMs);

    this.measure(sample, atMs, rate);
    this.noteFailures(sample, atMs);
    this.noteLandingG(sample, atMs);
    const before = this.stateValue;
    const finished = this.step(sample, atMs);
    if (finished === undefined) this.recordPoint(sample, atMs, before !== this.stateValue);
    this.last = { sample, atMs };
    return finished;
  }

  /**
   * Ends the flight early. A taxi that never took off is dropped, unless it
   * ended in a crash.
   */
  end(reason: FlightEndReason, atMs: number): FlightRecord | undefined {
    const flight = this.flight;
    if (flight === undefined) return undefined;
    const tookOff = flight.takeoffs > 0 || flight.startedAirborne;
    if (!tookOff && reason !== FlightEndReason.crashed) {
      this.reset();
      return undefined;
    }
    return this.finish(reason, atMs, this.last?.sample);
  }

  /** Teleport test and distance flown, between the previous sample and this one. */
  private measure(sample: FlightSample, atMs: number, rate: number): void {
    const flight = this.flight;
    const last = this.last;
    if (flight === undefined || last === undefined) return;
    const seconds = (atMs - last.atMs) / MsPerSecond;
    const jumpNm = greatCircleDistanceNm(last.sample, sample);
    if (seconds <= RecorderLimit.teleportMaxGapSeconds) {
      const knots = Math.max(
        metersPerSecondToKnots(last.sample.groundSpeedMetersPerSecond),
        metersPerSecondToKnots(sample.groundSpeedMetersPerSecond),
        sample.indicatedAirspeedKnots,
        RecorderLimit.teleportMinimumKnots,
      );
      const possibleNm = (knots * Math.max(rate, NormalRate) * seconds) / SecondsPerHour;
      if (jumpNm > possibleNm * RecorderLimit.teleportFactor + RecorderLimit.teleportMarginNm) {
        flight.events.push({
          kind: FlightEventKind.teleport,
          at: sinceStart(flight, atMs),
          distanceNm: round(jumpNm, 1),
          latitude: round(sample.latitude, TrackPrecision.coordinate),
          longitude: round(sample.longitude, TrackPrecision.coordinate),
        });
        return;
      }
    }
    flight.distanceNm += jumpNm;
    if (this.stateValue === RecorderState.airborne) flight.airborneMs += atMs - last.atMs;
  }

  private step(sample: FlightSample, atMs: number): FlightRecord | undefined {
    const onGround = sample.onGroundAny === OnGround;
    const knots = metersPerSecondToKnots(sample.groundSpeedMetersPerSecond);
    const held = (start: number | undefined, seconds: number): boolean =>
      start !== undefined && atMs - start >= seconds * MsPerSecond;

    switch (this.stateValue) {
      case RecorderState.idle:
        if (!onGround) {
          this.begin(sample, atMs, true);
          this.stateValue = RecorderState.airborne;
          return undefined;
        }
        if (knots < RecorderLimit.taxiStartKnots) {
          this.since.moving = undefined;
          return undefined;
        }
        this.since.moving ??= atMs;
        if (held(this.since.moving, RecorderLimit.taxiStartSeconds)) {
          this.begin(sample, this.since.moving, false);
          this.stateValue = RecorderState.taxiOut;
        }
        return undefined;

      case RecorderState.taxiOut:
        if (!onGround) {
          this.since.parked = undefined;
          this.since.offGround ??= atMs;
          if (held(this.since.offGround, RecorderLimit.liftoffSeconds)) this.takeOff(sample);
          return undefined;
        }
        this.since.offGround = undefined;
        if (knots >= RecorderLimit.stoppedKnots) {
          this.since.parked = undefined;
          return undefined;
        }
        this.since.parked ??= atMs;
        if (held(this.since.parked, RecorderLimit.abandonTaxiSeconds)) this.reset();
        return undefined;

      case RecorderState.airborne:
        if (onGround) {
          const flight = this.flight as Building;
          flight.touchdowns += 1;
          const sink = this.sinkRateFpm(sample, atMs);
          const event: Mutable<FlightEvent> = {
            kind: FlightEventKind.touchdown,
            at: sinceStart(flight, atMs),
            ...(sink === undefined ? {} : { sinkRateFpm: sink }),
            ...touchdownConditions(sample, flight.aircraft),
            latitude: round(sample.latitude, TrackPrecision.coordinate),
            longitude: round(sample.longitude, TrackPrecision.coordinate),
          };
          flight.events.push(event);
          this.landing = {
            event,
            untilMs: atMs + RecorderLimit.touchdownGSeconds * MsPerSecond,
          };
          this.since = {};
          this.stateValue = RecorderState.landingRoll;
        }
        return undefined;

      case RecorderState.landingRoll:
        if (!onGround) {
          this.since.stopped = undefined;
          this.since.offGround ??= atMs;
          if (held(this.since.offGround, RecorderLimit.liftoffSeconds)) this.takeOff(sample);
          return undefined;
        }
        this.since.offGround = undefined;
        if (knots >= RecorderLimit.stoppedKnots) {
          this.since.stopped = undefined;
          return undefined;
        }
        this.since.stopped ??= atMs;
        if (held(this.since.stopped, RecorderLimit.fullStopSeconds)) {
          this.recordPoint(sample, atMs, true);
          return this.finish(FlightEndReason.fullStop, atMs, sample);
        }
        return undefined;
    }
  }

  /** Between the previous sample and this one, feet per minute; positive: descending. */
  private sinkRateFpm(sample: FlightSample, atMs: number): number | undefined {
    const last = this.last;
    // The variometer just before the wheels touched, when the plugin sends it.
    const indicated = last?.sample.verticalSpeedFeetPerMinute;
    if (indicated !== undefined) return Math.round(-indicated);
    if (last === undefined || atMs <= last.atMs) return undefined;
    const minutes = (atMs - last.atMs) / MsPerSecond / SecondsPerMinute;
    return Math.round(metersToFeet(last.sample.elevationMeters - sample.elevationMeters) / minutes);
  }

  private begin(sample: FlightSample, atMs: number, airborne: boolean): void {
    this.flight = {
      startMs: atMs,
      startedAirborne: airborne,
      aircraft: this.aircraft,
      departure: { latitude: sample.latitude, longitude: sample.longitude },
      points: [],
      events: [],
      takeoffs: 0,
      touchdowns: 0,
      airborneMs: 0,
      distanceNm: 0,
      maxAltitudeFeet: 0,
      lastPointMs: Number.NEGATIVE_INFINITY,
      failed: new Set(),
    };
    this.since = {};
  }

  private takeOff(sample: FlightSample): void {
    const flight = this.flight as Building;
    flight.takeoffs += 1;
    flight.events.push({
      kind: FlightEventKind.takeoff,
      at: sinceStart(flight, this.since.offGround ?? flight.startMs),
      ...sunAndTemperature(sample),
    });
    this.since = {};
    this.stateValue = RecorderState.airborne;
  }

  private recordPoint(sample: FlightSample, atMs: number, force: boolean): void {
    const flight = this.flight;
    if (flight === undefined) return;
    const altitudeFeet = Math.round(metersToFeet(sample.elevationMeters));
    flight.maxAltitudeFeet = Math.max(flight.maxAltitudeFeet, altitudeFeet);
    const due = atMs - flight.lastPointMs >= RecorderLimit.trackIntervalSeconds * MsPerSecond;
    if (!(due || force) || flight.points.length >= RecorderLimit.maxTrackPoints) return;
    flight.lastPointMs = atMs;
    flight.points.push([
      sinceStart(flight, atMs),
      round(sample.latitude, TrackPrecision.coordinate),
      round(sample.longitude, TrackPrecision.coordinate),
      altitudeFeet,
      Math.round(metersPerSecondToKnots(sample.groundSpeedMetersPerSecond)),
      Math.round(sample.trueHeadingDegrees),
      sample.onGroundAny === OnGround ? OnGround : InAir,
      Math.round(sample.indicatedAirspeedKnots),
    ]);
  }

  /** X-Plane's failures that began during the flight, each once. */
  private noteFailures(sample: FlightSampleWithFailures, atMs: number): void {
    const flight = this.flight;
    if (flight === undefined) return;
    for (const failure of FailureList) {
      if (sample[failure.field] !== FailedValue || flight.failed.has(failure.field)) continue;
      flight.failed.add(failure.field);
      flight.events.push({
        kind: FlightEventKind.failure,
        at: sinceStart(flight, atMs),
        system: failure.system,
        ...(failure.engine === undefined ? {} : { engine: failure.engine }),
        airborne: this.stateValue === RecorderState.airborne,
      });
    }
  }

  /** The highest G of the last touchdown, in the seconds after it. */
  private noteLandingG(sample: FlightSample, atMs: number): void {
    const landing = this.landing;
    if (landing === undefined || sample.verticalG === undefined) return;
    if (atMs > landing.untilMs) {
      this.landing = undefined;
      return;
    }
    landing.event.gForce = round(Math.max(landing.event.gForce ?? 0, sample.verticalG), GDecimals);
  }

  private openInterval(kind: FlightEventKind, atMs: number, rate: number): void {
    if (this.flight === undefined) return;
    const open = this.open.get(kind);
    if (open === undefined) this.open.set(kind, { kind, startMs: atMs, rate });
    else open.rate = Math.max(open.rate, rate);
  }

  private closeInterval(kind: FlightEventKind, atMs: number): void {
    const open = this.open.get(kind);
    const flight = this.flight;
    if (open === undefined) return;
    this.open.delete(kind);
    if (flight === undefined) return;
    flight.events.push({
      kind,
      at: sinceStart(flight, open.startMs),
      seconds: round((atMs - open.startMs) / MsPerSecond, TrackPrecision.seconds),
      ...(kind === FlightEventKind.timeAcceleration ? { rate: open.rate } : {}),
    });
  }

  /**
   * The flight so far as a record, for checking the rules while it is flown
   * (the companion); nothing changes. Null when no flight is being recorded.
   * Its end reason is only a placeholder: the flight has not ended.
   */
  snapshot(atMs: number): FlightRecord | null {
    if (this.flight === undefined) return null;
    const record = this.record('live', FlightEndReason.aborted, atMs, null, this.flight);
    // Its own copy of the track: the recorder goes on adding to its array.
    return { ...record, track: [...record.track] };
  }

  /** `position`: the latest live sample, where a landed flight ended. */
  private finish(
    reason: FlightEndReason,
    atMs: number,
    position: FlightSample | undefined,
  ): FlightRecord {
    for (const kind of [...this.open.keys()]) this.closeInterval(kind, atMs);
    const flight = this.flight as Building;
    const landed =
      this.stateValue === RecorderState.landingRoll ||
      (reason === FlightEndReason.crashed && position?.onGroundAny === OnGround);
    const arrival = landed && position !== undefined ? position : null;
    const record = this.record(this.options.newId(), reason, atMs, arrival, flight);
    this.reset();
    return record;
  }

  private record(
    id: string,
    reason: FlightEndReason,
    atMs: number,
    arrival: FlightSample | null,
    flight: Building,
  ): FlightRecord {
    return {
      format: FlightFormat.name,
      formatVersion: FlightFormat.version,
      id,
      startedAt: new Date(flight.startMs).toISOString(),
      endedAt: new Date(atMs).toISOString(),
      endReason: reason,
      startedAirborne: flight.startedAirborne,
      aircraft: flight.aircraft,
      departure: {
        latitude: round(flight.departure.latitude, TrackPrecision.coordinate),
        longitude: round(flight.departure.longitude, TrackPrecision.coordinate),
        ident: null,
        name: null,
      },
      arrival:
        arrival === null
          ? null
          : {
              latitude: round(arrival.latitude, TrackPrecision.coordinate),
              longitude: round(arrival.longitude, TrackPrecision.coordinate),
              ident: null,
              name: null,
            },
      takeoffs: flight.takeoffs,
      touchdowns: flight.touchdowns,
      airborneSeconds: Math.round(flight.airborneMs / MsPerSecond),
      distanceNm: round(flight.distanceNm, 1),
      maxAltitudeFeet: flight.maxAltitudeFeet,
      events: [...flight.events].sort((a, b) => a.at - b.at),
      track: flight.points,
      validation: null,
      application: this.options.application,
    };
  }

  private reset(): void {
    this.flight = undefined;
    this.landing = undefined;
    this.open.clear();
    this.since = {};
    this.stateValue = RecorderState.idle;
  }
}

/** The sun's height and the air temperature, when the plugin sends them. */
function sunAndTemperature(
  sample: FlightSample,
): Pick<FlightEvent, 'sunPitchDegrees' | 'temperatureC'> {
  return {
    ...(sample.sunPitchDegrees === undefined
      ? {}
      : { sunPitchDegrees: round(sample.sunPitchDegrees, WeatherDecimals) }),
    ...(sample.temperatureCelsius === undefined
      ? {}
      : { temperatureC: round(sample.temperatureCelsius, WeatherDecimals) }),
  };
}

/** The wind, the weather, the sun and the gear as the wheels touch. */
function touchdownConditions(
  sample: FlightSample,
  aircraft: XPlaneAircraft | null,
): Partial<FlightEvent> {
  const conditions: Mutable<Partial<FlightEvent>> = { ...sunAndTemperature(sample) };
  if (sample.windDirectionDegrees !== undefined && sample.windSpeedMetersPerSecond !== undefined) {
    const knots = metersPerSecondToKnots(sample.windSpeedMetersPerSecond);
    const angle = (sample.windDirectionDegrees - sample.trueHeadingDegrees) * DegreesToRadians;
    conditions.crosswindKnots = round(Math.abs(knots * Math.sin(angle)), WeatherDecimals);
    conditions.headwindKnots = round(knots * Math.cos(angle), WeatherDecimals);
  }
  if (sample.visibilityStatuteMiles !== undefined)
    conditions.visibilitySm = round(sample.visibilityStatuteMiles, WeatherDecimals);
  if (sample.precipitationRatio !== undefined)
    conditions.precipitation = round(sample.precipitationRatio, GDecimals);
  if (aircraft?.retractableGear === true && sample.gearHandleDown !== undefined)
    conditions.gearDown = sample.gearHandleDown === 1;
  return conditions;
}
