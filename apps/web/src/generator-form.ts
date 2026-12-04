/**
 * The generator card's form (M3) and the words for what comes back: kept
 * apart from the component so they can be tested without a page.
 */
import type { TFunction } from 'i18next';
import {
  AircraftClassId,
  AircraftClasses,
  CommonKey,
  GeneratorLimit,
  GeneratorProblem,
  RouteTopology,
  TestPresetId,
  WarningCode,
  type GeneratorRequestInput,
  type RouteWarning,
  type TestPreset,
} from '@xtour/core';

export interface GeneratorForm {
  readonly topology: RouteTopology;
  readonly departure: string;
  readonly destination: string;
  readonly stops: number;
  readonly aircraftClass: AircraftClassId;
  /** Empty: the server draws a new seed. Digits: that seed. Text: a seed made from it. */
  readonly seed: string;
  /** "YYYY-MM-DDTHH:mm" in UTC (a datetime-local field); empty: now. */
  readonly plannedAt: string;
  /** Nautical miles; empty: no limit. */
  readonly maxTotalNm: string;
  readonly maxRadiusNm: string;
  readonly avoidHubs: boolean;
  readonly allowClosed: boolean;
  readonly allowMilitary: boolean;
  /** Stops and alternates only in the departure's country. */
  readonly sameCountry: boolean;
}

export const DefaultGeneratorForm: GeneratorForm = {
  topology: RouteTopology.radialLoop,
  departure: '',
  destination: '',
  stops: GeneratorLimit.defaultStops,
  aircraftClass: AircraftClassId.lightPiston,
  seed: '',
  plannedAt: '',
  maxTotalNm: '',
  maxRadiusNm: '',
  avoidHubs: AircraftClasses[AircraftClassId.lightPiston].avoidHubs,
  allowClosed: false,
  allowMilitary: false,
  sameCountry: false,
};

/** "2027-01-15T18:30:00.000Z" → "2027-01-15T18:30" (the field's format). */
const MinutePrecision = 'YYYY-MM-DDTHH:mm'.length;

/** A new aircraft class brings its own default for avoiding hubs. */
export function withAircraftClass(
  form: GeneratorForm,
  aircraftClass: AircraftClassId,
): GeneratorForm {
  return { ...form, aircraftClass, avoidHubs: AircraftClasses[aircraftClass].avoidHubs };
}

/**
 * The form filled from a test preset. The presets keep to the country of
 * their base, which the form says as "stay in the departure's country".
 */
export function fromPreset(preset: TestPreset): GeneratorForm {
  const request = preset.request;
  return {
    ...withAircraftClass(DefaultGeneratorForm, request.aircraftClass),
    topology: request.topology,
    departure: request.departure,
    destination: request.destination ?? '',
    stops: request.stops,
    seed: request.seed === undefined ? '' : String(request.seed),
    plannedAt: request.plannedAt?.slice(0, MinutePrecision) ?? '',
    allowClosed: request.allowClosed ?? false,
    sameCountry: (request.countries?.length ?? 0) > 0,
    ...(request.avoidHubs === undefined ? {} : { avoidHubs: request.avoidHubs }),
  };
}

const positive = (text: string): number | undefined => {
  const value = Number(text);
  return text.trim() !== '' && Number.isFinite(value) && value > 0 ? value : undefined;
};

/** The request for the server; `departureCountry` is needed only for `sameCountry`. */
export function toRequestBody(
  form: GeneratorForm,
  departureCountry: string | null | undefined,
): GeneratorRequestInput {
  const seed = form.seed.trim();
  const destination = form.destination.trim().toUpperCase();
  const loop = form.topology === RouteTopology.radialLoop;
  const maxTotalNm = positive(form.maxTotalNm);
  const maxRadiusNm = loop ? positive(form.maxRadiusNm) : undefined;
  return {
    topology: form.topology,
    departure: form.departure.trim().toUpperCase(),
    ...(!loop && destination !== '' ? { destination } : {}),
    stops: form.stops,
    aircraftClass: form.aircraftClass,
    avoidHubs: form.avoidHubs,
    allowClosed: form.allowClosed,
    allowMilitary: form.allowMilitary,
    ...(maxTotalNm === undefined ? {} : { maxTotalNm }),
    ...(maxRadiusNm === undefined ? {} : { maxRadiusNm }),
    ...(form.sameCountry && departureCountry ? { countries: [departureCountry] } : {}),
    ...(form.plannedAt === '' ? {} : { plannedAt: `${form.plannedAt}:00Z` }),
    ...(seed === '' ? {} : { seed: /^\d+$/.test(seed) ? Number(seed) : seed }),
  };
}

export interface RouteStop {
  readonly ident: string;
  /** Absent for a loop's return to its base, whose name was already given. */
  readonly name?: string;
}

/** The stops of a route with their names: each airport is named once. */
export function routeStops(candidate: {
  readonly airports: readonly { readonly ident: string; readonly name: string }[];
}): RouteStop[] {
  const named = new Set<string>();
  return candidate.airports.map(({ ident, name }) => {
    if (named.has(ident)) return { ident };
    named.add(ident);
    return { ident, name };
  });
}

export function warningText(warning: RouteWarning, t: TFunction): string {
  const leg = (warning.leg ?? 0) + 1;
  switch (warning.code) {
    case WarningCode.noAlternate:
      return t(CommonKey.generatorWarningNoAlternate, { leg, radius: warning.radiusNm });
    case WarningCode.hubUsed:
      return t(CommonKey.generatorWarningHubUsed, { ident: warning.ident });
    case WarningCode.closedAirport:
      return t(CommonKey.generatorWarningClosed, { ident: warning.ident });
    case WarningCode.darkLeg:
      return t(CommonKey.generatorWarningDark, { leg });
    case WarningCode.militaryAirport:
      return t(CommonKey.generatorWarningMilitary, { ident: warning.ident });
    case WarningCode.unsuitableAirport:
      return t(CommonKey.generatorWarningUnsuitable, { ident: warning.ident });
    case WarningCode.legTooLong:
      return t(CommonKey.generatorWarningLegTooLong, { leg, limit: warning.limitNm });
    case WarningCode.legTooShort:
      return t(CommonKey.generatorWarningLegTooShort, { leg, limit: warning.limitNm });
  }
}

const ProblemKeys: Readonly<Record<GeneratorProblem, CommonKey>> = {
  [GeneratorProblem.unknownDeparture]: CommonKey.generatorProblemUnknownDeparture,
  [GeneratorProblem.unknownDestination]: CommonKey.generatorProblemUnknownDestination,
  [GeneratorProblem.noDestination]: CommonKey.generatorProblemNoDestination,
  [GeneratorProblem.departureUnsuitable]: CommonKey.generatorProblemDepartureUnsuitable,
  [GeneratorProblem.noRoute]: CommonKey.generatorProblemNoRoute,
};

export function problemKey(problem: GeneratorProblem): CommonKey {
  return ProblemKeys[problem];
}

export const AircraftClassKeys: Readonly<Record<AircraftClassId, CommonKey>> = {
  [AircraftClassId.stol]: CommonKey.generatorClassStol,
  [AircraftClassId.lightPiston]: CommonKey.generatorClassLightPiston,
  [AircraftClassId.turboprop]: CommonKey.generatorClassTurboprop,
  [AircraftClassId.regionalTurboprop]: CommonKey.generatorClassRegionalTurboprop,
  [AircraftClassId.jet]: CommonKey.generatorClassJet,
};

export const PresetKeys: Readonly<Record<TestPresetId, CommonKey>> = {
  [TestPresetId.alaska]: CommonKey.generatorPresetAlaska,
  [TestPresetId.ukraine]: CommonKey.generatorPresetUkraine,
  [TestPresetId.germany]: CommonKey.generatorPresetGermany,
};
