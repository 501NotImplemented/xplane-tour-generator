/**
 * Cycling race routes (plan, section 22, "Cycling grand tour routes"): a
 * race edition's stages, each flown as a leg from the airport nearest the
 * stage's start town to the one nearest its finish, with the stage's
 * climbs as points to pass on the way. A one-day race is an edition of one
 * stage; it can also be flown with landings at the fields along its
 * course. Stages come only from a page named with the day it was read;
 * towns and climbs are placed from Wikidata (CC0). Race names are plain
 * references, never branding.
 */
import { greatCircleDistanceNm, initialCourseTrue, type GeoPoint } from '../geo/great-circle';
import { compassPoint } from '../sights/leg-sights';
import type { CompassPoint } from '../sights/sights.constants';
import { fitsAircraft, isHub } from '../generator/airport-suitability';
import { AircraftClassId, type AircraftClass } from '../generator/generator.constants';
import type { GeneratorAirport } from '../generator/generator-types';
import type { TourWaypoint } from '../tour/tour-types';

export const CyclingRace = {
  tourDeFrance: 'tour-de-france',
  giro: 'giro-d-italia',
  vuelta: 'vuelta-a-espana',
  tourDownUnder: 'tour-down-under',
  uaeTour: 'uae-tour',
  parisNice: 'paris-nice',
  tirrenoAdriatico: 'tirreno-adriatico',
  catalunya: 'volta-a-catalunya',
  itzulia: 'itzulia-basque-country',
  romandie: 'tour-de-romandie',
  auvergneRhoneAlpes: 'tour-auvergne-rhone-alpes',
  suisse: 'tour-de-suisse',
  pologne: 'tour-de-pologne',
  renewi: 'renewi-tour',
  guangxi: 'tour-of-guangxi',
  cadelEvans: 'cadel-evans-great-ocean-road-race',
  omloop: 'omloop-het-nieuwsblad',
  stradeBianche: 'strade-bianche',
  milanoTorino: 'milano-torino',
  milanoSanremo: 'milano-sanremo',
  brugge: 'ronde-van-brugge',
  e3: 'e3-saxo-classic',
  inFlandersFields: 'in-flanders-fields',
  dwarsDoorVlaanderen: 'dwars-door-vlaanderen',
  vlaanderen: 'ronde-van-vlaanderen',
  parisRoubaix: 'paris-roubaix',
  amstel: 'amstel-gold-race',
  flecheWallonne: 'fleche-wallonne',
  liege: 'liege-bastogne-liege',
  eschbornFrankfurt: 'eschborn-frankfurt',
  copenhagen: 'copenhagen-sprint',
  sanSebastian: 'clasica-san-sebastian',
  hamburg: 'hamburg-cyclassics',
  bretagne: 'bretagne-classic',
  quebec: 'gp-quebec',
  montreal: 'gp-montreal',
  lombardia: 'il-lombardia',
  parisTours: 'paris-tours',
} as const;
export type CyclingRace = (typeof CyclingRace)[keyof typeof CyclingRace];

/** The race as a plain name, for the tour's name and description. */
export const CyclingRaceNames: Readonly<Record<CyclingRace, string>> = {
  [CyclingRace.tourDeFrance]: 'Tour de France',
  [CyclingRace.giro]: "Giro d'Italia",
  [CyclingRace.vuelta]: 'Vuelta a España',
  [CyclingRace.tourDownUnder]: 'Tour Down Under',
  [CyclingRace.uaeTour]: 'UAE Tour',
  [CyclingRace.parisNice]: 'Paris–Nice',
  [CyclingRace.tirrenoAdriatico]: 'Tirreno–Adriatico',
  [CyclingRace.catalunya]: 'Volta a Catalunya',
  [CyclingRace.itzulia]: 'Itzulia Basque Country',
  [CyclingRace.romandie]: 'Tour de Romandie',
  [CyclingRace.auvergneRhoneAlpes]: 'Tour Auvergne-Rhône-Alpes',
  [CyclingRace.suisse]: 'Tour de Suisse',
  [CyclingRace.pologne]: 'Tour de Pologne',
  [CyclingRace.renewi]: 'Renewi Tour',
  [CyclingRace.guangxi]: 'Tour of Guangxi',
  [CyclingRace.cadelEvans]: 'Cadel Evans Great Ocean Road Race',
  [CyclingRace.omloop]: 'Omloop Het Nieuwsblad',
  [CyclingRace.stradeBianche]: 'Strade Bianche',
  [CyclingRace.milanoTorino]: 'Milano–Torino',
  [CyclingRace.milanoSanremo]: 'Milano–Sanremo',
  [CyclingRace.brugge]: 'Ronde van Brugge',
  [CyclingRace.e3]: 'E3 Saxo Classic',
  [CyclingRace.inFlandersFields]: 'In Flanders Fields (Gent–Wevelgem)',
  [CyclingRace.dwarsDoorVlaanderen]: 'Dwars door Vlaanderen',
  [CyclingRace.vlaanderen]: 'Ronde van Vlaanderen',
  [CyclingRace.parisRoubaix]: 'Paris–Roubaix',
  [CyclingRace.amstel]: 'Amstel Gold Race',
  [CyclingRace.flecheWallonne]: 'La Flèche Wallonne',
  [CyclingRace.liege]: 'Liège–Bastogne–Liège',
  [CyclingRace.eschbornFrankfurt]: 'Eschborn–Frankfurt',
  [CyclingRace.copenhagen]: 'Copenhagen Sprint',
  [CyclingRace.sanSebastian]: 'Clásica San Sebastián',
  [CyclingRace.hamburg]: 'Hamburg Cyclassics',
  [CyclingRace.bretagne]: 'Bretagne Classic',
  [CyclingRace.quebec]: 'Grand Prix Cycliste de Québec',
  [CyclingRace.montreal]: 'Grand Prix Cycliste de Montréal',
  [CyclingRace.lombardia]: 'Il Lombardia',
  [CyclingRace.parisTours]: 'Paris–Tours',
};

/** What kind of race it is: how the races are grouped, and how one is flown. */
export const RaceFormat = {
  grandTour: 'grand-tour',
  stageRace: 'stage-race',
  oneDay: 'one-day',
} as const;
export type RaceFormat = (typeof RaceFormat)[keyof typeof RaceFormat];

const GrandTourRaces: ReadonlySet<CyclingRace> = new Set([
  CyclingRace.tourDeFrance,
  CyclingRace.giro,
  CyclingRace.vuelta,
]);

export function raceFormat(edition: Pick<CyclingEdition, 'race' | 'stages'>): RaceFormat {
  if (GrandTourRaces.has(edition.race)) return RaceFormat.grandTour;
  return edition.stages.length === 1 ? RaceFormat.oneDay : RaceFormat.stageRace;
}

/** What a point of the course is, when it is not a climb. */
export const CoursePointKind = {
  cobbles: 'cobbles',
  gravel: 'gravel',
  /** A town or a sight the race passes. */
  place: 'place',
} as const;
export type CoursePointKind = (typeof CoursePointKind)[keyof typeof CoursePointKind];

/** A town or a climb, placed by its Wikidata item. */
export interface CyclingPlace extends GeoPoint {
  readonly name: string;
  /** Wikidata item: "Q90"; null for a climb placed from OpenStreetMap. */
  readonly qid: string | null;
  /** OpenStreetMap element a climb was placed from: "node/302577749". */
  readonly osm?: string;
}

/** A climb, or another point of the course to pass. */
export interface CyclingClimb extends CyclingPlace {
  /** As the organiser grades it: "HC", "1", "2"…; "summit" for a summit finish; null: not graded. */
  readonly category: string | null;
  readonly elevationMeters: number | null;
  /** Absent: a climb. */
  readonly kind?: CoursePointKind;
}

export interface CyclingStage {
  /** 0: a prologue. */
  readonly number: number;
  readonly date: string;
  readonly start: CyclingPlace;
  readonly finish: CyclingPlace;
  /** "flat", "mountain", "individual time trial"…, as the organiser says; null: not said. */
  readonly kind: string | null;
  readonly km: number | null;
  readonly climbs: readonly CyclingClimb[];
}

export interface CyclingEdition {
  /** "tour-de-france-2027". */
  readonly id: string;
  readonly race: CyclingRace;
  readonly year: number;
  readonly sources: readonly {
    readonly name: string;
    readonly url: string;
    readonly checkedOn: string;
  }[];
  readonly stages: readonly CyclingStage[];
  readonly restDays: readonly string[];
}

export const CyclingLimit = {
  /** An airport for a town is looked for within this distance, NM. */
  townAirportNm: 40,
  /** An airport with installed scenery is taken over a nearer one within this much more, NM. */
  sceneryBonusNm: 8,
  /** A climb is passed within this distance, NM. */
  climbRadiusNm: 2,
  /** With landings: a field is landed at within this distance of a point of the course, NM. */
  landingRadiusNm: 8,
  /** …and at least this part of the class's usual shortest leg from the last landing and the finish. */
  landingGapLegs: 0.25,
} as const;

const FeetPerMeter = 3.280_84;

/**
 * How high each class goes over a pass, feet, with no oxygen and no
 * pressurised cabin: 12,500 ft is where the pilot needs oxygen in an
 * unpressurised aircraft (FAA 14 CFR 91.211, after 30 minutes), lower for
 * a microlight's ceiling. Rules of thumb, not an aircraft's data.
 */
export const PassCeilingFeet: Readonly<Record<AircraftClassId, number>> = {
  [AircraftClassId.ultralight]: 10_000,
  [AircraftClassId.stol]: 12_500,
  [AircraftClassId.lightPiston]: 12_500,
  [AircraftClassId.turboprop]: 12_500,
  [AircraftClassId.regionalTurboprop]: 25_000,
  [AircraftClassId.jet]: 41_000,
  [AircraftClassId.seaplane]: 12_500,
  [AircraftClassId.helicopter]: 12_500,
};

/** A pass is crossed at least this high above it, feet. */
export const PassClearanceFeet = 1_000;

/** A climb the aircraft class cannot comfortably cross. */
export interface HighPass {
  readonly stage: number;
  readonly name: string;
  readonly elevationFeet: number;
  /** The pass plus the clearance. */
  readonly crossFeet: number;
  readonly ceilingFeet: number;
}

/** The climbs of a stage higher than the class goes, with the clearance. */
export function highPasses(stage: CyclingStage, aircraft: AircraftClass): HighPass[] {
  const ceilingFeet = PassCeilingFeet[aircraft.id];
  return stage.climbs.flatMap((climb) => {
    if (climb.elevationMeters === null) return [];
    const elevationFeet = Math.round(climb.elevationMeters * FeetPerMeter);
    const crossFeet = elevationFeet + PassClearanceFeet;
    return crossFeet > ceilingFeet
      ? [{ stage: stage.number, name: climb.name, elevationFeet, crossFeet, ceilingFeet }]
      : [];
  });
}

/** The airport for a town: the nearest one the aircraft can use, installed scenery preferred. */
export function townAirport(
  town: GeoPoint,
  pool: readonly GeneratorAirport[],
  aircraft: AircraftClass,
  withinNm: number = CyclingLimit.townAirportNm,
): { airport: GeneratorAirport; distanceNm: number } | undefined {
  let best: { airport: GeneratorAirport; distanceNm: number; rank: number } | undefined;
  for (const airport of pool) {
    if (airport.closed || airport.military || !fitsAircraft(airport, aircraft)) continue;
    if (aircraft.avoidHubs && isHub(airport)) continue;
    const distanceNm = greatCircleDistanceNm(town, airport);
    if (distanceNm > withinNm) continue;
    const rank = distanceNm - (airport.installedScenery ? CyclingLimit.sceneryBonusNm : 0);
    if (best === undefined || rank < best.rank) best = { airport, distanceNm, rank };
  }
  return best === undefined ? undefined : { airport: best.airport, distanceNm: best.distanceNm };
}

/** A stage's climbs as points to pass, in the order the organiser lists them. */
export function climbWaypoints(stage: Pick<CyclingStage, 'climbs'>): TourWaypoint[] {
  return stage.climbs.map((climb) => ({
    ident: null,
    name:
      climb.elevationMeters === null ? climb.name : `${climb.name} (${climb.elevationMeters} m)`,
    latitude: climb.latitude,
    longitude: climb.longitude,
    radiusNm: CyclingLimit.climbRadiusNm,
    ...(climb.elevationMeters === null
      ? {}
      : { elevationFeet: Math.round(climb.elevationMeters * FeetPerMeter) }),
  }));
}

/** One planned leg: a stage, or a transfer between two stages. */
export interface CyclingLeg {
  readonly from: string;
  readonly to: string;
  /** The stage flown; null: a transfer from one stage's finish to the next's start. */
  readonly stage: number | null;
  readonly waypoints: readonly TourWaypoint[];
  /** The stage's climbs on this leg: all of them, unless landings split the stage. */
  readonly climbs: readonly CyclingClimb[];
  /** This leg leaves from the stage's start, ends at its finish. */
  readonly starts: boolean;
  readonly finishes: boolean;
}

export interface CyclingPlanOptions {
  /** The stage numbers to fly; all when absent. */
  readonly stages?: readonly number[] | undefined;
  /** Land at the fields along a stage's points instead of flying it in one leg. */
  readonly landings?: boolean | undefined;
}

export interface CyclingPlan {
  readonly legs: readonly CyclingLeg[];
  /** Stages with no airport near the start or the finish, left out. */
  readonly skipped: readonly { readonly stage: number; readonly town: string }[];
  /** Stages whose start and finish share an airport (a time trial loop): flown as a circuit. */
  readonly circuits: readonly number[];
  /** Climbs of the planned stages higher than the class goes. */
  readonly highPasses: readonly HighPass[];
}

/**
 * The legs of an edition for an aircraft: each stage from the start
 * town's airport to the finish town's, a transfer leg where the next
 * stage starts elsewhere.
 */
export function planCyclingEdition(
  edition: CyclingEdition,
  pool: readonly GeneratorAirport[],
  aircraft: AircraftClass,
  options: CyclingPlanOptions = {},
): CyclingPlan {
  const legs: CyclingLeg[] = [];
  const skipped: { stage: number; town: string }[] = [];
  const circuits: number[] = [];
  const high: HighPass[] = [];
  const wanted = options.stages === undefined ? undefined : new Set(options.stages);
  for (const stage of edition.stages) {
    if (wanted !== undefined && !wanted.has(stage.number)) continue;
    const start = townAirport(stage.start, pool, aircraft);
    const finish = townAirport(stage.finish, pool, aircraft);
    if (start === undefined || finish === undefined) {
      skipped.push({
        stage: stage.number,
        town: start === undefined ? stage.start.name : stage.finish.name,
      });
      continue;
    }
    const last = legs.at(-1)?.to;
    if (last !== undefined && last !== start.airport.ident) {
      legs.push({
        from: last,
        to: start.airport.ident,
        stage: null,
        waypoints: [],
        climbs: [],
        starts: false,
        finishes: false,
      });
    }
    const landings =
      options.landings === true
        ? landingsAlong(stage, start.airport, finish.airport, pool, aircraft)
        : [];
    if (start.airport.ident === finish.airport.ident && landings.length === 0) {
      circuits.push(stage.number);
    }
    high.push(...highPasses(stage, aircraft));
    let from = start.airport.ident;
    let next = 0;
    for (const stop of [...landings, { airport: finish.airport, after: stage.climbs.length }]) {
      const climbs = stage.climbs.slice(next, stop.after);
      legs.push({
        from,
        to: stop.airport.ident,
        stage: stage.number,
        waypoints: climbWaypoints({ climbs }),
        climbs,
        starts: next === 0 && from === start.airport.ident,
        finishes: stop.after === stage.climbs.length && stop.airport === finish.airport,
      });
      from = stop.airport.ident;
      next = stop.after;
    }
  }
  return { legs, skipped, circuits, highPasses: high };
}

/** A field landed at on a stage, once this many of its points are passed. */
interface Landing {
  readonly airport: GeneratorAirport;
  readonly after: number;
}

/**
 * The fields to land at along a stage: near one of its points, each once,
 * and no nearer than a quarter of the class's usual shortest leg to the one before
 * or to the finish.
 */
function landingsAlong(
  stage: CyclingStage,
  start: GeneratorAirport,
  finish: GeneratorAirport,
  pool: readonly GeneratorAirport[],
  aircraft: AircraftClass,
): Landing[] {
  const gapNm = aircraft.legNm.min * CyclingLimit.landingGapLegs;
  const landings: Landing[] = [];
  const used = new Set([start.ident, finish.ident]);
  let last = start;
  for (const [index, point] of stage.climbs.entries()) {
    const airport = townAirport(point, pool, aircraft, CyclingLimit.landingRadiusNm)?.airport;
    if (airport === undefined || used.has(airport.ident)) continue;
    if (greatCircleDistanceNm(last, airport) < gapNm) continue;
    if (greatCircleDistanceNm(airport, finish) < gapNm) continue;
    landings.push({ airport, after: index + 1 });
    used.add(airport.ident);
    last = airport;
  }
  return landings;
}

/**
 * The planned legs cut into the race's weeks: a rest day ends a week. A
 * transfer goes with the stage it leads to. Weeks with no leg are left out.
 */
export function raceWeeks(plan: CyclingPlan, edition: CyclingEdition): CyclingLeg[][] {
  const dates = new Map(edition.stages.map((stage) => [stage.number, stage.date]));
  const restDays = [...edition.restDays].sort();
  const weekOf = (stage: number): number => {
    const date = dates.get(stage) ?? '';
    return restDays.filter((day) => day < date).length;
  };
  const weeks: CyclingLeg[][] = [];
  let waiting: CyclingLeg[] = [];
  for (const leg of plan.legs) {
    if (leg.stage === null) {
      waiting.push(leg);
      continue;
    }
    const week = weekOf(leg.stage);
    (weeks[week] ??= []).push(...waiting, leg);
    waiting = [];
  }
  const kept = weeks.filter((week) => week.length > 0);
  if (waiting.length > 0) kept.at(-1)?.push(...waiting);
  return kept;
}

/** Where a stage's town lies from its airport, to look for it from the air. */
export interface TownFromAirport {
  readonly town: string;
  /** Rounded, NM; 0: at the airport. */
  readonly distanceNm: number;
  readonly compass: CompassPoint;
}

export function townFromAirport(town: CyclingPlace, airport: GeoPoint): TownFromAirport {
  return {
    town: town.name,
    distanceNm: Math.round(greatCircleDistanceNm(airport, town)),
    compass: compassPoint(initialCourseTrue(airport, town)),
  };
}

/** "Stage 5, 8 Jul: Lille – Arras": a leg's briefing line, in English. */
export function stageTitle(stage: CyclingStage, format: RaceFormat = RaceFormat.stageRace): string {
  const label =
    format === RaceFormat.oneDay
      ? 'One-day race'
      : stage.number === 0
        ? 'Prologue'
        : `Stage ${stage.number}`;
  return `${label}, ${stage.date}: ${stage.start.name} – ${stage.finish.name}`;
}
