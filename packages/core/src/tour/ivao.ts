/**
 * A tour leg as an IVAO flight plan (plan, section 22, "IVAO flight plan
 * for a tour leg"). IVAO documents a link that opens its flight plan form
 * filled in (https://wiki.ivao.aero/en/home/devops/api/flightplan, read
 * 2026-12-11): GET https://fpl.ivao.aero/flight-plans/create with the
 * plan as base64 JSON in `flightPlan`. The pilot signs in there and files
 * it; the app never files or signs in on the pilot's behalf. IVAO is named
 * only as a plain reference.
 *
 * Only what the tour knows is filled: rules, type of flight (general
 * aviation), aircraft type from the pilot's Little Navmap profile, wake
 * category for the classes that are surely light, airports, off-block
 * time, speed, level, route, time en route, two alternates, remarks. The
 * equipment, endurance and persons on board are the pilot's to give.
 */
import { AircraftClassId } from '../generator/generator.constants';
import { legCruiseFeet } from './lnmpln';
import { FlightRules } from './tour.constants';
import type { Tour, TourStop } from './tour-types';

export const IvaoFlightPlanUrl = 'https://fpl.ivao.aero/flight-plans/create';

/** The fields of IVAO's flight plan link that the app fills. */
export interface IvaoFlightPlan {
  readonly flightRules: 'I' | 'V';
  readonly flightType: 'G';
  readonly aircraftNumber: 1;
  readonly aircraftId?: string;
  readonly aircraftWakeTurbulence?: 'L' | 'M';
  readonly departureId: string;
  /** Seconds after 0000 UTC. */
  readonly departureTime: number;
  readonly cruisingSpeedType: 'N';
  readonly cruisingSpeed: number;
  /** A: hundreds of feet; F: flight level. */
  readonly altitudeType: 'A' | 'F';
  readonly altitude: number;
  readonly route: string;
  readonly arrivalId: string;
  /** Seconds. */
  readonly eet: number;
  readonly alternativeId?: string;
  readonly alternative2Id?: string;
  readonly remarks: string;
}

const IcaoAirport = /^[A-Z]{4}$/;
/** An ICAO aircraft type designator: A320, C172, B38M. */
const IcaoType = /^[A-Z][A-Z0-9]{1,3}$/;
/** ICAO's "no designator": the airport is named in the remarks instead. */
const NoIdent = 'ZZZZ';
/** Levels from here up are filed as flight levels; below, as altitudes. */
const FlightLevelFromFeet = 18_000;
const HundredFeet = 100;
const SecondsPerMinute = 60;
const MinutesPerHour = 60;
const MaxRemarks = 200;
const DateDigits = 2;
const YearDigits = 2;
/** IVAO takes only a departure in the future: time left to fill in the rest and file. */
const FilingLeadMinutes = 30;
const DepartureStepMinutes = 5;
const MillisecondsPerMinute = 60_000;
const MinutesPerDegree = 60;
const LatitudeDegreeDigits = 2;
const LongitudeDegreeDigits = 3;

/** Classes that are light whatever the aircraft (under 7,000 kg). */
const LightClasses: ReadonlySet<AircraftClassId> = new Set([
  AircraftClassId.ultralight,
  AircraftClassId.stol,
  AircraftClassId.lightPiston,
  AircraftClassId.turboprop,
  AircraftClassId.seaplane,
  AircraftClassId.helicopter,
]);

/**
 * Cyrillic letters in Latin, by Ukraine's national transliteration (2010)
 * with the Russian letters it lacks: a plan wants Latin text.
 */
const CyrillicLatin: Readonly<Record<string, string>> = {
  а: 'a',
  б: 'b',
  в: 'v',
  г: 'h',
  ґ: 'g',
  д: 'd',
  е: 'e',
  є: 'ie',
  ж: 'zh',
  з: 'z',
  и: 'y',
  і: 'i',
  ї: 'i',
  й: 'i',
  к: 'k',
  л: 'l',
  м: 'm',
  н: 'n',
  о: 'o',
  п: 'p',
  р: 'r',
  с: 's',
  т: 't',
  у: 'u',
  ф: 'f',
  х: 'kh',
  ц: 'ts',
  ч: 'ch',
  ш: 'sh',
  щ: 'shch',
  ь: '',
  ю: 'iu',
  я: 'ia',
  ё: 'e',
  ы: 'y',
  э: 'e',
  ъ: '',
  '’': '',
  "'": '',
};

/** Plain ASCII in capitals, as a flight plan wants it: "Київ – Львів" → "KYIV - LVIV". */
function planText(text: string): string {
  return [...text.toLocaleLowerCase('uk')]
    .map((letter) => CyrillicLatin[letter] ?? letter)
    .join('')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[‐-―]/g, '-')
    .replace(/[^\x20-\x7e]/g, '')
    .replace(/[()=]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();
}

const pad = (value: number, digits: number) => String(value).padStart(digits, '0');

/** A point as a flight plan's route writes it: degrees and minutes, 4724N01143E. */
export function icaoRoutePoint(latitude: number, longitude: number): string {
  const part = (value: number, degreeDigits: number, positive: string, negative: string) => {
    const minutes = Math.round(Math.abs(value) * MinutesPerDegree);
    return `${pad(Math.floor(minutes / MinutesPerDegree), degreeDigits)}${pad(
      minutes % MinutesPerDegree,
      DateDigits,
    )}${value < 0 ? negative : positive}`;
  };
  return (
    part(latitude, LatitudeDegreeDigits, 'N', 'S') +
    part(longitude, LongitudeDegreeDigits, 'E', 'W')
  );
}

/** A place name as one word of a route: "Velyki Mosty" → "VELYKI-MOSTY". */
export function routePlaceName(name: string): string {
  return planText(name)
    .replace(/[^A-Z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

/**
 * A leg flown by sight: direct from the departure through its waypoints.
 * A point with a settlement's name (the nearest one, looked up by the
 * caller) is filed by that name, as a pilot tells a VFR route: "DCT
 * NOVYI-OLEKSYNETS DCT BRODY". One without is written as coordinates
 * (ICAO Doc 4444, appendix 2, item 15; no DCT between two coordinates).
 * Without waypoints: DCT.
 */
function waypointRoute(leg: Tour['legs'][number], places: readonly (string | undefined)[]): string {
  const words = ['DCT'];
  let afterCoordinates = false;
  (leg.waypoints ?? []).forEach((waypoint, index) => {
    const name = places[index] === undefined ? '' : routePlaceName(places[index]);
    const coordinates = name === '';
    // DCT between named points, none between two coordinates.
    if (words.length > 1 && !(coordinates && afterCoordinates)) words.push('DCT');
    words.push(coordinates ? icaoRoutePoint(waypoint.latitude, waypoint.longitude) : name);
    afterCoordinates = coordinates;
  });
  return words.join(' ');
}

/** What the caller found for the plan beyond the tour itself. */
export interface IvaoPlanExtras {
  /**
   * Alternates near the destination, best first, for a leg that has fewer
   * than two of its own (an imported tour keeps none).
   */
  readonly alternates?: readonly string[];
  /** The nearest settlement of each of the leg's waypoints, in their order (VFR). */
  readonly places?: readonly (string | undefined)[];
}

/** The planned departure; when it is past or too close to file, the soonest one that is not. */
function filedDeparture(planned: Date, now: Date): Date {
  const earliest = now.getTime() + FilingLeadMinutes * MillisecondsPerMinute;
  if (planned.getTime() >= earliest) return planned;
  const step = DepartureStepMinutes * MillisecondsPerMinute;
  return new Date(Math.ceil(earliest / step) * step);
}

/** The leg's plan for IVAO's form; undefined when the tour has no such leg. */
export function ivaoFlightPlan(
  tour: Tour,
  legIndex: number,
  now: Date,
  extras: IvaoPlanExtras = {},
): IvaoFlightPlan | undefined {
  const leg = tour.legs[legIndex];
  const from = tour.stops[legIndex] as TourStop | undefined;
  const to = tour.stops[legIndex + 1] as TourStop | undefined;
  if (leg === undefined || from === undefined || to === undefined) return undefined;
  const ifr = tour.rules.flightRules === FlightRules.ifr || leg.ifr !== undefined;
  const feet =
    leg.ifr?.cruiseFeet ?? legCruiseFeet(from, to, leg, ifr ? FlightRules.ifr : FlightRules.vfr);
  const departs = filedDeparture(new Date(leg.departAt), now);
  const type = tour.aircraft.performance?.aircraftType?.trim().toUpperCase() ?? '';
  const remarks: string[] = [];
  const airport = (stop: TourStop, label: 'DEP' | 'DEST') => {
    if (IcaoAirport.test(stop.ident)) return stop.ident;
    remarks.push(`${label}/${planText(`${stop.ident} ${stop.name}`)}`);
    return NoIdent;
  };
  const departureId = airport(from, 'DEP');
  const arrivalId = airport(to, 'DEST');
  const dof = `${String(departs.getUTCFullYear()).slice(-YearDigits)}${pad(
    departs.getUTCMonth() + 1,
    DateDigits,
  )}${pad(departs.getUTCDate(), DateDigits)}`;
  remarks.push(`DOF/${dof}`);
  remarks.push(
    `RMK/${planText(`${tour.name} leg ${legIndex + 1} of ${tour.legs.length}`)} X-PLANE TOUR GENERATOR`,
  );
  // The leg's own alternates first, then the ones found near the destination.
  const alternates = [
    ...new Set(
      [...leg.alternates.map((alternate) => alternate.ident), ...(extras.alternates ?? [])].filter(
        (ident) => IcaoAirport.test(ident) && ident !== arrivalId && ident !== departureId,
      ),
    ),
  ];
  const flightLevel = feet >= FlightLevelFromFeet;
  return {
    flightRules: ifr ? 'I' : 'V',
    flightType: 'G',
    aircraftNumber: 1,
    ...(IcaoType.test(type) ? { aircraftId: type } : {}),
    ...(LightClasses.has(tour.aircraft.classId) ? { aircraftWakeTurbulence: 'L' as const } : {}),
    departureId,
    departureTime:
      (departs.getUTCHours() * MinutesPerHour + departs.getUTCMinutes()) * SecondsPerMinute,
    cruisingSpeedType: 'N',
    cruisingSpeed: Math.round(
      tour.aircraft.performance?.cruiseKts ?? tour.aircraft.profile.cruiseKts,
    ),
    altitudeType: flightLevel ? 'F' : 'A',
    altitude: Math.round(feet / HundredFeet),
    route: leg.ifr?.routeString.trim() || waypointRoute(leg, extras.places ?? []),
    arrivalId,
    eet: Math.round(leg.minutes) * SecondsPerMinute,
    ...(alternates[0] === undefined ? {} : { alternativeId: alternates[0] }),
    ...(alternates[1] === undefined ? {} : { alternative2Id: alternates[1] }),
    remarks: remarks.join(' ').slice(0, MaxRemarks),
  };
}

/** The link that opens IVAO's flight plan form with the plan filled in. */
export function ivaoFlightPlanLink(plan: IvaoFlightPlan): string {
  // The plan is plain ASCII, so btoa takes it as it is.
  const encoded = btoa(JSON.stringify(plan));
  return `${IvaoFlightPlanUrl}?${new URLSearchParams({ flightPlan: encoded })}`;
}
