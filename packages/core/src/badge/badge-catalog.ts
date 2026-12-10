/**
 * The badges (plan, section 22, awards slice 3, part 1): what each counts
 * and its ladder of levels. After Untappd's badges, about flights: a badge
 * has up to six levels, or is earned once; hidden ones are not shown until
 * earned. Names and descriptions are in the locales (`badges.<id>.name`,
 * `badges.<id>.text`), puns in English and Ukrainian.
 *
 * Each badge is a counter fed the pilot's flights (and finished tours) in
 * the order they happened; its value after a flight decides the level, so
 * the flight that crossed a threshold is the one that earned it.
 * Part 1 has the badges the data already allows: airports, aircraft,
 * geography, endurance, tours, seasonal days and hidden places. Landings,
 * night, weather and emergencies come with the richer recorder (part 2).
 */
import { icaoTypeClass } from '../aircraft/icao-aircraft-types';
import { AircraftClassId } from '../generator/generator.constants';
import { continentOf, ContinentCountries } from '../geo/country-continents';
import { capitalCountriesNear } from '../geo/islands';
import {
  BadgeEvidence,
  BadgeFamily,
  BadgeLadder,
  BadgeLimit,
  December,
  Friday,
  GlobeLine,
  LandingPlaces,
  SeasonalDays,
  Thirteenth,
  UkraineRegionOf,
  UkraineRegions,
} from './badge.constants';
import { FailureSystem } from '../flight/flight.constants';
import type { FlightFacts, LandingFacts } from './flight-facts';

/** What a badge needs to know of an airport. */
export interface BadgeAirport {
  readonly latitude: number;
  readonly longitude: number;
  /** land | seaplane-base | heliport */
  readonly kind: string;
  readonly elevationFeet: number;
  readonly isoCountry: string | null;
  readonly isoRegion: string | null;
  readonly airportType: string | null;
  readonly longestRunwayMeters: number | null;
  readonly installedScenery: boolean;
  readonly runways: readonly { readonly kind: string; readonly surface: string }[];
}

export interface BadgeContext {
  readonly airport: (ident: string) => BadgeAirport | undefined;
  /** The island an airport is on (an id), if any; absent: islands are not known. */
  readonly island?: (ident: string) => number | undefined;
}

/** What happened, in order: a flight, or a tour finished. */
export type BadgeItem =
  | { readonly kind: 'flight'; readonly facts: FlightFacts }
  | { readonly kind: 'award'; readonly at: string };

/** Feeds an item, returns the badge's value after it. */
type Counter = (item: BadgeItem, context: BadgeContext) => number;

export interface BadgeDefinition {
  readonly id: string;
  readonly family: BadgeFamily;
  /** Thresholds of the levels; one value for a badge earned once. */
  readonly ladder: readonly number[];
  readonly hidden: boolean;
  /** Only a recorded flight can earn it (a logbook line has no track or real date). */
  readonly trackOnly: boolean;
  /** Earning it gives a printable certificate (part 3). */
  readonly certificate: boolean;
  readonly counter: () => Counter;
}

const Paved = new Set(['asphalt', 'concrete', 'transparent']);
const Unpaved = new Set(['grass', 'dirt', 'gravel']);
const WaterKind = 'water';
const LandKind = 'land';
const SeaplaneBase = 'seaplane-base';
const Heliport = 'heliport';
const LargeAirport = 'large_airport';
const IsoDayLength = 'YYYY-MM-DD'.length;
const MonthStart = 5;
const MonthEnd = 7;
const DayStart = 8;

const flightOf = (item: BadgeItem): FlightFacts | undefined =>
  item.kind === 'flight' ? item.facts : undefined;

/** Month and day of a flight's real local date; undefined for a logbook line. */
function monthDay(facts: FlightFacts): readonly [number, number] | undefined {
  if (facts.localDay === null) return undefined;
  return [
    Number(facts.localDay.slice(MonthStart, MonthEnd)),
    Number(facts.localDay.slice(DayStart, IsoDayLength)),
  ];
}

/** Adds up `amount` of every flight. */
function sum(amount: (facts: FlightFacts, context: BadgeContext) => number): () => Counter {
  return () => {
    let total = 0;
    return (item, context) => {
      const facts = flightOf(item);
      if (facts !== undefined) total += amount(facts, context);
      return total;
    };
  };
}

/** Landings at airports that `fits`. */
const landingsAt = (fits: (airport: BadgeAirport) => boolean): (() => Counter) =>
  sum((facts, context) => {
    if (facts.to === null) return 0;
    const airport = context.airport(facts.to);
    return airport !== undefined && fits(airport) ? facts.landings : 0;
  });

/** Flights that `fit`. */
const flightsThat = (
  fit: (facts: FlightFacts, context: BadgeContext) => boolean,
): (() => Counter) => sum((facts, context) => (fit(facts, context) ? 1 : 0));

/** How many different keys the flights gave. */
function distinct(
  keys: (facts: FlightFacts, context: BadgeContext) => readonly string[],
): () => Counter {
  return () => {
    const seen = new Set<string>();
    return (item, context) => {
      const facts = flightOf(item);
      if (facts !== undefined) for (const key of keys(facts, context)) seen.add(key);
      return seen.size;
    };
  };
}

const landedAirport = (facts: FlightFacts, context: BadgeContext): BadgeAirport | undefined =>
  facts.to === null ? undefined : context.airport(facts.to);

const flownClass = (facts: FlightFacts): AircraftClassId | undefined =>
  facts.aircraftIcao === null ? undefined : icaoTypeClass(facts.aircraftIcao);

const ofClass = (...classes: AircraftClassId[]): (() => Counter) =>
  flightsThat((facts) => {
    const flown = flownClass(facts);
    return flown !== undefined && classes.includes(flown);
  });

const onDays = (days: readonly (readonly [number, number])[]): (() => Counter) =>
  flightsThat((facts) => {
    const today = monthDay(facts);
    return (
      today !== undefined && days.some(([month, day]) => month === today[0] && day === today[1])
    );
  });

const crossedLine = (line: GlobeLine): (() => Counter) =>
  flightsThat((facts) => facts.lines.includes(line));

const passed = (place: string): (() => Counter) =>
  flightsThat((facts) => facts.places.includes(place));

const landedAt = (place: string): (() => Counter) =>
  flightsThat((facts) => facts.to !== null && LandingPlaces[facts.to] === place);

/** Out and back the same day, each way short: the "$100 hamburger". */
function hamburger(): Counter {
  let previous: FlightFacts | undefined;
  let count = 0;
  return (item) => {
    const facts = flightOf(item);
    if (facts === undefined) return count;
    const day = (f: FlightFacts): string => f.localDay ?? f.at.slice(0, IsoDayLength);
    if (
      previous !== undefined &&
      facts.to !== null &&
      previous.to === facts.from &&
      previous.from === facts.to &&
      previous.from !== previous.to &&
      day(previous) === day(facts) &&
      previous.distanceNm <= BadgeLimit.hamburgerNm &&
      facts.distanceNm <= BadgeLimit.hamburgerNm
    ) {
      count += 1;
      previous = undefined;
    } else {
      previous = facts;
    }
    return count;
  };
}

/** Landings of the flight that `fit`. */
const landingsThat = (fit: (landing: LandingFacts) => boolean): (() => Counter) =>
  sum((facts) => (facts.landingDetails ?? []).filter(fit).length);

const greaser = (landing: LandingFacts): boolean =>
  landing.bounces === 0 &&
  landing.sinkRateFpm !== null &&
  landing.sinkRateFpm <= BadgeLimit.greaserFpm;

/** Greasers in a row, across flights: the longest run so far. */
function hatTrick(): Counter {
  let run = 0;
  let best = 0;
  return (item) => {
    const facts = flightOf(item);
    for (const landing of facts?.landingDetails ?? []) {
      if (landing.sinkRateFpm === null) continue;
      run = greaser(landing) ? run + 1 : 0;
      best = Math.max(best, run);
    }
    return best;
  };
}

/** The strongest crosswind of a clean landing so far, knots. */
function strongestCrosswind(): Counter {
  let best = 0;
  return (item) => {
    const facts = flightOf(item);
    if (facts !== undefined && !facts.crashed) {
      for (const landing of facts.landingDetails ?? []) {
        if (landing.bounces === 0 && landing.crosswindKnots !== null)
          best = Math.max(best, landing.crosswindKnots);
      }
    }
    return best;
  };
}

/** An emergency: a failure that began in the air, and a stop with no crash. */
const survived = (facts: FlightFacts, system: FailureSystem): boolean =>
  facts.fullStop === true && (facts.failedInAir ?? []).includes(system);

/** Every engine failed (one of one counts). */
const allEnginesOut = (facts: FlightFacts): boolean =>
  survived(facts, FailureSystem.engine) &&
  facts.engines !== null &&
  facts.engines !== undefined &&
  (facts.enginesFailed ?? 0) >= facts.engines;

const anyEmergency = (facts: FlightFacts): boolean =>
  Object.values(FailureSystem).some((system) => survived(facts, system));

const counts = BadgeLadder.count;
const once = BadgeLadder.once;
const AllClasses = Object.values(AircraftClassId);
const ContinentCount = Object.keys(ContinentCountries).length;
/** The equator, the prime meridian, the date line and a polar circle. */
const LineGroups = 4;

interface Options {
  readonly hidden?: boolean;
  readonly trackOnly?: boolean;
  readonly certificate?: boolean;
}

const badge = (
  id: string,
  family: BadgeFamily,
  ladder: readonly number[],
  counter: () => Counter,
  options: Options = {},
): BadgeDefinition => ({
  id,
  family,
  ladder,
  counter,
  hidden: options.hidden ?? false,
  trackOnly: options.trackOnly ?? false,
  certificate: options.certificate ?? false,
});

const track: Options = { trackOnly: true };
const secret: Options = { hidden: true };
const secretTrack: Options = { hidden: true, trackOnly: true };

export const BadgeCatalog: readonly BadgeDefinition[] = [
  // Airports.
  badge(
    'grass-roots',
    BadgeFamily.airports,
    counts,
    landingsAt(
      (airport) =>
        airport.runways.some((runway) => runway.kind === LandKind && Unpaved.has(runway.surface)) &&
        !airport.runways.some((runway) => Paved.has(runway.surface)),
    ),
  ),
  badge(
    'splashdown',
    BadgeFamily.airports,
    counts,
    landingsAt(
      (airport) =>
        airport.kind === SeaplaneBase ||
        (airport.runways.length > 0 &&
          airport.runways.every((runway) => runway.kind === WaterKind)),
    ),
  ),
  badge(
    'helipad',
    BadgeFamily.airports,
    counts,
    landingsAt((airport) => airport.kind === Heliport),
  ),
  badge(
    'thin-air',
    BadgeFamily.airports,
    counts,
    landingsAt((airport) => airport.elevationFeet >= BadgeLimit.highAirportFeet),
  ),
  badge(
    'postage-stamp',
    BadgeFamily.airports,
    counts,
    landingsAt(
      (airport) =>
        airport.kind === LandKind &&
        airport.longestRunwayMeters !== null &&
        airport.longestRunwayMeters < BadgeLimit.shortRunwayMeters,
    ),
  ),
  badge(
    'big-iron',
    BadgeFamily.airports,
    counts,
    landingsAt((airport) => airport.airportType === LargeAirport),
  ),
  badge(
    'scenery-hound',
    BadgeFamily.airports,
    counts,
    landingsAt((airport) => airport.installedScenery),
  ),
  badge(
    'airport-collector',
    BadgeFamily.airports,
    counts,
    distinct((facts) => (facts.to === null ? [] : [facts.to])),
  ),
  badge(
    'pattern-rat',
    BadgeFamily.airports,
    once,
    flightsThat(
      (facts) =>
        facts.to !== null &&
        facts.to === facts.from &&
        facts.touchdowns >= BadgeLimit.patternTouchdowns,
    ),
    track,
  ),
  badge('hamburger', BadgeFamily.airports, counts, hamburger),

  // Landings, from the recorder's touchdowns (none when time was accelerated).
  badge('greaser', BadgeFamily.landings, counts, landingsThat(greaser), track),
  badge('hat-trick', BadgeFamily.landings, [BadgeLimit.hatTrick], hatTrick, track),
  badge(
    'crosswind-cowboy',
    BadgeFamily.landings,
    BadgeLadder.crosswindKnots,
    strongestCrosswind,
    track,
  ),
  badge(
    'night-owl',
    BadgeFamily.landings,
    counts,
    landingsThat((landing) => landing.night === true),
    track,
  ),

  // Aircraft, by the ICAO type of a recorded flight.
  badge('bug-smasher', BadgeFamily.aircraft, counts, ofClass(AircraftClassId.lightPiston), track),
  badge('bush-pilot', BadgeFamily.aircraft, counts, ofClass(AircraftClassId.stol), track),
  badge(
    'turbine-time',
    BadgeFamily.aircraft,
    counts,
    ofClass(AircraftClassId.turboprop, AircraftClassId.regionalTurboprop),
    track,
  ),
  badge('heavy', BadgeFamily.aircraft, counts, ofClass(AircraftClassId.jet), track),
  badge('whirlybird', BadgeFamily.aircraft, counts, ofClass(AircraftClassId.helicopter), track),
  badge('float-on', BadgeFamily.aircraft, counts, ofClass(AircraftClassId.seaplane), track),
  badge('kite-flyer', BadgeFamily.aircraft, counts, ofClass(AircraftClassId.ultralight), track),
  badge(
    'jack-of-all-trades',
    BadgeFamily.aircraft,
    [AllClasses.length],
    distinct((facts) => {
      const flown = flownClass(facts);
      return flown === undefined ? [] : [flown];
    }),
    track,
  ),
  badge(
    'type-collector',
    BadgeFamily.aircraft,
    counts,
    distinct((facts) => (facts.aircraftIcao === null ? [] : [facts.aircraftIcao])),
    track,
  ),

  // Geography.
  badge(
    'passport',
    BadgeFamily.geography,
    counts,
    distinct((facts, context) => {
      const country = landedAirport(facts, context)?.isoCountry;
      return country ? [country] : [];
    }),
  ),
  badge(
    'seven-continents',
    BadgeFamily.geography,
    [ContinentCount],
    distinct((facts, context) => {
      const country = landedAirport(facts, context)?.isoCountry;
      const continent = country ? continentOf(country) : undefined;
      return continent === undefined ? [] : [continent];
    }),
    { certificate: true },
  ),
  badge(
    'homeland',
    BadgeFamily.geography,
    [UkraineRegions.length],
    distinct((facts, context) => {
      const region = landedAirport(facts, context)?.isoRegion;
      if (!region) return [];
      const counted = UkraineRegionOf[region] ?? region;
      return UkraineRegions.includes(counted) ? [counted] : [];
    }),
    { certificate: true },
  ),
  badge(
    'capital-gains',
    BadgeFamily.geography,
    counts,
    distinct((facts, context) => {
      const airport = landedAirport(facts, context);
      return airport === undefined ? [] : capitalCountriesNear(airport.latitude, airport.longitude);
    }),
  ),
  badge(
    'island-hopper',
    BadgeFamily.geography,
    counts,
    distinct((facts, context) => {
      const island = facts.to === null ? undefined : context.island?.(facts.to);
      return island === undefined ? [] : [String(island)];
    }),
  ),
  badge('shellback', BadgeFamily.geography, once, crossedLine(GlobeLine.equator), track),
  badge('prime-time', BadgeFamily.geography, once, crossedLine(GlobeLine.primeMeridian), track),
  badge('golden-dragon', BadgeFamily.geography, once, crossedLine(GlobeLine.dateLine), track),
  badge(
    'blue-nose',
    BadgeFamily.geography,
    once,
    flightsThat(
      (facts) =>
        facts.lines.includes(GlobeLine.arcticCircle) ||
        facts.lines.includes(GlobeLine.antarcticCircle),
    ),
    track,
  ),
  badge(
    'line-crosser',
    BadgeFamily.geography,
    [LineGroups],
    distinct((facts) =>
      facts.lines.map((line) =>
        line === GlobeLine.antarcticCircle ? GlobeLine.arcticCircle : line,
      ),
    ),
    { trackOnly: true, certificate: true },
  ),

  // Time and weather at the aircraft.
  badge(
    'in-the-soup',
    BadgeFamily.conditions,
    counts,
    landingsThat(
      (landing) =>
        landing.visibilitySm !== null && landing.visibilitySm < BadgeLimit.lowVisibilitySm,
    ),
    track,
  ),
  badge(
    'singing-in-the-rain',
    BadgeFamily.conditions,
    counts,
    landingsThat(
      (landing) => landing.precipitation !== null && landing.precipitation >= BadgeLimit.rainRatio,
    ),
    track,
  ),
  badge(
    'brass-monkey',
    BadgeFamily.conditions,
    once,
    flightsThat((facts) =>
      (facts.groundTemperaturesC ?? []).some((celsius) => celsius <= BadgeLimit.coldCelsius),
    ),
    track,
  ),
  badge(
    'desert-heat',
    BadgeFamily.conditions,
    once,
    flightsThat((facts) =>
      (facts.groundTemperaturesC ?? []).some((celsius) => celsius >= BadgeLimit.hotCelsius),
    ),
    track,
  ),

  // Emergencies: X-Plane's own failures, begun in the air, ended in a stop.
  badge(
    'engine-out',
    BadgeFamily.emergencies,
    once,
    flightsThat((facts) => survived(facts, FailureSystem.engine) && !allEnginesOut(facts)),
    track,
  ),
  badge('dead-stick', BadgeFamily.emergencies, once, flightsThat(allEnginesOut), track),
  badge(
    'fire-in-the-hole',
    BadgeFamily.emergencies,
    once,
    flightsThat((facts) => survived(facts, FailureSystem.engineFire)),
    track,
  ),
  badge(
    'gear-up-ego-down',
    BadgeFamily.emergencies,
    once,
    flightsThat(
      (facts) =>
        survived(facts, FailureSystem.gear) ||
        (facts.fullStop === true && (facts.landingDetails ?? []).some((landing) => landing.gearUp)),
    ),
    track,
  ),
  badge(
    'partial-panel',
    BadgeFamily.emergencies,
    once,
    flightsThat((facts) => survived(facts, FailureSystem.instruments)),
    track,
  ),
  badge(
    'hydraulic-hero',
    BadgeFamily.emergencies,
    once,
    flightsThat((facts) => survived(facts, FailureSystem.hydraulics)),
    track,
  ),
  badge(
    'lights-out',
    BadgeFamily.emergencies,
    once,
    flightsThat((facts) => survived(facts, FailureSystem.electrical)),
    track,
  ),
  badge(
    'off-field-hero',
    BadgeFamily.emergencies,
    once,
    flightsThat((facts) => facts.offField === true && anyEmergency(facts)),
    track,
  ),

  // Endurance.
  badge(
    'logbook-filler',
    BadgeFamily.endurance,
    counts,
    sum(() => 1),
  ),
  badge(
    'hour-builder',
    BadgeFamily.endurance,
    BadgeLadder.hours,
    sum((facts) => facts.hours),
  ),
  badge(
    'mile-muncher',
    BadgeFamily.endurance,
    BadgeLadder.nauticalMiles,
    sum((facts) => facts.distanceNm),
  ),
  badge(
    'iron-butt',
    BadgeFamily.endurance,
    once,
    flightsThat((facts) => facts.hours >= BadgeLimit.longFlightHours),
  ),
  badge(
    'moon-and-back',
    BadgeFamily.endurance,
    [BadgeLimit.moonAndBackNm],
    sum((facts) => facts.distanceNm),
    { hidden: true, certificate: true },
  ),

  // Tours.
  badge('tour-collector', BadgeFamily.tours, counts, () => {
    let finished = 0;
    return (item) => {
      if (item.kind === 'award') finished += 1;
      return finished;
    };
  }),

  // Seasonal: the real date in the pilot's time zone.
  badge('santa-sleigh', BadgeFamily.seasonal, once, onDays(SeasonalDays.christmas), track),
  badge('first-flight', BadgeFamily.seasonal, once, onDays(SeasonalDays.newYear), track),
  badge('leap-day', BadgeFamily.seasonal, once, onDays(SeasonalDays.leapDay), track),
  badge('independence', BadgeFamily.seasonal, once, onDays(SeasonalDays.independence), track),
  badge(
    'friday-13th',
    BadgeFamily.seasonal,
    once,
    flightsThat((facts) => facts.weekday === Friday && monthDay(facts)?.[1] === Thirteenth),
    track,
  ),

  // Hidden.
  badge('area-51', BadgeFamily.hidden, once, passed('area-51'), secretTrack),
  badge('loch-ness', BadgeFamily.hidden, once, passed('loch-ness'), secretTrack),
  badge('everest', BadgeFamily.hidden, once, passed('everest'), secretTrack),
  badge('chernobyl', BadgeFamily.hidden, once, passed('chernobyl'), secretTrack),
  badge('bermuda', BadgeFamily.hidden, once, passed('bermuda'), secretTrack),
  badge('north-pole', BadgeFamily.hidden, once, passed('north-pole'), secretTrack),
  badge('south-pole', BadgeFamily.hidden, once, passed('south-pole'), secretTrack),
  badge('mriya', BadgeFamily.hidden, once, landedAt('mriya'), secret),
  badge('lukla', BadgeFamily.hidden, once, landedAt('lukla'), secret),
  badge('st-barths', BadgeFamily.hidden, once, landedAt('st-barths'), secret),
  badge('gibraltar', BadgeFamily.hidden, once, landedAt('gibraltar'), secret),
  badge('courchevel', BadgeFamily.hidden, once, landedAt('courchevel'), secret),
  badge(
    'santa-village',
    BadgeFamily.hidden,
    once,
    flightsThat(
      (facts) =>
        facts.to !== null &&
        LandingPlaces[facts.to] === 'santa-village' &&
        monthDay(facts)?.[0] === December,
    ),
    secretTrack,
  ),
  badge(
    'below-sea-level',
    BadgeFamily.hidden,
    once,
    flightsThat((facts, context) => {
      const airport = landedAirport(facts, context);
      return airport !== undefined && airport.elevationFeet <= BadgeLimit.belowSeaLevelFeet;
    }),
    secret,
  ),
  badge(
    'kangaroo',
    BadgeFamily.hidden,
    once,
    landingsThat((landing) => landing.bounces >= BadgeLimit.kangarooBounces),
    secretTrack,
  ),
  badge(
    'crater-maker',
    BadgeFamily.hidden,
    once,
    flightsThat(
      (facts) =>
        !facts.crashed &&
        (facts.landingDetails ?? []).some(
          (landing) => landing.sinkRateFpm !== null && landing.sinkRateFpm > BadgeLimit.craterFpm,
        ),
    ),
    secretTrack,
  ),
  badge(
    'miracle-on-the-hudson',
    BadgeFamily.hidden,
    once,
    flightsThat(
      (facts) => allEnginesOut(facts) && (facts.engines ?? 0) > 1 && facts.offField === true,
    ),
    secretTrack,
  ),
  badge(
    'murphys-law',
    BadgeFamily.hidden,
    once,
    flightsThat(
      (facts) =>
        facts.fullStop === true && (facts.failedInAir ?? []).length >= BadgeLimit.murphySystems,
    ),
    secretTrack,
  ),
  badge(
    'unscheduled-landing',
    BadgeFamily.hidden,
    once,
    flightsThat((facts) => facts.crashed),
    secretTrack,
  ),
  badge(
    'lawn-dart',
    BadgeFamily.hidden,
    once,
    flightsThat(
      (facts) =>
        facts.crashAfterTakeoffSeconds !== null &&
        facts.crashAfterTakeoffSeconds <= BadgeLimit.lawnDartSeconds,
    ),
    secretTrack,
  ),
];

/** Whether a badge may count this item. */
export function mayCount(definition: BadgeDefinition, item: BadgeItem): boolean {
  return !(
    definition.trackOnly &&
    item.kind === 'flight' &&
    item.facts.evidence !== BadgeEvidence.track
  );
}
