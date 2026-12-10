/**
 * The Ferry Flight Briefing (plan, section 3.8 and Phase 9, slice 3):
 * every assumption the plan rests on and every profile value it had to do
 * without, as codes with their numbers, so each language words them. The
 * Markdown form is what a saved ferry tour keeps as its briefing.
 */
import type { AircraftPerformance, RequiredPerformance } from '../aircraft/aircraft-performance';
import { FuelUnit } from '../aircraft/aircraft-performance';
import { FerryLimit, type FerryPlan, type FerryWarning, type StopPurpose } from './ferry-route';

export const FerryAssumption = {
  /** No wind: ground speed is the cruise true airspeed. */
  stillAir: 'stillAir',
  /** Cruise speed and fuel flow from takeoff to landing; climb and descent not modelled. */
  cruiseThroughout: 'cruiseThroughout',
  reserve: 'reserve',
  taxiFuel: 'taxiFuel',
  crewDay: 'crewDay',
  /** No source says which airports sell fuel, or which kind. */
  fuelNotVerified: 'fuelNotVerified',
  alternates: 'alternates',
  runway: 'runway',
  detour: 'detour',
} as const;
export type FerryAssumption = (typeof FerryAssumption)[keyof typeof FerryAssumption];

/** Profile values the plan did without; the required ones never get this far. */
export const FerryMissing = {
  taxiFuel: 'taxiFuel',
  minRunway: 'minRunway',
  aircraftType: 'aircraftType',
  climb: 'climb',
  descent: 'descent',
} as const;
export type FerryMissing = (typeof FerryMissing)[keyof typeof FerryMissing];

export interface FerryBriefingItem<Code extends string> {
  readonly code: Code;
  /** The numbers the wording needs, already rounded for display. */
  readonly values: Readonly<Record<string, string | number>>;
}

export interface FerryBriefing {
  readonly assumptions: readonly FerryBriefingItem<FerryAssumption>[];
  readonly missing: readonly FerryMissing[];
}

const MinutesPerHour = 60;
const OneDecimal = 10;
const round = (value: number): number => Math.round(value);
const tenths = (value: number): number => Math.round(value * OneDecimal) / OneDecimal;

function phaseComplete(phase: AircraftPerformance['climb']): boolean {
  return (
    phase.speedKts !== null && phase.fuelFlowPerHour !== null && phase.verticalSpeedFpm !== null
  );
}

export function ferryBriefing(plan: FerryPlan, profile: AircraftPerformance): FerryBriefing {
  const unit = profile.fuelUnit === FuelUnit.gallons ? 'gal' : 'lbs';
  const flow = profile.cruise.fuelFlowPerHour ?? 0;
  const assumptions: FerryBriefingItem<FerryAssumption>[] = [
    { code: FerryAssumption.stillAir, values: {} },
    {
      code: FerryAssumption.cruiseThroughout,
      values: { speed: profile.cruise.speedKts ?? 0, flow: tenths(flow), unit },
    },
    {
      code: FerryAssumption.reserve,
      values: {
        minutes: plan.reserveMinutes,
        percent: plan.reservePercent,
        fuel: tenths((plan.reserveMinutes / MinutesPerHour) * flow),
        unit,
        range: round(plan.rangeNm),
      },
    },
    { code: FerryAssumption.taxiFuel, values: { fuel: tenths(plan.taxiFuel), unit } },
    { code: FerryAssumption.crewDay, values: { hours: plan.crewDayHours } },
    { code: FerryAssumption.fuelNotVerified, values: {} },
    {
      code: FerryAssumption.alternates,
      values: {
        nm: round(
          Math.min(
            FerryLimit.maxAlternateNm,
            (plan.reserveMinutes / MinutesPerHour) * (profile.cruise.speedKts ?? 0),
          ),
        ),
      },
    },
    { code: FerryAssumption.runway, values: { meters: round(plan.runwayMeters) } },
    { code: FerryAssumption.detour, values: { factor: FerryLimit.maxDetour } },
  ];
  const missing: FerryMissing[] = [];
  if (profile.taxiFuel === null) missing.push(FerryMissing.taxiFuel);
  if (profile.minRunwayFeet === null) missing.push(FerryMissing.minRunway);
  if (profile.aircraftType === null) missing.push(FerryMissing.aircraftType);
  if (!phaseComplete(profile.climb)) missing.push(FerryMissing.climb);
  if (!phaseComplete(profile.descent)) missing.push(FerryMissing.descent);
  return { assumptions, missing };
}

/** The text of one key with `{{name}}` filled in; supplied by the caller's language. */
export type FerryText = (key: string, values?: Readonly<Record<string, string | number>>) => string;

/** Fills `{{name}}` placeholders (for callers without i18next). */
export function fillText(
  template: string,
  values: Readonly<Record<string, string | number>> = {},
): string {
  return template.replace(/\{\{(\w+)\}\}/g, (whole, name: string) =>
    name in values ? String(values[name]) : whole,
  );
}

/** Locale keys of the briefing (`ferryBriefing.*` in common.json). */
export const FerryBriefingKey = {
  title: 'ferryBriefing.title',
  route: 'ferryBriefing.route',
  legs: 'ferryBriefing.legs',
  leg: 'ferryBriefing.leg',
  alternates: 'ferryBriefing.alternates',
  noAlternates: 'ferryBriefing.noAlternates',
  stops: 'ferryBriefing.stops',
  stop: 'ferryBriefing.stop',
  assumptionsTitle: 'ferryBriefing.assumptionsTitle',
  missingTitle: 'ferryBriefing.missingTitle',
  noneMissing: 'ferryBriefing.noneMissing',
  warningsTitle: 'ferryBriefing.warningsTitle',
  assumption: (code: FerryAssumption) => `ferryBriefing.assumption.${code}`,
  missing: (code: FerryMissing) => `ferryBriefing.missing.${code}`,
  purpose: (purpose: StopPurpose) => `ferryBriefing.purpose.${purpose}`,
  stopClass: (stopClass: string) => `ferryBriefing.stopClass.${stopClass}`,
  warning: (code: FerryWarning) => `ferryBriefing.warning.${code}`,
} as const;

/** The briefing as Markdown in the language of `text`. */
export function ferryBriefingMarkdown(
  plan: FerryPlan,
  briefing: FerryBriefing,
  text: FerryText,
  unit: string,
): string {
  const lines: string[] = [];
  const route = [plan.legs[0]?.from ?? '', ...plan.legs.map((leg) => leg.to)].join(' – ');
  lines.push(
    text(FerryBriefingKey.route, {
      route,
      distance: round(plan.distanceNm),
      direct: round(plan.directNm),
      hours: tenths(plan.hours),
      days: plan.days,
    }),
    '',
    `## ${text(FerryBriefingKey.legs)}`,
    '',
  );
  for (const leg of plan.legs) {
    const alternates =
      leg.alternates.length === 0
        ? text(FerryBriefingKey.noAlternates)
        : text(FerryBriefingKey.alternates, {
            list: leg.alternates
              .map((alternate) => `${alternate.ident} ${round(alternate.distanceNm)} NM`)
              .join(', '),
          });
    lines.push(
      `- ${text(FerryBriefingKey.leg, {
        day: leg.day,
        from: leg.from,
        to: leg.to,
        distance: round(leg.distanceNm),
        hours: tenths(leg.hours),
        trip: round(leg.tripFuel),
        reserve: round(leg.reserveFuel),
        required: round(leg.requiredFuel),
        landing: round(leg.landingFuel),
        unit,
      })} ${alternates}`,
    );
  }
  if (plan.stops.length > 0) {
    lines.push('', `## ${text(FerryBriefingKey.stops)}`, '');
    for (const stop of plan.stops) {
      lines.push(
        `- ${text(FerryBriefingKey.stop, {
          ident: stop.ident,
          name: stop.name,
          purposes: stop.purposes
            .map((purpose) => text(FerryBriefingKey.purpose(purpose)))
            .join(', '),
          stopClass: text(FerryBriefingKey.stopClass(stop.stopClass)),
        })}`,
      );
    }
  }
  lines.push('', `## ${text(FerryBriefingKey.assumptionsTitle)}`, '');
  for (const item of briefing.assumptions) {
    lines.push(`- ${text(FerryBriefingKey.assumption(item.code), item.values)}`);
  }
  lines.push('', `## ${text(FerryBriefingKey.missingTitle)}`, '');
  if (briefing.missing.length === 0) lines.push(text(FerryBriefingKey.noneMissing));
  for (const code of briefing.missing) lines.push(`- ${text(FerryBriefingKey.missing(code))}`);
  if (plan.warnings.length > 0) {
    lines.push('', `## ${text(FerryBriefingKey.warningsTitle)}`, '');
    for (const warning of plan.warnings) {
      lines.push(`- ${text(FerryBriefingKey.warning(warning.code), { ident: warning.ident })}`);
    }
  }
  return lines.join('\n');
}

/** A ferry plan with its two ends, the profile it was planned for and its briefing. */
export interface FerryPlanView extends FerryPlan {
  readonly departure: FerryEnd;
  readonly destination: FerryEnd;
  readonly profile: {
    readonly id: string;
    readonly name: string;
    readonly fuelUnit: FuelUnit;
    readonly missing: readonly RequiredPerformance[];
  };
  /** Every assumption and every value the profile lacks (the Ferry Flight Briefing). */
  readonly briefing: FerryBriefing;
}

export interface FerryEnd {
  readonly ident: string;
  readonly name: string;
  readonly latitude: number;
  readonly longitude: number;
  readonly isoCountry: string | null;
}
