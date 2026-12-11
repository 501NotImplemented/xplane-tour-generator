/**
 * What the badges need to know about one flight, read once from its record
 * (or a logbook line) and kept small: the badges are worked out again from
 * these on every look, so a flight's track is read only the first time.
 *
 * A recorded flight with a teleport (slew, map move) or a replay earns no
 * badge at all (decided 2026-12-10): it gives no facts. Time acceleration
 * only spoils the landing badges of part 2. A logbook line has no track:
 * the badges that need one ignore it.
 */
import { greatCircleDistanceNm } from '../geo/great-circle';
import {
  FlightEndReason,
  FlightEventKind,
  TrackPointField,
  type FailureSystem,
} from '../flight/flight.constants';
import type { FlightEvent, FlightRecord } from '../flight/flight-types';
import type { LogbookEntry } from '../flight/xplane-logbook';
import {
  BadgeEvidence,
  BadgeLimit,
  BermudaTriangle,
  GlobeLine,
  HiddenPlaces,
  type HiddenPlace,
} from './badge.constants';

export interface FlightFacts {
  /** The recorded flight's id; null for a logbook line. */
  readonly id: string | null;
  readonly evidence: typeof BadgeEvidence.track | typeof BadgeEvidence.logbook;
  /** When it started, ISO; a logbook line's day at midnight UTC. */
  readonly at: string;
  /** The real-world day in the pilot's time zone, "2026-12-24"; null for a logbook line (it has the sim's date). */
  readonly localDay: string | null;
  /** 0 Sunday … 6 Saturday, of `localDay`. */
  readonly weekday: number | null;
  readonly from: string;
  /** Where it landed; null when it did not. */
  readonly to: string | null;
  readonly landings: number;
  /** Touchdowns in the flight, touch-and-goes included. */
  readonly touchdowns: number;
  readonly hours: number;
  readonly distanceNm: number;
  /** ICAO type designator of a recorded flight's aircraft; null when unknown. */
  readonly aircraftIcao: string | null;
  readonly crashed: boolean;
  /** A crash this many seconds after the last take-off; null without one. */
  readonly crashAfterTakeoffSeconds: number | null;
  readonly lines: readonly GlobeLine[];
  /** Hidden places the track passed (`HiddenPlaces` ids, "bermuda", "north-pole", "south-pole"). */
  readonly places: readonly string[];
  // Since the recorder's badge telemetry (absent from older flights and logbook lines).
  /** Each landing (touch-and-goes too; none when time was accelerated). */
  readonly landingDetails?: readonly LandingFacts[];
  /** The air on the ground at take-offs and landings, °C. */
  readonly groundTemperaturesC?: readonly number[];
  /** X-Plane's systems that failed in the air. */
  readonly failedInAir?: readonly FailureSystem[];
  /** Different engines that failed in the air. */
  readonly enginesFailed?: number;
  /** The aircraft's engines; null when the plugin did not say. */
  readonly engines?: number | null;
  /** Stopped after landing, with no crash. */
  readonly fullStop?: boolean;
  /** …and no airport within 3 NM. */
  readonly offField?: boolean;
}

/** One landing: from its first touchdown to the next take-off or the stop. */
export interface LandingFacts {
  readonly sinkRateFpm: number | null;
  readonly crosswindKnots: number | null;
  /** The sun below civil twilight; null when unknown. */
  readonly night: boolean | null;
  readonly visibilitySm: number | null;
  readonly precipitation: number | null;
  /** The most G in the 2 s after touchdown; absent or null: not known. */
  readonly gForce?: number | null | undefined;
  /** Touched again after leaving the ground for a moment. */
  readonly bounces: number;
  /** The gear handle was up (aircraft whose gear retracts). */
  readonly gearUp: boolean;
}

const SecondsPerHour = 3600;
const MillisecondsPerSecond = 1000;
const IsoDayLength = 'YYYY-MM-DD'.length;
const HemisphereDegrees = 90;
const DecimalsOfHours = 1000;

const ident = (text: string | null | undefined): string => (text ?? '').trim().toUpperCase();

/** The day and weekday at `iso` in a time zone (the pilot's by default). */
export function localDayOf(
  iso: string,
  timeZone?: string,
): { readonly day: string; readonly weekday: number } {
  const date = new Date(iso);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const part = (type: string): string => parts.find((item) => item.type === type)?.value ?? '';
  const day = `${part('year')}-${part('month')}-${part('day')}`;
  // The weekday of the local calendar day, not of the UTC instant.
  const weekday = new Date(`${day}T12:00:00Z`).getUTCDay();
  return { day, weekday };
}

function inTriangle(
  latitude: number,
  longitude: number,
  [a, b, c]: readonly (readonly [number, number])[],
): boolean {
  if (a === undefined || b === undefined || c === undefined) return false;
  const side = (p: readonly [number, number], q: readonly [number, number]): number =>
    (q[1] - p[1]) * (latitude - p[0]) - (q[0] - p[0]) * (longitude - p[1]);
  const ab = side(a, b);
  const bc = side(b, c);
  const ca = side(c, a);
  return (ab >= 0 && bc >= 0 && ca >= 0) || (ab <= 0 && bc <= 0 && ca <= 0);
}

function nearPlace(
  place: HiddenPlace,
  latitude: number,
  longitude: number,
  altitude: number,
): boolean {
  if (place.minAltitudeFeet !== undefined && altitude < place.minAltitudeFeet) return false;
  if (place.maxAltitudeFeet !== undefined && altitude > place.maxAltitudeFeet) return false;
  return greatCircleDistanceNm({ latitude, longitude }, place) <= place.radiusNm;
}

/** Lines crossed between two positions next to each other in a track. */
function crossed(
  [lat1, lon1]: readonly [number, number],
  [lat2, lon2]: readonly [number, number],
): GlobeLine[] {
  const lines: GlobeLine[] = [];
  if (Math.sign(lat1) !== Math.sign(lat2) && lat1 !== 0) lines.push(GlobeLine.equator);
  if (Math.sign(lon1) !== Math.sign(lon2) && lon1 !== 0) {
    // Near 0° it is the meridian; near 180° the date line (the sign flips there too).
    lines.push(
      Math.abs(lon1) < HemisphereDegrees && Math.abs(lon2) < HemisphereDegrees
        ? GlobeLine.primeMeridian
        : GlobeLine.dateLine,
    );
  }
  const circle = BadgeLimit.polarCircleLatitude;
  if (lat1 < circle !== lat2 < circle) lines.push(GlobeLine.arcticCircle);
  if (lat1 > -circle !== lat2 > -circle) lines.push(GlobeLine.antarcticCircle);
  return lines;
}

/** The facts of a recorded flight; undefined when it may earn nothing (teleport, replay). */
export function factsOfFlight(record: FlightRecord, timeZone?: string): FlightFacts | undefined {
  const spoiled = record.events.some(
    (event) => event.kind === FlightEventKind.teleport || event.kind === FlightEventKind.replay,
  );
  if (spoiled) return undefined;
  const lines = new Set<GlobeLine>();
  const places = new Set<string>();
  let previous: readonly [number, number] | undefined;
  for (const point of record.track) {
    const latitude = point[TrackPointField.latitude];
    const longitude = point[TrackPointField.longitude];
    const altitude = point[TrackPointField.altitudeFeet];
    const here = [latitude, longitude] as const;
    if (previous !== undefined) for (const line of crossed(previous, here)) lines.add(line);
    previous = here;
    // Positions on the ground count too: taxiing past Area 51 is still a visit.
    for (const place of HiddenPlaces) {
      if (!places.has(place.id) && nearPlace(place, latitude, longitude, altitude))
        places.add(place.id);
    }
    if (inTriangle(latitude, longitude, BermudaTriangle)) places.add('bermuda');
    if (latitude >= BadgeLimit.poleLatitude) places.add('north-pole');
    if (latitude <= -BadgeLimit.poleLatitude) places.add('south-pole');
  }
  const lastTakeoff = record.events
    .filter((event) => event.kind === FlightEventKind.takeoff)
    .map((event) => event.at)
    .pop();
  const crashed = record.endReason === FlightEndReason.crashed;
  const endSeconds =
    (Date.parse(record.endedAt) - Date.parse(record.startedAt)) / MillisecondsPerSecond;
  const { day, weekday } = localDayOf(record.startedAt, timeZone);
  const landed = record.arrival !== null && !crashed;
  return {
    id: record.id,
    evidence: BadgeEvidence.track,
    at: record.startedAt,
    localDay: day,
    weekday,
    from: ident(record.departure.ident),
    to: landed ? ident(record.arrival?.ident) || null : null,
    landings: landed ? 1 : 0,
    touchdowns: record.touchdowns,
    hours:
      Math.round((record.airborneSeconds / SecondsPerHour) * DecimalsOfHours) / DecimalsOfHours,
    distanceNm: record.distanceNm,
    aircraftIcao: ident(record.aircraft?.icao) || null,
    crashed,
    crashAfterTakeoffSeconds:
      crashed && lastTakeoff !== undefined && Number.isFinite(endSeconds)
        ? Math.max(0, endSeconds - lastTakeoff)
        : null,
    lines: [...lines],
    places: [...places],
    ...recorderFacts(record),
  };
}

/** The landings of a flight: touchdowns with the bounces that followed. */
export function landingsOf(events: readonly FlightEvent[]): LandingFacts[] {
  const landings: LandingFacts[] = [];
  let open: { first: FlightEvent; bounces: number; last: number } | undefined;
  let leftAt: number | undefined;
  const close = () => {
    if (open === undefined) return;
    const { first, bounces } = open;
    landings.push({
      sinkRateFpm: first.sinkRateFpm ?? null,
      gForce: first.gForce ?? null,
      crosswindKnots: first.crosswindKnots ?? null,
      night:
        first.sunPitchDegrees === undefined
          ? null
          : first.sunPitchDegrees <= BadgeLimit.nightSunDegrees,
      visibilitySm: first.visibilitySm ?? null,
      precipitation: first.precipitation ?? null,
      bounces,
      gearUp: first.gearDown === false,
    });
    open = undefined;
  };
  for (const event of events) {
    if (event.kind === FlightEventKind.takeoff) leftAt = event.at;
    if (event.kind !== FlightEventKind.touchdown) continue;
    // Off the ground for a moment and down again: the same landing, bounced.
    const bounced =
      open !== undefined &&
      leftAt !== undefined &&
      leftAt - open.last <= BadgeLimit.bounceSeconds &&
      event.at - leftAt <= BadgeLimit.bounceSeconds;
    if (bounced && open !== undefined) {
      open.bounces += 1;
      open.last = event.at;
      continue;
    }
    close();
    open = { first: event, bounces: 0, last: event.at };
  }
  close();
  return landings;
}

/** What the badge telemetry adds: landings, temperatures, failures. */
function recorderFacts(record: FlightRecord): Partial<FlightFacts> {
  const events = record.events;
  const accelerated = events.some((event) => event.kind === FlightEventKind.timeAcceleration);
  const failures = events.filter(
    (event) => event.kind === FlightEventKind.failure && event.airborne === true,
  );
  const temperatures = events
    .filter(
      (event) =>
        (event.kind === FlightEventKind.takeoff || event.kind === FlightEventKind.touchdown) &&
        event.temperatureC !== undefined,
    )
    .map((event) => event.temperatureC as number);
  const fullStop = record.endReason === FlightEndReason.fullStop && record.arrival !== null;
  return {
    landingDetails: accelerated ? [] : landingsOf(events),
    groundTemperaturesC: temperatures,
    failedInAir: [
      ...new Set(failures.flatMap((event) => (event.system === undefined ? [] : [event.system]))),
    ],
    enginesFailed: new Set(
      failures.flatMap((event) => (event.engine === undefined ? [] : [event.engine])),
    ).size,
    engines: record.aircraft?.engines ?? null,
    fullStop,
    offField: fullStop && record.arrival?.ident === null,
  };
}

/** The facts of a logbook line: airports, landings, hours; no track, no real date. */
export function factsOfLogbook(entry: LogbookEntry, distanceNm: number): FlightFacts {
  const to = ident(entry.to);
  return {
    id: null,
    evidence: BadgeEvidence.logbook,
    at: `${entry.date.slice(0, IsoDayLength)}T00:00:00.000Z`,
    localDay: null,
    weekday: null,
    from: ident(entry.from),
    to: entry.landings > 0 && to !== '' ? to : null,
    landings: entry.landings,
    touchdowns: entry.landings,
    hours: entry.hours,
    distanceNm,
    aircraftIcao: null,
    crashed: false,
    crashAfterTakeoffSeconds: null,
    lines: [],
    places: [],
  };
}
