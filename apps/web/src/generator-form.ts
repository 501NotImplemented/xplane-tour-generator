/**
 * The generator card's form (M3) and the words for what comes back: kept
 * apart from the component so they can be tested without a page.
 */
import type { TFunction } from 'i18next';
import {
  AircraftClassId,
  AircraftClasses,
  CommonKey,
  CustomsCountries,
  GeneratorLimit,
  GeneratorProblem,
  RouteTopology,
  TestPresetId,
  TourLimit,
  type TourEvent,
  LandingSource,
  WarningCode,
  type GeneratorRequest,
  type LastLanding,
  type GeneratorRequestInput,
  type RouteCandidate,
  type LnmRunwayType,
  type RouteWarning,
  type TestPreset,
  EventCatalog,
  FolderScenery,
  type CatalogEvent,
  type MustPassPoint,
  type TourWaypoint,
} from '@xtour/core';
import { PersonalFeatures } from './personal';
import { countryName } from './rule-text';

export interface GeneratorForm {
  readonly topology: RouteTopology;
  readonly departure: string;
  readonly destination: string;
  /** An event at the destination (point to point): name, dates, website; '' when none. */
  readonly eventName: string;
  readonly eventStart: string;
  readonly eventEnd: string;
  readonly eventUrl: string;
  /** The year's arrival procedure, a link; '' when none. */
  readonly eventArrivalUrl: string;
  /** The event's overflow airports, as typed (idents); '' when none. */
  readonly eventAlternates: string;
  /** Stops, or the number of spokes of a hub and spoke tour. */
  readonly stops: number;
  /** Hub and spoke: stops on each spoke. */
  readonly spokeStops: number;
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
  /** Prefer the personal source's airports as stops (src/personal.ts). */
  readonly preferPersonal: boolean;
  /** Clear customs at the border: on by default, it is more realistic. */
  readonly clearCustoms: boolean;
  /** Prefer routes past well-known sights: on by default. */
  readonly preferSights: boolean;
  /** Airports whose scenery is downloaded, not installed: preferred by default. */
  readonly folderScenery: FolderScenery;
  /** Places to fly over, one per line as leg waypoints are written (rule-form.ts). */
  readonly mustPass: string;
}

export const DefaultGeneratorForm: GeneratorForm = {
  topology: RouteTopology.radialLoop,
  departure: '',
  destination: '',
  eventName: '',
  eventStart: '',
  eventEnd: '',
  eventUrl: '',
  eventArrivalUrl: '',
  eventAlternates: '',
  stops: GeneratorLimit.defaultStops,
  spokeStops: GeneratorLimit.defaultSpokeStops,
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
  preferPersonal: false,
  clearCustoms: true,
  preferSights: true,
  folderScenery: FolderScenery.prefer,
  mustPass: '',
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
    preferPersonal: PersonalFeatures && preset.id === TestPresetId.ukraine,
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
  /** The "fly over" lines, looked up (resolve-waypoints.ts). */
  mustPass: readonly MustPassPoint[] = [],
): GeneratorRequestInput {
  const seed = form.seed.trim();
  const destination = form.destination.trim().toUpperCase();
  const pointToPoint = form.topology === RouteTopology.pointToPoint;
  const hub = form.topology === RouteTopology.hubAndSpoke;
  const maxTotalNm = positive(form.maxTotalNm);
  const maxRadiusNm = pointToPoint ? undefined : positive(form.maxRadiusNm);
  return {
    topology: form.topology,
    departure: form.departure.trim().toUpperCase(),
    ...(pointToPoint && destination !== '' ? { destination } : {}),
    ...(pointToPoint ? eventOf(form) : {}),
    stops: form.stops,
    ...(hub ? { spokeStops: form.spokeStops } : {}),
    aircraftClass: form.aircraftClass,
    avoidHubs: form.avoidHubs,
    allowClosed: form.allowClosed,
    allowMilitary: form.allowMilitary,
    clearCustoms: form.clearCustoms,
    preferSights: form.preferSights,
    folderScenery: form.folderScenery,
    ...(mustPass.length === 0 ? {} : { mustPass: [...mustPass] }),
    ...(maxTotalNm === undefined ? {} : { maxTotalNm }),
    ...(maxRadiusNm === undefined ? {} : { maxRadiusNm }),
    ...(form.sameCountry && departureCountry ? { countries: [departureCountry] } : {}),
    ...(form.avoidVisited && visited.length > 0 ? { avoided: [...visited] } : {}),
    ...(form.preferPersonal && preferred.length > 0 ? { preferred: [...new Set(preferred)] } : {}),
    ...(form.plannedAt === '' ? {} : { plannedAt: `${form.plannedAt}:00Z` }),
    ...(seed === '' ? {} : { seed: /^\d+$/.test(seed) ? Number(seed) : seed }),
  };
}

/**
 * Surprise Me's request: the aircraft class and the limits of the form; the
 * base only when one is typed. The seed is always new: each press is a new
 * surprise, and the form then holds what was drawn.
 */
export function toSurpriseBody(
  form: GeneratorForm,
  departureCountry: string | null | undefined,
  visited: readonly string[] = [],
  preferred: readonly string[] = [],
): {
  aircraftClass: AircraftClassId;
  departure?: string;
  countries?: string[];
  avoidHubs: boolean;
  allowClosed: boolean;
  allowMilitary: boolean;
  clearCustoms: boolean;
  preferSights: boolean;
  folderScenery: FolderScenery;
  avoided?: string[];
  preferred?: string[];
  plannedAt?: string;
} {
  const departure = form.departure.trim().toUpperCase();
  return {
    aircraftClass: form.aircraftClass,
    ...(departure === '' ? {} : { departure }),
    ...(form.sameCountry && departureCountry ? { countries: [departureCountry] } : {}),
    avoidHubs: form.avoidHubs,
    allowClosed: form.allowClosed,
    allowMilitary: form.allowMilitary,
    clearCustoms: form.clearCustoms,
    preferSights: form.preferSights,
    folderScenery: form.folderScenery,
    ...(form.avoidVisited && visited.length > 0 ? { avoided: [...visited] } : {}),
    ...(form.preferPersonal && preferred.length > 0 ? { preferred: [...new Set(preferred)] } : {}),
    ...(form.plannedAt === '' ? {} : { plannedAt: `${form.plannedAt}:00Z` }),
  };
}

/** The event part of a request: only with a name and both dates. */
export function eventOf(form: GeneratorForm): { event?: TourEvent } {
  const name = form.eventName.trim();
  if (name === '' || form.eventStart === '' || form.eventEnd === '') return {};
  const url = form.eventUrl.trim();
  const arrival = form.eventArrivalUrl.trim();
  const alternates = identList(form.eventAlternates);
  return {
    event: {
      name,
      url: url === '' ? null : url,
      startDate: form.eventStart,
      endDate: form.eventEnd,
      ...(arrival === '' ? {} : { arrivalUrl: arrival }),
      ...(alternates.length === 0 ? {} : { alternates }),
    },
  };
}

/**
 * The form flying to a calendar event: its airport as the destination, its
 * name, website and dates. An event without published dates clears them,
 * for the pilot to give from the event's website.
 */
export function withCatalogEvent(form: GeneratorForm, event: CatalogEvent): GeneratorForm {
  return {
    ...form,
    destination: event.ident,
    eventName: event.name,
    eventUrl: event.url ?? '',
    eventStart: event.startDate ?? '',
    eventEnd: event.endDate ?? '',
    eventArrivalUrl: event.arrivalUrl ?? '',
    eventAlternates: (event.alternates ?? []).join(' '),
  };
}

/** The event in the form, to keep in the pilot's own list; undefined without a name or airport. */
export function ownEventOf(
  form: GeneratorForm,
): { name: string; ident: string; startDate?: string; endDate?: string; url?: string } | undefined {
  const name = form.eventName.trim();
  const ident = form.destination.trim().toUpperCase();
  if (name === '' || ident === '') return undefined;
  const url = form.eventUrl.trim();
  const dated = form.eventStart !== '' && form.eventEnd !== '';
  return {
    name,
    ident,
    ...(dated ? { startDate: form.eventStart, endDate: form.eventEnd } : {}),
    ...(url === '' ? {} : { url }),
  };
}

/** Airport idents as typed (fly-in bases, overflow airports): split by spaces or commas, each once. */
export function identList(text: string): string[] {
  const idents = text
    .split(/[\s,;]+/u)
    .map((ident) => ident.trim().toUpperCase())
    .filter((ident) => ident !== '');
  return [...new Set(idents)];
}

/** An event the pilot added, not one of the built-in catalog. */
export function isOwnEvent(event: CatalogEvent): boolean {
  return !EventCatalog.some((entry) => entry.id === event.id);
}

/** The form holding what a request (a surprise) chose, to make it again or change it. */
export function withRequest(form: GeneratorForm, request: GeneratorRequest): GeneratorForm {
  return {
    ...form,
    topology: request.topology,
    departure: request.departure,
    destination: request.destination ?? '',
    eventName: request.event?.name ?? '',
    eventStart: request.event?.startDate ?? '',
    eventEnd: request.event?.endDate ?? '',
    eventUrl: request.event?.url ?? '',
    eventArrivalUrl: request.event?.arrivalUrl ?? '',
    eventAlternates: (request.event?.alternates ?? []).join(' '),
    stops: request.stops,
    spokeStops: request.spokeStops ?? GeneratorLimit.defaultSpokeStops,
    clearCustoms: request.clearCustoms ?? form.clearCustoms,
    // A request made before the option existed was scored without sights.
    preferSights: request.preferSights === true,
    folderScenery: request.folderScenery ?? form.folderScenery,
    mustPass: (request.mustPass ?? []).map(mustPassLine).join('\n'),
    seed: String(request.seed),
    plannedAt: request.plannedAt.slice(0, MinutePrecision),
  };
}

/** Decimals of a place picked on the map: about 10 m. */
const PickedDecimals = 4;

/** A place to fly over as a line of the field: "50.4501 30.5234 2". */
export function mustPassLine(point: MustPassPoint): string {
  const where = `${point.latitude.toFixed(PickedDecimals)} ${point.longitude.toFixed(PickedDecimals)}`;
  return point.radiusNm == null ? where : `${where} ${point.radiusNm}`;
}

/** The field with a place picked on the map added as a new line. */
export function withPickedPoint(form: GeneratorForm, point: MustPassPoint): GeneratorForm {
  const text = form.mustPass.trimEnd();
  return {
    ...form,
    mustPass: text === '' ? mustPassLine(point) : `${text}\n${mustPassLine(point)}`,
  };
}

/** Waypoints looked up from the field, as places to fly over; actions are not places. */
export function mustPassOf(waypoints: readonly TourWaypoint[]): MustPassPoint[] {
  return waypoints
    .filter((waypoint) => waypoint.action === undefined)
    .map(({ ident, name, latitude, longitude, radiusNm }) => ({
      ident,
      name,
      latitude,
      longitude,
      radiusNm,
    }));
}

const DayLength = 'YYYY-MM-DD'.length;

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
    case WarningCode.notInXPlane:
      return t(CommonKey.generatorWarningNotInXPlane, { ident: warning.ident });
    case WarningCode.unsuitableAirport:
      return warning.aircraftName === undefined
        ? t(CommonKey.generatorWarningUnsuitable, { ident: warning.ident })
        : t(CommonKey.generatorWarningRunway, {
            ident: warning.ident,
            aircraft: warning.aircraftName,
            need: runwayNeedText(warning.runwayType ?? null, warning.needMeters ?? null, t),
            have:
              (warning.longestMeters ?? 0) > 0
                ? t(CommonKey.generatorRunwayHave, lengths(warning.longestMeters ?? 0))
                : t(CommonKey.generatorRunwayHaveNone),
          });
    case WarningCode.legTooLong:
      return t(CommonKey.generatorWarningLegTooLong, { leg, limit: warning.limitNm });
    case WarningCode.legTooShort:
      return t(CommonKey.generatorWarningLegTooShort, { leg, limit: warning.limitNm });
    case WarningCode.simulationOnly:
      return t(CommonKey.generatorSimulationOnly);
    case WarningCode.customsMissing:
      return t(CommonKey.generatorWarningCustomsMissing, { leg, ident: warning.ident });
    case WarningCode.customsNotCovered:
      return t(CommonKey.generatorWarningCustomsNotCovered, { leg, country: warning.ident });
  }
}

const FeetPerMeter = 3.28084;
const lengths = (meters: number) => ({
  meters: Math.round(meters),
  feet: Math.round(meters * FeetPerMeter),
});

const RunwayTypeKeys: Readonly<Record<LnmRunwayType, CommonKey>> = {
  hard: CommonKey.generatorRunwayTypeHard,
  soft: CommonKey.generatorRunwayTypeSoft,
  water: CommonKey.generatorRunwayTypeWater,
  amphibian: CommonKey.generatorRunwayTypeAmphibian,
};

/** The runway an aircraft needs, as its Little Navmap file says: "a hard runway of 1640 ft…". */
export function runwayNeedText(
  type: LnmRunwayType | null,
  meters: number | null,
  t: TFunction,
): string {
  const typeText = t(type === null ? CommonKey.generatorRunwayTypeAny : RunwayTypeKeys[type]);
  return meters === null
    ? typeText
    : t(CommonKey.generatorRunwayNeedLength, { type: typeText, ...lengths(meters) });
}

/**
 * A runway warning from before runways were checked against the pilot's
 * Little Navmap aircraft: it came from a guessed class, so it is not shown.
 */
const guessedRunway = (warning: RouteWarning): boolean =>
  warning.code === WarningCode.unsuitableAirport && warning.aircraftName === undefined;

/** Warnings that stop a leg being flown as planned; the rest are notes. */
const ProblemCodes: ReadonlySet<WarningCode> = new Set<WarningCode>([
  WarningCode.closedAirport,
  WarningCode.unsuitableAirport,
  WarningCode.customsMissing,
  WarningCode.simulationOnly,
]);

/** Leg warnings said once for several legs ("Legs 1, 2, 4 are shorter…"). */
const GroupedLegKeys: Partial<Record<WarningCode, CommonKey>> = {
  [WarningCode.legTooShort]: CommonKey.generatorWarningLegsTooShort,
  [WarningCode.legTooLong]: CommonKey.generatorWarningLegsTooLong,
  [WarningCode.noAlternate]: CommonKey.generatorWarningLegsNoAlternate,
  [WarningCode.darkLeg]: CommonKey.generatorWarningLegsDark,
};

/** One line of the warnings: the same warning of several legs said once. */
export interface WarningLine {
  readonly key: string;
  readonly problem: boolean;
  readonly text: string;
}

/**
 * The warnings as lines, problems first: a leg warning that repeats
 * with the same limit becomes one line naming its legs.
 */
export function warningLines(warnings: readonly RouteWarning[], t: TFunction): WarningLine[] {
  const groups = new Map<string, RouteWarning[]>();
  for (const warning of warnings.filter((each) => !guessedRunway(each))) {
    const grouped = GroupedLegKeys[warning.code] !== undefined && warning.leg !== undefined;
    const key = grouped
      ? `${warning.code}:${warning.limitNm ?? ''}:${warning.radiusNm ?? ''}`
      : `${warning.code}:${warning.leg ?? ''}:${warning.ident ?? ''}`;
    groups.set(key, [...(groups.get(key) ?? []), warning]);
  }
  const lines = [...groups.entries()].map(([key, members]): WarningLine => {
    const first = members[0] as RouteWarning;
    const groupKey = GroupedLegKeys[first.code];
    const text =
      members.length > 1 && groupKey !== undefined
        ? t(groupKey, {
            legs: members.map((warning) => (warning.leg ?? 0) + 1).join(', '),
            limit: first.limitNm,
            radius: first.radiusNm,
          })
        : warningText(first, t);
    return { key, problem: ProblemCodes.has(first.code), text };
  });
  return [...lines.filter((line) => line.problem), ...lines.filter((line) => !line.problem)];
}

/**
 * The warnings of each leg, for a mark in its row: those about the leg,
 * and those about the airport it lands at.
 */
export function legWarnings(
  warnings: readonly RouteWarning[],
  legs: readonly { readonly to: string }[],
  t: TFunction,
): Map<number, WarningLine[]> {
  const byLeg = new Map<number, WarningLine[]>();
  const add = (index: number, warning: RouteWarning, key: string) =>
    byLeg.set(index, [
      ...(byLeg.get(index) ?? []),
      { key, problem: ProblemCodes.has(warning.code), text: warningText(warning, t) },
    ]);
  warnings.forEach((warning, order) => {
    if (guessedRunway(warning)) return;
    const key = `${warning.code}:${order}`;
    if (warning.leg !== undefined) add(warning.leg, warning, key);
    else if (warning.ident !== undefined) {
      legs.forEach((leg, index) => {
        if (leg.to.toUpperCase() === warning.ident?.toUpperCase()) add(index, warning, key);
      });
    }
  });
  return byLeg;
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
  [AircraftClassId.ultralight]: CommonKey.generatorClassUltralight,
  [AircraftClassId.stol]: CommonKey.generatorClassStol,
  [AircraftClassId.lightPiston]: CommonKey.generatorClassLightPiston,
  [AircraftClassId.turboprop]: CommonKey.generatorClassTurboprop,
  [AircraftClassId.regionalTurboprop]: CommonKey.generatorClassRegionalTurboprop,
  [AircraftClassId.jet]: CommonKey.generatorClassJet,
  [AircraftClassId.seaplane]: CommonKey.generatorClassSeaplane,
  [AircraftClassId.helicopter]: CommonKey.generatorClassHelicopter,
};

export const PresetKeys: Readonly<Record<TestPresetId, CommonKey>> = {
  [TestPresetId.alaska]: CommonKey.generatorPresetAlaska,
  [TestPresetId.alaskaFloats]: CommonKey.generatorPresetAlaskaFloats,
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
/** Home, the field and home again: a one-stop loop, out and back. */
const OutAndBackAirports = 3;

export function defaultTourName(
  candidate: RouteCandidate,
  topology: RouteTopology,
  t: TFunction,
  language: string,
): string {
  const first = candidate.airports[0];
  const last = candidate.airports[candidate.airports.length - 1];
  if (first === undefined || last === undefined) return '';
  const turn = candidate.airports[1];
  const outAndBack =
    topology === RouteTopology.radialLoop && candidate.airports.length === OutAndBackAirports;
  const route =
    outAndBack && turn !== undefined
      ? t(CommonKey.generatorNameHamburger, { name: turn.name })
      : topology === RouteTopology.radialLoop
        ? t(CommonKey.generatorNameLoop, { name: first.name })
        : topology === RouteTopology.hubAndSpoke
          ? t(CommonKey.generatorNameHub, { name: first.name })
          : t(CommonKey.generatorNamePointToPoint, { from: first.name, to: last.name });
  const countries = routeCountries(candidate, language);
  const name =
    countries === undefined ? route : t(CommonKey.generatorNameInCountry, { countries, route });
  // "loop from Innsbruck" opens a name: "Loop from Innsbruck".
  const opened = name.charAt(0).toLocaleUpperCase(language) + name.slice(1);
  return opened.slice(0, TourLimit.maxNameLength);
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

/**
 * The hint of "Clear customs at the border": why it is more realistic, and
 * the countries with a list of airports of entry (elsewhere it cannot check).
 */
export function customsHint(t: TFunction, language: string): string {
  const names = CustomsCountries.map((country) => countryName(country.country, language));
  const countries =
    names.length === 0
      ? t(CommonKey.generatorClearCustomsNone)
      : new Intl.ListFormat(language, { type: 'conjunction' }).format(names);
  return t(CommonKey.generatorClearCustomsHint, { countries });
}
