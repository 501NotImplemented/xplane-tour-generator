/**
 * The extended tour and leg rules (plan, section 13, "Tour rules"; Phase 3).
 * Each is checked only when the tour or the leg sets it, and a broken rule
 * names the part of the track that broke it, so the flight view can show
 * it on the map.
 *
 * - altitude band: the cruise (track farther than `cruiseExcludeNm` from
 *   the leg's airports) stays within the band;
 * - speed limit: indicated airspeed below a level (flights recorded before
 *   Phase 3 carry no airspeed: not verifiable);
 * - departure window: the takeoff falls in it (UTC times of day, "06:00",
 *   or ISO 8601 instants);
 * - time limit: takeoff to the last touchdown;
 * - touchdown rate: the sink rate at the last touchdown;
 * - waypoints: the track passes each within its radius;
 * - touch and go: a touchdown, not the last one, near each such airport;
 * - low pass: in the air, low over each such airport (no elevation stored:
 *   not verifiable);
 * - validity, allowed aircraft: of the tour;
 * - customs: a border leg left from and landed at an airport of entry (the
 *   landing: the destination or the alternate the flight ended at);
 * - route string and flight rules: shown, not verifiable from a track.
 *
 * Honest and explainable, not cheat-proof (section 11).
 */
import { isAirportOfEntry, needsCustoms, ShippedCustoms } from '../customs/customs';
import { greatCircleDistanceNm, type GeoPoint } from '../geo/great-circle';
import { levelText } from '../navdata/ifr-route';
import type { IfrRoute } from '../navdata/navdata-types';
import { FlightRules, WaypointAction } from '../tour/tour.constants';
import type {
  DiversionRule,
  LegRules,
  Tour,
  TourLeg,
  TourStop,
  TourWaypoint,
} from '../tour/tour-types';
import {
  AirportMatchRadiusNm,
  FlightEventKind,
  RuleLimit,
  RuleOutcome,
  TrackPointField,
  ValidationRule,
} from './flight.constants';
import type { FlightRecord, RuleResult, TrackPoint, TrackSegment } from './flight-types';

const MinutesPerHour = 60;
const SecondsPerMinute = 60;
const MsPerSecond = 1000;
const DayLength = 'YYYY-MM-DD'.length;
const TimeOfDay = /^(\d{1,2}):(\d{2})$/;
const InAir = 0;
const CoordinateDecimals = 2;

/** The leg's rules with the tour's diversion policy where the leg sets none. */
export function effectiveDiversion(tour: Tour, legIndex: number): DiversionRule {
  return tour.legs[legIndex]?.rules?.diversion ?? tour.rules.diversion;
}

const point = (track: TrackPoint) => ({
  seconds: track[TrackPointField.secondsSinceStart],
  latitude: track[TrackPointField.latitude],
  longitude: track[TrackPointField.longitude],
  feet: track[TrackPointField.altitudeFeet],
  airborne: track[TrackPointField.onGround] === InAir,
  ias: track[TrackPointField.indicatedAirspeedKnots],
});
type Point = ReturnType<typeof point>;

/**
 * The first stretch of `points` (in track order) where `broken` holds for
 * at least `breakSeconds`, with the worst value in it; points that are not
 * `judged` end a stretch.
 */
function firstBreak(
  points: readonly Point[],
  judged: (p: Point) => boolean,
  broken: (p: Point) => boolean,
  badness: (p: Point) => number,
): { segment: TrackSegment; worst: Point } | undefined {
  let start: Point | undefined;
  let worst: Point | undefined;
  let last: Point | undefined;
  const close = () => {
    if (start === undefined || last === undefined || worst === undefined) return undefined;
    return last.seconds - start.seconds >= RuleLimit.breakSeconds
      ? { segment: { fromSeconds: start.seconds, toSeconds: last.seconds }, worst }
      : undefined;
  };
  for (const p of points) {
    if (judged(p) && broken(p)) {
      start ??= p;
      worst = worst === undefined || badness(p) > badness(worst) ? p : worst;
      last = p;
      continue;
    }
    const found = close();
    if (found !== undefined) return found;
    start = undefined;
    worst = undefined;
    last = undefined;
  }
  return close();
}

function altitudeBand(
  band: NonNullable<LegRules['altitudeBand']>,
  points: readonly Point[],
  airports: readonly GeoPoint[],
): RuleResult {
  const cruise = (p: Point) =>
    p.airborne &&
    airports.every((airport) => greatCircleDistanceNm(p, airport) > RuleLimit.cruiseExcludeNm);
  if (!points.some(cruise)) {
    return { rule: ValidationRule.altitudeBand, outcome: RuleOutcome.notVerifiable, detail: null };
  }
  const low = band.minFeet === null ? Number.NEGATIVE_INFINITY : band.minFeet;
  const high = band.maxFeet === null ? Number.POSITIVE_INFINITY : band.maxFeet;
  const outside = (p: Point) => Math.max(low - p.feet, p.feet - high, 0);
  const found = firstBreak(
    points,
    cruise,
    (p) => outside(p) > RuleLimit.altitudeToleranceFeet,
    outside,
  );
  return found === undefined
    ? { rule: ValidationRule.altitudeBand, outcome: RuleOutcome.pass, detail: null }
    : {
        rule: ValidationRule.altitudeBand,
        outcome: RuleOutcome.fail,
        detail: `${found.worst.feet} ft`,
        segment: found.segment,
      };
}

function speedLimit(
  limit: NonNullable<LegRules['speedLimit']>,
  points: readonly Point[],
): RuleResult {
  const below = (p: Point) => p.airborne && p.ias !== undefined && p.feet < limit.belowFeet;
  if (!points.some(below)) {
    return { rule: ValidationRule.speedLimit, outcome: RuleOutcome.notVerifiable, detail: null };
  }
  const over = (p: Point) => (p.ias ?? 0) - limit.maxKts;
  const found = firstBreak(points, below, (p) => over(p) > RuleLimit.speedToleranceKnots, over);
  return found === undefined
    ? { rule: ValidationRule.speedLimit, outcome: RuleOutcome.pass, detail: null }
    : {
        rule: ValidationRule.speedLimit,
        outcome: RuleOutcome.fail,
        detail: `${found.worst.ias ?? 0} kt`,
        segment: found.segment,
      };
}

const eventsOf = (flight: FlightRecord, kind: FlightEventKind) =>
  flight.events.filter((event) => event.kind === kind);

/** Seconds since the flight started: the first takeoff and the last touchdown. */
function airborneSpan(flight: FlightRecord) {
  const takeoff = eventsOf(flight, FlightEventKind.takeoff)[0];
  const touchdown = eventsOf(flight, FlightEventKind.touchdown).at(-1);
  return { takeoff, touchdown };
}

const minuteOfDay = (text: string): number | undefined => {
  const match = TimeOfDay.exec(text.trim());
  if (match === null) return undefined;
  return Number(match[1]) * MinutesPerHour + Number(match[2]);
};

const TwoDigits = 2;
const pad = (value: number): string => String(value).padStart(TwoDigits, '0');
const hhmm = (date: Date): string => `${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}Z`;

/** Whether a takeoff at `at` is inside the window: times of day UTC, or instants. */
export function insideDepartureWindow(
  window: NonNullable<LegRules['departureWindow']>,
  at: Date,
): boolean {
  const from = minuteOfDay(window.from);
  const to = minuteOfDay(window.to);
  if (from !== undefined && to !== undefined) {
    const minute = at.getUTCHours() * MinutesPerHour + at.getUTCMinutes();
    // A window may run over midnight ("22:00" to "02:00").
    return from <= to ? minute >= from && minute <= to : minute >= from || minute <= to;
  }
  return at.getTime() >= Date.parse(window.from) && at.getTime() <= Date.parse(window.to);
}

function departureWindow(
  window: NonNullable<LegRules['departureWindow']>,
  flight: FlightRecord,
): RuleResult {
  const { takeoff } = airborneSpan(flight);
  if (takeoff === undefined) {
    return {
      rule: ValidationRule.departureWindow,
      outcome: RuleOutcome.notVerifiable,
      detail: null,
    };
  }
  const at = new Date(Date.parse(flight.startedAt) + takeoff.at * MsPerSecond);
  const inside = insideDepartureWindow(window, at);
  return {
    rule: ValidationRule.departureWindow,
    outcome: inside ? RuleOutcome.pass : RuleOutcome.fail,
    detail: hhmm(at),
    ...(inside ? {} : { segment: { fromSeconds: takeoff.at, toSeconds: takeoff.at } }),
  };
}

function timeLimit(minutes: number, flight: FlightRecord): RuleResult {
  const { takeoff, touchdown } = airborneSpan(flight);
  if (takeoff === undefined || touchdown === undefined) {
    return { rule: ValidationRule.timeLimit, outcome: RuleOutcome.notVerifiable, detail: null };
  }
  const flown = touchdown.at - takeoff.at;
  const within = flown <= minutes * SecondsPerMinute;
  return {
    rule: ValidationRule.timeLimit,
    outcome: within ? RuleOutcome.pass : RuleOutcome.fail,
    detail: `${Math.round(flown / SecondsPerMinute)} min`,
    ...(within
      ? {}
      : {
          segment: {
            fromSeconds: takeoff.at + minutes * SecondsPerMinute,
            toSeconds: touchdown.at,
          },
        }),
  };
}

function touchdownRate(maxFpm: number, flight: FlightRecord): RuleResult {
  const { touchdown } = airborneSpan(flight);
  const sink = touchdown?.sinkRateFpm;
  if (touchdown === undefined || sink === undefined) {
    return {
      rule: ValidationRule.touchdownRate,
      outcome: RuleOutcome.notVerifiable,
      detail: null,
    };
  }
  const soft = sink <= maxFpm;
  return {
    rule: ValidationRule.touchdownRate,
    outcome: soft ? RuleOutcome.pass : RuleOutcome.fail,
    detail: `${sink} fpm`,
    ...(soft
      ? {}
      : {
          segment: {
            fromSeconds: Math.max(0, touchdown.at - RuleLimit.touchdownSegmentSeconds),
            toSeconds: touchdown.at,
          },
        }),
  };
}

const waypointName = (waypoint: TourWaypoint): string =>
  waypoint.ident ??
  waypoint.name ??
  `${waypoint.latitude.toFixed(CoordinateDecimals)},${waypoint.longitude.toFixed(CoordinateDecimals)}`;

function waypoints(required: readonly TourWaypoint[], points: readonly Point[]): RuleResult {
  if (points.length === 0) {
    return { rule: ValidationRule.waypoints, outcome: RuleOutcome.notVerifiable, detail: null };
  }
  const missed = required.filter(
    (waypoint) =>
      !points.some(
        (p) =>
          greatCircleDistanceNm(p, waypoint) <= (waypoint.radiusNm ?? RuleLimit.waypointRadiusNm),
      ),
  );
  return {
    rule: ValidationRule.waypoints,
    outcome: missed.length === 0 ? RuleOutcome.pass : RuleOutcome.fail,
    detail: missed.length === 0 ? null : missed.map(waypointName).join(', '),
  };
}

/**
 * An IFR route's points between the SID and the STAR, passed in their
 * order within `RuleLimit.ifrRoutePointNm`; undefined for a route flown
 * direct (no points). A missed point names the part of the track between
 * the points passed on either side of it.
 */
function ifrRoute(route: IfrRoute, points: readonly Point[]): RuleResult | undefined {
  if (route.points.length === 0) return undefined;
  const airborne = points.filter((p) => p.airborne);
  if (airborne.length === 0) {
    return { rule: ValidationRule.ifrRoute, outcome: RuleOutcome.notVerifiable, detail: null };
  }
  const missed: string[] = [];
  let at = 0;
  let segment: TrackSegment | undefined;
  for (const fix of route.points) {
    const index = airborne.findIndex(
      (p, position) => position >= at && greatCircleDistanceNm(p, fix) <= RuleLimit.ifrRoutePointNm,
    );
    if (index < 0) {
      missed.push(fix.ident);
      continue;
    }
    if (missed.length > 0 && segment === undefined) {
      segment = {
        fromSeconds: (airborne[at] ?? airborne[0])?.seconds ?? 0,
        toSeconds: airborne[index]?.seconds ?? 0,
      };
    }
    at = index;
  }
  if (missed.length > 0 && segment === undefined) {
    segment = {
      fromSeconds: (airborne[at] ?? airborne[0])?.seconds ?? 0,
      toSeconds: airborne.at(-1)?.seconds ?? 0,
    };
  }
  return missed.length === 0
    ? { rule: ValidationRule.ifrRoute, outcome: RuleOutcome.pass, detail: null }
    : {
        rule: ValidationRule.ifrRoute,
        outcome: RuleOutcome.fail,
        detail: missed.join(' '),
        ...(segment === undefined ? {} : { segment }),
      };
}

/**
 * The planned IFR cruise level reached and held: within
 * `RuleLimit.ifrLevelToleranceFeet` for `RuleLimit.ifrLevelHoldSeconds`
 * at least. A failed check says the highest altitude flown.
 */
function ifrLevel(cruiseFeet: number, points: readonly Point[]): RuleResult {
  const airborne = points.filter((p) => p.airborne);
  if (airborne.length === 0) {
    return { rule: ValidationRule.ifrLevel, outcome: RuleOutcome.notVerifiable, detail: null };
  }
  let start: Point | undefined;
  for (const p of airborne) {
    if (Math.abs(p.feet - cruiseFeet) <= RuleLimit.ifrLevelToleranceFeet) {
      start ??= p;
      if (p.seconds - start.seconds >= RuleLimit.ifrLevelHoldSeconds) {
        return {
          rule: ValidationRule.ifrLevel,
          outcome: RuleOutcome.pass,
          detail: levelText(cruiseFeet),
        };
      }
    } else start = undefined;
  }
  const highest = Math.max(...airborne.map((p) => p.feet));
  return {
    rule: ValidationRule.ifrLevel,
    outcome: RuleOutcome.fail,
    detail: `${levelText(cruiseFeet)} / ${Math.round(highest)} ft`,
  };
}

/**
 * Where the flight touched down, except the last touchdown (the landing
 * that ends the leg). Flights recorded before touchdowns kept their place
 * take it from the track point nearest in time.
 */
function touchAndGoPlaces(flight: FlightRecord, points: readonly Point[]): GeoPoint[] {
  const touchdowns = flight.events.filter((event) => event.kind === FlightEventKind.touchdown);
  return touchdowns.slice(0, -1).flatMap((event): GeoPoint[] => {
    if (event.latitude !== undefined && event.longitude !== undefined) {
      return [{ latitude: event.latitude, longitude: event.longitude }];
    }
    const nearest = points.reduce<Point | undefined>(
      (best, p) =>
        best === undefined || Math.abs(p.seconds - event.at) < Math.abs(best.seconds - event.at)
          ? p
          : best,
      undefined,
    );
    return nearest === undefined ? [] : [nearest];
  });
}

function touchAndGo(
  required: readonly TourWaypoint[],
  flight: FlightRecord,
  points: readonly Point[],
): RuleResult {
  if (points.length === 0) {
    return { rule: ValidationRule.touchAndGo, outcome: RuleOutcome.notVerifiable, detail: null };
  }
  const places = touchAndGoPlaces(flight, points);
  const missed = required.filter(
    (airport) =>
      !places.some((place) => greatCircleDistanceNm(place, airport) <= AirportMatchRadiusNm),
  );
  return {
    rule: ValidationRule.touchAndGo,
    outcome: missed.length === 0 ? RuleOutcome.pass : RuleOutcome.fail,
    detail: missed.length === 0 ? null : missed.map(waypointName).join(', '),
  };
}

function lowPass(required: readonly TourWaypoint[], points: readonly Point[]): RuleResult {
  if (points.length === 0 || required.some((airport) => airport.elevationFeet === undefined)) {
    return { rule: ValidationRule.lowPass, outcome: RuleOutcome.notVerifiable, detail: null };
  }
  const missed = required.filter(
    (airport) =>
      !points.some(
        (p) =>
          p.airborne &&
          p.feet - (airport.elevationFeet ?? 0) <= RuleLimit.lowPassMaxHeightFeet &&
          greatCircleDistanceNm(p, airport) <= RuleLimit.lowPassRadiusNm,
      ),
  );
  return {
    rule: ValidationRule.lowPass,
    outcome: missed.length === 0 ? RuleOutcome.pass : RuleOutcome.fail,
    detail: missed.length === 0 ? null : missed.map(waypointName).join(', '),
  };
}

/** A date ("2027-06-15", the whole day) or an instant. */
const startOf = (text: string): number => Date.parse(text);
const endOf = (text: string): number =>
  text.length === DayLength ? Date.parse(`${text}T23:59:59.999Z`) : Date.parse(text);

/** Whether an instant (ms) is within the tour's dates; a date counts whole. */
export function insideValidity(
  window: NonNullable<Tour['rules']['validity']>,
  at: number,
): boolean {
  return (
    (window.from === null || at >= startOf(window.from)) &&
    (window.to === null || at <= endOf(window.to))
  );
}

/** The last moment of the tour's dates, or null when it has no end. */
export function validityEnd(window: NonNullable<Tour['rules']['validity']>): number | null {
  return window.to === null ? null : endOf(window.to);
}

function validity(
  window: NonNullable<Tour['rules']['validity']>,
  flight: FlightRecord,
): RuleResult {
  const inside = insideValidity(window, Date.parse(flight.startedAt));
  return {
    rule: ValidationRule.validity,
    outcome: inside ? RuleOutcome.pass : RuleOutcome.fail,
    detail: flight.startedAt.slice(0, DayLength),
  };
}

function allowedAircraft(
  allowed: NonNullable<Tour['rules']['allowedAircraft']>,
  flight: FlightRecord,
): RuleResult {
  const aircraft = flight.aircraft;
  const types = allowed.icaoTypes.map((type) => type.toUpperCase());
  const checkable = types.length > 0 || allowed.maxMtowKg !== null;
  if (aircraft === null || !checkable) {
    return {
      rule: ValidationRule.allowedAircraft,
      outcome: RuleOutcome.notVerifiable,
      detail: aircraft?.icao || null,
    };
  }
  const typeOk = types.length === 0 || types.includes(aircraft.icao.toUpperCase());
  const weightOk = allowed.maxMtowKg === null || aircraft.maxWeightKg <= allowed.maxMtowKg;
  return {
    rule: ValidationRule.allowedAircraft,
    outcome: typeOk && weightOk ? RuleOutcome.pass : RuleOutcome.fail,
    detail: typeOk ? `${Math.round(aircraft.maxWeightKg)} kg` : aircraft.icao || '?',
  };
}

/**
 * Clear customs: on a border leg the departure and the airport landed at
 * (the destination or an alternate) are airports of entry. A country
 * without a list, or a landing at an alternate no list names, cannot be
 * judged: not verifiable.
 */
function customs(
  flight: FlightRecord,
  from: TourStop,
  to: TourStop,
  leg: TourLeg,
): RuleResult | undefined {
  if (!needsCustoms(from.isoCountry, to.isoCountry, new Date(flight.startedAt))) return undefined;
  const result = (outcome: RuleOutcome, detail: string | null): RuleResult => ({
    rule: ValidationRule.customs,
    outcome,
    detail,
  });
  const covered = (country: string | null) =>
    country !== null && ShippedCustoms.covered.has(country.toUpperCase());
  if (covered(from.isoCountry) && !isAirportOfEntry(from.ident)) {
    return result(RuleOutcome.fail, from.ident);
  }
  const arrival = flight.arrival;
  if (arrival === null) return result(RuleOutcome.notVerifiable, null);
  const landed = [to, ...leg.alternates].find(
    (airport) => greatCircleDistanceNm(arrival, airport) <= AirportMatchRadiusNm,
  );
  if (landed === undefined) return result(RuleOutcome.notVerifiable, null);
  if (isAirportOfEntry(landed.ident)) {
    return covered(from.isoCountry)
      ? result(RuleOutcome.pass, landed.ident)
      : result(RuleOutcome.notVerifiable, landed.ident);
  }
  if (landed === to && covered(to.isoCountry)) return result(RuleOutcome.fail, to.ident);
  return result(RuleOutcome.notVerifiable, landed.ident);
}

/** The Phase 3 rules the tour or the leg sets, checked against the flight. */
export function checkExtendedRules(
  flight: FlightRecord,
  tour: Tour,
  legIndex: number,
): RuleResult[] {
  const leg = tour.legs[legIndex];
  const from = tour.stops[legIndex];
  const to = tour.stops[legIndex + 1];
  if (leg === undefined || from === undefined || to === undefined) return [];
  const rules = leg.rules ?? {};
  const points = flight.track.map(point);
  const results: RuleResult[] = [];

  const band = rules.altitudeBand;
  if (band !== undefined && (band.minFeet !== null || band.maxFeet !== null)) {
    results.push(altitudeBand(band, points, [from, to, ...leg.alternates]));
  }
  if (rules.speedLimit !== undefined) results.push(speedLimit(rules.speedLimit, points));
  if (rules.departureWindow !== undefined) {
    results.push(departureWindow(rules.departureWindow, flight));
  }
  if (rules.timeLimitMinutes !== undefined) {
    results.push(timeLimit(rules.timeLimitMinutes, flight));
  }
  if (rules.maxTouchdownFpm !== undefined) {
    results.push(touchdownRate(rules.maxTouchdownFpm, flight));
  }
  const passed = leg.waypoints.filter((waypoint) => waypoint.action === undefined);
  const touched = leg.waypoints.filter((waypoint) => waypoint.action === WaypointAction.touchAndGo);
  const low = leg.waypoints.filter((waypoint) => waypoint.action === WaypointAction.lowPass);
  if (passed.length > 0) results.push(waypoints(passed, points));
  if (touched.length > 0) results.push(touchAndGo(touched, flight, points));
  if (low.length > 0) results.push(lowPass(low, points));
  const ifr = tour.rules.flightRules === FlightRules.ifr ? leg.ifr : undefined;
  const followed = leg.ifr === undefined ? undefined : ifrRoute(leg.ifr, points);
  if (rules.routeString !== undefined && rules.routeString.trim() !== '') {
    // The planned route is the one the rule asks for: its points tell.
    const same = leg.ifr?.routeString === rules.routeString.trim() && followed !== undefined;
    results.push(
      same
        ? { ...followed, rule: ValidationRule.routeString }
        : {
            rule: ValidationRule.routeString,
            outcome: RuleOutcome.notVerifiable,
            detail: rules.routeString.trim(),
          },
    );
  }
  if (ifr !== undefined) {
    if (followed !== undefined) results.push(followed);
    results.push(ifrLevel(ifr.cruiseFeet, points));
  }
  if (tour.rules.flightRules !== FlightRules.any) {
    results.push({
      rule: ValidationRule.flightRules,
      outcome: RuleOutcome.notVerifiable,
      detail: tour.rules.flightRules,
    });
  }
  if (tour.rules.validity !== null) results.push(validity(tour.rules.validity, flight));
  if (tour.rules.allowedAircraft !== null) {
    results.push(allowedAircraft(tour.rules.allowedAircraft, flight));
  }
  if (tour.rules.customs === true) {
    const cleared = customs(flight, from, to, leg);
    if (cleared !== undefined) results.push(cleared);
  }
  return results;
}
