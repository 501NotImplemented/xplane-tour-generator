/**
 * The rule editor's form (Tour Editor, Phase 3): tour and leg rules as the
 * text fields the form shows, and back, with the checks a pilot can fix
 * before saving. Pure; the server checks again (rule-schema.ts).
 */
import type { TFunction } from 'i18next';
import {
  CommonKey,
  DiversionCredit,
  type FlightRules,
  type LegOrder,
  type DiversionRule,
  type LegRules,
  type TourLeg,
  type TourRules,
  type TourWaypoint,
  WaypointAction,
} from '@xtour/core';

/** What a landing at an alternate counts for, as one choice. */
export const DiversionChoice = {
  /** Leg form only: the tour's policy. */
  tour: '',
  completed: 'completed',
  partial: 'partial',
  refly: 'refly',
  none: 'none',
} as const;
export type DiversionChoice = (typeof DiversionChoice)[keyof typeof DiversionChoice];

export interface TourRulesForm {
  readonly legOrder: LegOrder;
  readonly diversion: DiversionChoice;
  readonly teleportDetection: boolean;
  readonly flightRules: FlightRules;
  /** Clear customs at the border. */
  readonly customs: boolean;
  /** "YYYY-MM-DD" or ''. */
  readonly validFrom: string;
  readonly validTo: string;
  /** Comma-separated. */
  readonly icaoTypes: string;
  readonly maxMtowKg: string;
  readonly categories: string;
}

export interface LegRulesForm {
  readonly minFeet: string;
  readonly maxFeet: string;
  readonly speedKts: string;
  readonly speedBelowFeet: string;
  /** "HH:MM" UTC or ''. */
  readonly windowFrom: string;
  readonly windowTo: string;
  readonly timeLimitMinutes: string;
  readonly maxTouchdownFpm: string;
  readonly routeString: string;
  readonly diversion: DiversionChoice;
  /** One per line: "LBE 2" (an airport and a radius) or "50.12 8.46 1". */
  readonly waypoints: string;
}

export interface FormError {
  readonly key: CommonKey;
  readonly field?: CommonKey;
  readonly line?: string;
}

export type FormResult<T> =
  { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: FormError };

export const RuleFormBound = {
  minFeet: -2000,
  maxFeet: 60_000,
  maxKts: 700,
  /** A day, minutes. */
  maxMinutes: 1440,
  maxFpm: 5000,
  maxMtowKg: 1_000_000,
  maxRadiusNm: 100,
  latitude: 90,
  longitude: 180,
} as const;

const TimeOfDay = /^\d{1,2}:\d{2}$/;
const Day = /^\d{4}-\d{2}-\d{2}$/;
const DayLength = 'YYYY-MM-DD'.length;

const ok = <T>(value: T): FormResult<T> => ({ ok: true, value });
const fail = <T>(error: FormError): FormResult<T> => ({ ok: false, error });

/** What a form error says, in the pilot's language. */
export function formErrorText(error: FormError, t: TFunction): string {
  return t(error.key, {
    field: error.field === undefined ? '' : t(error.field),
    line: error.line ?? '',
  });
}

const text = (value: number | null | undefined): string =>
  value === null || value === undefined ? '' : String(value);

function choiceOf(rule: DiversionRule): DiversionChoice {
  if (!rule.allowed) return DiversionChoice.none;
  return rule.credit;
}

function ruleOf(choice: Exclude<DiversionChoice, ''>): DiversionRule {
  return choice === DiversionChoice.none
    ? { allowed: false, credit: DiversionCredit.completed }
    : { allowed: true, credit: choice };
}

/** A number in bounds, '' as null; a field error otherwise. */
function numberField(
  value: string,
  field: CommonKey,
  min: number,
  max: number,
): FormResult<number | null> {
  const trimmed = value.trim().replace(',', '.');
  if (trimmed === '') return ok(null);
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) {
    return fail({ key: CommonKey.rulesFormBadNumber, field });
  }
  return ok(parsed);
}

const list = (value: string): string[] =>
  value
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item !== '');

/** A stored date or instant as the date field shows it. */
const dayOf = (value: string | null): string =>
  value === null ? '' : Day.test(value) ? value : value.slice(0, DayLength);

export function tourRulesForm(rules: TourRules): TourRulesForm {
  return {
    legOrder: rules.legOrder,
    diversion: choiceOf(rules.diversion),
    teleportDetection: rules.teleportDetection,
    flightRules: rules.flightRules,
    customs: rules.customs === true,
    validFrom: dayOf(rules.validity?.from ?? null),
    validTo: dayOf(rules.validity?.to ?? null),
    icaoTypes: rules.allowedAircraft?.icaoTypes.join(', ') ?? '',
    maxMtowKg: text(rules.allowedAircraft?.maxMtowKg),
    categories: rules.allowedAircraft?.categories.join(', ') ?? '',
  };
}

export function tourRulesFromForm(form: TourRulesForm, current: TourRules): FormResult<TourRules> {
  const mtow = numberField(form.maxMtowKg, CommonKey.rulesFormMaxMtow, 1, RuleFormBound.maxMtowKg);
  if (!mtow.ok) return mtow;
  const from = form.validFrom.trim();
  const to = form.validTo.trim();
  if (from !== '' && to !== '' && from > to) {
    return fail({ key: CommonKey.rulesFormBadOrder, field: CommonKey.rulesFormValidFrom });
  }
  const icaoTypes = list(form.icaoTypes).map((type) => type.toUpperCase());
  const categories = list(form.categories);
  const diversion =
    form.diversion === DiversionChoice.tour ? current.diversion : ruleOf(form.diversion);
  const rest: { -readonly [Key in keyof TourRules]: TourRules[Key] } = { ...current };
  delete rest.customs;
  return ok({
    ...rest,
    ...(form.customs ? { customs: true } : {}),
    legOrder: form.legOrder,
    diversion,
    teleportDetection: form.teleportDetection,
    flightRules: form.flightRules,
    validity: from === '' && to === '' ? null : { from: from || null, to: to || null },
    allowedAircraft:
      icaoTypes.length === 0 && categories.length === 0 && mtow.value === null
        ? null
        : { categories, icaoTypes, maxMtowKg: mtow.value },
  });
}

/** A time of day as the time field shows it; an instant gives its UTC time. */
const timeOf = (value: string | undefined): string => {
  if (value === undefined) return '';
  if (TimeOfDay.test(value)) return value.padStart('00:00'.length, '0');
  const at = new Date(value);
  return Number.isNaN(at.getTime())
    ? ''
    : at.toISOString().slice('YYYY-MM-DDT'.length, 'YYYY-MM-DDTHH:MM'.length);
};

const waypointLine = (waypoint: TourWaypoint): string => {
  if (waypoint.action !== undefined && waypoint.ident !== null) {
    return `${ActionMarks[waypoint.action]} ${waypoint.ident}`;
  }
  const where = waypoint.ident ?? `${waypoint.latitude} ${waypoint.longitude}`;
  return waypoint.radiusNm === null ? where : `${where} ${waypoint.radiusNm}`;
};

export function legRulesForm(leg: Pick<TourLeg, 'rules' | 'waypoints'>): LegRulesForm {
  const rules = leg.rules ?? {};
  return {
    minFeet: text(rules.altitudeBand?.minFeet),
    maxFeet: text(rules.altitudeBand?.maxFeet),
    speedKts: text(rules.speedLimit?.maxKts),
    speedBelowFeet: text(rules.speedLimit?.belowFeet),
    windowFrom: timeOf(rules.departureWindow?.from),
    windowTo: timeOf(rules.departureWindow?.to),
    timeLimitMinutes: text(rules.timeLimitMinutes),
    maxTouchdownFpm: text(rules.maxTouchdownFpm),
    routeString: rules.routeString ?? '',
    diversion: rules.diversion === undefined ? DiversionChoice.tour : choiceOf(rules.diversion),
    waypoints: leg.waypoints.map(waypointLine).join('\n'),
  };
}

/** A waypoint line: an ident to look up, or a point, or a touch and go. */
export type WaypointLine =
  | {
      readonly ident: string;
      readonly radiusNm: number | null;
      readonly line: string;
      readonly action?: WaypointAction;
    }
  | {
      readonly latitude: number;
      readonly longitude: number;
      readonly radiusNm: number | null;
      readonly line: string;
    };

const IdentPattern = /^[A-Za-z0-9_-]+$/;
/** What starts a line for an airport action ("T&G EDLB", "LP EDLB"), as written back. */
export const ActionMarks: Readonly<Record<WaypointAction, string>> = {
  [WaypointAction.touchAndGo]: 'T&G',
  [WaypointAction.lowPass]: 'LP',
};
/** Every mark read, upper case: the written one and its other spellings. */
const ActionOfMark: ReadonlyMap<string, WaypointAction> = new Map([
  ['T&G', WaypointAction.touchAndGo],
  ['TG', WaypointAction.touchAndGo],
  ['LP', WaypointAction.lowPass],
  ['LOW', WaypointAction.lowPass],
]);
/** The mark and the airport. */
const ActionParts = 2;
/** Latitude, longitude, radius. */
const PointParts = 3;

export function waypointLines(text: string): FormResult<WaypointLine[]> {
  const lines: WaypointLine[] = [];
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (line === '') continue;
    const parts = line.split(/[\s,;]+/);
    const numbers = parts.map(Number);
    const bad = fail<WaypointLine[]>({ key: CommonKey.rulesFormBadWaypoint, line });
    const action = ActionOfMark.get((parts[0] ?? '').toUpperCase());
    if (action !== undefined) {
      const ident = parts[1] ?? '';
      if (parts.length !== ActionParts || !IdentPattern.test(ident)) {
        return fail({ key: CommonKey.rulesFormActionAirport, line });
      }
      lines.push({ ident: ident.toUpperCase(), radiusNm: null, line, action });
      continue;
    }
    const radius = (value: number | undefined): number | null | undefined =>
      value === undefined
        ? null
        : Number.isFinite(value) && value > 0 && value <= RuleFormBound.maxRadiusNm
          ? value
          : undefined;
    const [latitude = Number.NaN, longitude = Number.NaN, radiusValue] = numbers;
    if (Number.isFinite(latitude) && Number.isFinite(longitude)) {
      const radiusNm = radius(radiusValue);
      if (
        parts.length > PointParts ||
        radiusNm === undefined ||
        Math.abs(latitude) > RuleFormBound.latitude ||
        Math.abs(longitude) > RuleFormBound.longitude
      ) {
        return bad;
      }
      lines.push({ latitude, longitude, radiusNm, line });
      continue;
    }
    const [ident = '', ...rest] = parts;
    const radiusNm = radius(rest.length === 0 ? undefined : numbers[1]);
    if (!IdentPattern.test(ident) || rest.length > 1 || radiusNm === undefined) return bad;
    lines.push({ ident: ident.toUpperCase(), radiusNm, line });
  }
  return ok(lines);
}

/** The leg's rules from the form; null when the form sets none. */
export function legRulesFromForm(form: LegRulesForm): FormResult<LegRules | null> {
  const altitude = (value: string, field: CommonKey) =>
    numberField(value, field, RuleFormBound.minFeet, RuleFormBound.maxFeet);
  const minFeet = altitude(form.minFeet, CommonKey.rulesFormAltitudeMin);
  if (!minFeet.ok) return minFeet;
  const maxFeet = altitude(form.maxFeet, CommonKey.rulesFormAltitudeMax);
  if (!maxFeet.ok) return maxFeet;
  if (minFeet.value !== null && maxFeet.value !== null && minFeet.value > maxFeet.value) {
    return fail({ key: CommonKey.rulesFormBadOrder, field: CommonKey.rulesFormAltitudeMin });
  }
  const speed = numberField(form.speedKts, CommonKey.rulesFormSpeed, 1, RuleFormBound.maxKts);
  if (!speed.ok) return speed;
  const below = altitude(form.speedBelowFeet, CommonKey.rulesFormSpeedBelow);
  if (!below.ok) return below;
  if ((speed.value === null) !== (below.value === null)) {
    return fail({ key: CommonKey.rulesFormBothNeeded, field: CommonKey.rulesFormSpeed });
  }
  const windowFrom = form.windowFrom.trim();
  const windowTo = form.windowTo.trim();
  if ((windowFrom === '') !== (windowTo === '')) {
    return fail({ key: CommonKey.rulesFormBothNeeded, field: CommonKey.rulesFormWindowFrom });
  }
  const minutes = numberField(
    form.timeLimitMinutes,
    CommonKey.rulesFormTimeLimit,
    1,
    RuleFormBound.maxMinutes,
  );
  if (!minutes.ok) return minutes;
  const fpm = numberField(
    form.maxTouchdownFpm,
    CommonKey.rulesFormTouchdown,
    1,
    RuleFormBound.maxFpm,
  );
  if (!fpm.ok) return fpm;
  const route = form.routeString.trim();

  const rules: LegRules = {
    ...(minFeet.value === null && maxFeet.value === null
      ? {}
      : { altitudeBand: { minFeet: minFeet.value, maxFeet: maxFeet.value } }),
    ...(speed.value === null || below.value === null
      ? {}
      : { speedLimit: { maxKts: speed.value, belowFeet: below.value } }),
    ...(windowFrom === '' ? {} : { departureWindow: { from: windowFrom, to: windowTo } }),
    ...(minutes.value === null ? {} : { timeLimitMinutes: minutes.value }),
    ...(fpm.value === null ? {} : { maxTouchdownFpm: fpm.value }),
    ...(route === '' ? {} : { routeString: route }),
    ...(form.diversion === DiversionChoice.tour ? {} : { diversion: ruleOf(form.diversion) }),
  };
  return ok(Object.keys(rules).length === 0 ? null : rules);
}
