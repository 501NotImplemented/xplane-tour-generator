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
  TourLimit,
  LandingSource,
  PreferredSource,
  WarningCode,
  type GeneratorRequest,
  type LastLanding,
  type UkrainianAirfields,
  type GeneratorRequestInput,
  type RouteCandidate,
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
  /** Stops only at airports not yet visited (X-Plane's logbook, recorded flights). */
  readonly avoidVisited: boolean;
  /** Prefer the airfields of the XPlaneUkrainianAirfields repository as stops. */
  readonly preferUkrainianAirfields: boolean;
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
  avoidVisited: false,
  preferUkrainianAirfields: false,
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
    preferUkrainianAirfields: preset.preferredSource === PreferredSource.ukrainianAirfields,
    ...(request.avoidHubs === undefined ? {} : { avoidHubs: request.avoidHubs }),
  };
}

const positive = (text: string): number | undefined => {
  const value = Number(text);
  return text.trim() !== '' && Number.isFinite(value) && value > 0 ? value : undefined;
};

/**
 * The request for the server; `departureCountry` is needed only for
 * `sameCountry`, `visited` only for `avoidVisited`.
 */
export function toRequestBody(
  form: GeneratorForm,
  departureCountry: string | null | undefined,
  visited: readonly string[] = [],
  preferred: readonly string[] = [],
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
    ...(form.avoidVisited && visited.length > 0 ? { avoided: [...visited] } : {}),
    ...(form.preferUkrainianAirfields && preferred.length > 0
      ? { preferred: [...new Set(preferred)] }
      : {}),
    ...(form.plannedAt === '' ? {} : { plannedAt: `${form.plannedAt}:00Z` }),
    ...(seed === '' ? {} : { seed: /^\d+$/.test(seed) ? Number(seed) : seed }),
  };
}

const DayLength = 'YYYY-MM-DD'.length;

/** "824 airfields, 717 installed", or why there are none. */
export function ukrainianAirfieldsText(source: UkrainianAirfields, t: TFunction): string {
  if (source.repository === null) return t(CommonKey.generatorUaNoFolder);
  if (source.problem !== null) return t(CommonKey.generatorUaNotFound);
  return t(CommonKey.generatorUaCount, {
    count: source.airfields.length,
    installed: source.airfields.filter((airfield) => airfield.installed).length,
  });
}

/** "Your last landing: EDFE, 2027-06-16 (X-Plane logbook)". */
export function lastLandingText(landing: LastLanding, t: TFunction): string {
  return t(CommonKey.generatorContinueHint, {
    ident: landing.ident,
    date: landing.at.slice(0, DayLength),
    source: t(
      landing.source === LandingSource.logbook
        ? CommonKey.generatorSourceLogbook
        : CommonKey.generatorSourceRecorder,
    ),
  });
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
    case WarningCode.simulationOnly:
      return t(CommonKey.generatorSimulationOnly);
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

/** Tells candidates of different requests and routes apart. */
export function candidateKey(
  request: GeneratorRequest,
  candidate: RouteCandidate,
  index: number,
): string {
  const route = candidate.airports.map((airport) => airport.ident).join('-');
  return `${request.seed}|${request.plannedAt}|${index}|${route}`;
}

/** How many countries a default name lists before it stops. */
const NamedCountries = 3;

/** The route's countries in the order it reaches them, named in the UI language. */
function routeCountries(candidate: RouteCandidate, language: string): string | undefined {
  const codes = [
    ...new Set(
      candidate.airports.flatMap((airport) =>
        airport.isoCountry === null ? [] : [airport.isoCountry],
      ),
    ),
  ];
  if (codes.length === 0 || codes.length > NamedCountries) return undefined;
  let names: Intl.DisplayNames | undefined;
  try {
    names = new Intl.DisplayNames([language], { type: 'region', fallback: 'code' });
  } catch {
    names = undefined;
  }
  return new Intl.ListFormat(language, { type: 'conjunction' }).format(
    codes.map((code) => names?.of(code) ?? code),
  );
}

/**
 * A name a pilot would give the tour: "Germany: loop from Egelsbach",
 * "Ukraine: Kyiv/Zhuliany to Lviv". The idents go to the description.
 */
export function defaultTourName(
  candidate: RouteCandidate,
  topology: RouteTopology,
  t: TFunction,
  language: string,
): string {
  const first = candidate.airports[0];
  const last = candidate.airports[candidate.airports.length - 1];
  if (first === undefined || last === undefined) return '';
  const route =
    topology === RouteTopology.radialLoop
      ? t(CommonKey.generatorNameLoop, { name: first.name })
      : t(CommonKey.generatorNamePointToPoint, { from: first.name, to: last.name });
  const countries = routeCountries(candidate, language);
  const name =
    countries === undefined ? route : t(CommonKey.generatorNameInCountry, { countries, route });
  return name.slice(0, TourLimit.maxNameLength);
}

/**
 * Every airport of the route with its ident and name. The tour's numbers are
 * shown from its own data, so they are not repeated here.
 */
export function defaultTourDescription(candidate: RouteCandidate): string {
  return candidate.airports
    .map((airport) => `${airport.ident} ${airport.name}`)
    .join(' → ')
    .slice(0, TourLimit.maxDescriptionLength);
}
