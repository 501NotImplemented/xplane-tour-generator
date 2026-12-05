/**
 * The tour's and a leg's rules in plain language: what a flight must do to
 * count, said the way the validator judges it (packages/core flight
 * validation), with its tolerances. Pure: lines of a translation key and
 * its values, rendered by the tour view and the booklet.
 */
import {
  AirportMatchRadiusNm,
  CommonKey,
  DiversionCredit,
  FlightRules,
  LegOrder,
  RuleLimit,
  type DiversionRule,
  type TourLeg,
  type TourRules,
  type TourWaypoint,
  WaypointAction,
} from '@xtour/core';

export interface RuleLine {
  readonly key: CommonKey;
  readonly values?: Readonly<Record<string, string | number>>;
}

const TimeOfDay = /^(\d{1,2}):(\d{2})$/;
const DayLength = 'YYYY-MM-DD'.length;
const TwoDigits = 2;
const CoordinateDecimals = 2;

/** "06:00" → "06:00 UTC"; an instant → its date and time in UTC. */
export function windowTime(text: string, locale: string): string {
  const match = TimeOfDay.exec(text.trim());
  if (match !== null) {
    return `${(match[1] ?? '').padStart(TwoDigits, '0')}:${match[2] ?? '00'} UTC`;
  }
  const at = Date.parse(text);
  if (Number.isNaN(at)) return text;
  return `${new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'UTC',
  }).format(at)} UTC`;
}

/** A day ("2027-06-15") or an instant, as a date in the UI language. */
export function ruleDate(text: string, locale: string): string {
  const at = Date.parse(text.length === DayLength ? `${text}T00:00:00Z` : text);
  if (Number.isNaN(at)) return text;
  return new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone: 'UTC' }).format(at);
}

const number = (value: number, locale: string): string => value.toLocaleString(locale);

function diversionLine(diversion: DiversionRule): RuleLine {
  if (!diversion.allowed) return { key: CommonKey.rulesDiversionNone };
  switch (diversion.credit) {
    case DiversionCredit.refly:
      return { key: CommonKey.rulesDiversionRefly };
    case DiversionCredit.partial:
      return { key: CommonKey.rulesDiversionPartial };
    case DiversionCredit.completed:
      return { key: CommonKey.rulesDiversionCompleted };
  }
}

/** What every leg of the tour must meet. */
export function tourRuleLines(rules: TourRules, locale: string): RuleLine[] {
  const lines: RuleLine[] = [
    { key: CommonKey.rulesFullStop, values: { radius: AirportMatchRadiusNm } },
    {
      key: rules.legOrder === LegOrder.inOrder ? CommonKey.rulesInOrder : CommonKey.rulesAnyOrder,
    },
    diversionLine(rules.diversion),
    {
      key: rules.teleportDetection ? CommonKey.rulesTeleportFails : CommonKey.rulesTeleportNoted,
    },
    { key: CommonKey.rulesNoted },
  ];
  if (rules.flightRules !== FlightRules.any) {
    lines.push({
      key: CommonKey.rulesFlightRules,
      values: { rules: rules.flightRules.toUpperCase() },
    });
  }
  const validity = rules.validity;
  if (validity !== null && (validity.from !== null || validity.to !== null)) {
    const from = validity.from === null ? undefined : ruleDate(validity.from, locale);
    const to = validity.to === null ? undefined : ruleDate(validity.to, locale);
    lines.push(
      from !== undefined && to !== undefined
        ? { key: CommonKey.rulesValidity, values: { from, to } }
        : from !== undefined
          ? { key: CommonKey.rulesValidityFrom, values: { from } }
          : { key: CommonKey.rulesValidityTo, values: { to: to ?? '' } },
    );
  }
  const aircraft = rules.allowedAircraft;
  if (aircraft !== null) {
    if (aircraft.icaoTypes.length > 0) {
      lines.push({
        key: CommonKey.rulesAircraftTypes,
        values: { types: aircraft.icaoTypes.map((type) => type.toUpperCase()).join(', ') },
      });
    }
    if (aircraft.maxMtowKg !== null) {
      lines.push({
        key: CommonKey.rulesAircraftMtow,
        values: { kg: number(aircraft.maxMtowKg, locale) },
      });
    }
    if (aircraft.categories.length > 0) {
      lines.push({
        key: CommonKey.rulesAircraftCategories,
        values: { categories: aircraft.categories.join(', ') },
      });
    }
  }
  return lines;
}

const waypointText = (waypoint: TourWaypoint, locale: string): string => {
  const name =
    waypoint.ident ??
    waypoint.name ??
    `${waypoint.latitude.toFixed(CoordinateDecimals)}, ${waypoint.longitude.toFixed(CoordinateDecimals)}`;
  return `${name} (${number(waypoint.radiusNm ?? RuleLimit.waypointRadiusNm, locale)} NM)`;
};

/** What one leg adds to the tour's rules; empty when it adds nothing. */
export function legRuleLines(leg: TourLeg, locale: string): RuleLine[] {
  const rules = leg.rules ?? {};
  const lines: RuleLine[] = [];
  const band = rules.altitudeBand;
  if (band !== undefined && (band.minFeet !== null || band.maxFeet !== null)) {
    const min = band.minFeet === null ? undefined : number(band.minFeet, locale);
    const max = band.maxFeet === null ? undefined : number(band.maxFeet, locale);
    lines.push(
      min !== undefined && max !== undefined
        ? { key: CommonKey.rulesAltitudeBetween, values: { min, max } }
        : min !== undefined
          ? { key: CommonKey.rulesAltitudeAbove, values: { min } }
          : { key: CommonKey.rulesAltitudeBelow, values: { max: max ?? '' } },
      {
        key: CommonKey.rulesAltitudeHow,
        values: {
          nm: RuleLimit.cruiseExcludeNm,
          feet: RuleLimit.altitudeToleranceFeet,
          seconds: RuleLimit.breakSeconds,
        },
      },
    );
  }
  if (rules.speedLimit !== undefined) {
    lines.push({
      key: CommonKey.rulesSpeedLimit,
      values: {
        max: rules.speedLimit.maxKts,
        below: number(rules.speedLimit.belowFeet, locale),
        tolerance: RuleLimit.speedToleranceKnots,
        seconds: RuleLimit.breakSeconds,
      },
    });
  }
  if (rules.departureWindow !== undefined) {
    lines.push({
      key: CommonKey.rulesDepartureWindow,
      values: {
        from: windowTime(rules.departureWindow.from, locale),
        to: windowTime(rules.departureWindow.to, locale),
      },
    });
  }
  if (rules.timeLimitMinutes !== undefined) {
    lines.push({ key: CommonKey.rulesTimeLimit, values: { minutes: rules.timeLimitMinutes } });
  }
  if (rules.maxTouchdownFpm !== undefined) {
    lines.push({ key: CommonKey.rulesTouchdown, values: { fpm: rules.maxTouchdownFpm } });
  }
  const passed = leg.waypoints.filter((waypoint) => waypoint.action === undefined);
  if (passed.length > 0) {
    lines.push({
      key: CommonKey.rulesWaypoints,
      values: { list: passed.map((waypoint) => waypointText(waypoint, locale)).join(', ') },
    });
  }
  for (const [action, key] of [
    [WaypointAction.touchAndGo, CommonKey.rulesTouchAndGo],
    [WaypointAction.lowPass, CommonKey.rulesLowPass],
  ] as const) {
    const airports = leg.waypoints.filter((waypoint) => waypoint.action === action);
    if (airports.length === 0) continue;
    lines.push({
      key,
      values: {
        list: airports
          .map((waypoint) =>
            waypoint.name === null ? waypoint.ident : `${waypoint.ident} (${waypoint.name})`,
          )
          .join(', '),
        ...(action === WaypointAction.lowPass
          ? { feet: number(RuleLimit.lowPassMaxHeightFeet, locale) }
          : {}),
      },
    });
  }
  const route = rules.routeString?.trim() ?? '';
  if (route !== '') lines.push({ key: CommonKey.rulesRouteString, values: { route } });
  if (rules.diversion !== undefined) lines.push(diversionLine(rules.diversion));
  return lines;
}
