/**
 * How sights and reporting points are told on the page: their labels and
 * where they lie, in the UI language.
 */
import {
  AirspaceKind,
  AirspaceLimit,
  CommonKey,
  SightKind,
  limitText,
  type LegAirspace,
  type CompassPoint,
  type ReportingPoint,
  type Sight,
} from '@xtour/core';
import type { TFunction } from 'i18next';

const KindKeys: Readonly<Record<SightKind, CommonKey>> = {
  [SightKind.castle]: CommonKey.sightsKindCastle,
  [SightKind.palace]: CommonKey.sightsKindPalace,
  [SightKind.fortress]: CommonKey.sightsKindFortress,
  [SightKind.ruins]: CommonKey.sightsKindRuins,
  [SightKind.cathedral]: CommonKey.sightsKindCathedral,
  [SightKind.monastery]: CommonKey.sightsKindMonastery,
  [SightKind.monument]: CommonKey.sightsKindMonument,
  [SightKind.tower]: CommonKey.sightsKindTower,
  [SightKind.lighthouse]: CommonKey.sightsKindLighthouse,
  [SightKind.bridge]: CommonKey.sightsKindBridge,
  [SightKind.dam]: CommonKey.sightsKindDam,
  [SightKind.powerPlant]: CommonKey.sightsKindPowerPlant,
  [SightKind.lake]: CommonKey.sightsKindLake,
  [SightKind.reservoir]: CommonKey.sightsKindReservoir,
  [SightKind.waterfall]: CommonKey.sightsKindWaterfall,
  [SightKind.mountain]: CommonKey.sightsKindMountain,
  [SightKind.volcano]: CommonKey.sightsKindVolcano,
  [SightKind.island]: CommonKey.sightsKindIsland,
  [SightKind.nationalPark]: CommonKey.sightsKindNationalPark,
};

const DirectionKeys: Readonly<Record<CompassPoint, CommonKey>> = {
  n: CommonKey.vrpDirectionN,
  ne: CommonKey.vrpDirectionNe,
  e: CommonKey.vrpDirectionE,
  se: CommonKey.vrpDirectionSe,
  s: CommonKey.vrpDirectionS,
  sw: CommonKey.vrpDirectionSw,
  w: CommonKey.vrpDirectionW,
  nw: CommonKey.vrpDirectionNw,
};

/** "castle". */
export function sightKind(sight: Sight, t: TFunction): string {
  return t(KindKeys[sight.kind]);
}

const MinutesPerDegree = 60;
const TenthsPerMinute = 10;
/** "05.3": two digits of minutes, a point and the tenth. */
const MinutesWidth = 4;
const DegreeDigits = { latitude: 2, longitude: 3 } as const;

/** "49°59.0′", in tenths of a minute, as a GPS takes it. */
function degreesMinutes(value: number, digits: number): string {
  const tenths = Math.round(Math.abs(value) * MinutesPerDegree * TenthsPerMinute);
  const perDegree = MinutesPerDegree * TenthsPerMinute;
  const degrees = String(Math.floor(tenths / perDegree)).padStart(digits, '0');
  const minutes = ((tenths % perDegree) / TenthsPerMinute).toFixed(1).padStart(MinutesWidth, '0');
  return `${degrees}°${minutes}′`;
}

/** "N49°59.0′ E008°36.1′": degrees and decimal minutes, as on VFR charts and GPS units. */
export function formatCoordinates(latitude: number, longitude: number): string {
  return [
    `${latitude < 0 ? 'S' : 'N'}${degreesMinutes(latitude, DegreeDigits.latitude)}`,
    `${longitude < 0 ? 'W' : 'E'}${degreesMinutes(longitude, DegreeDigits.longitude)}`,
  ].join(' ');
}

/**
 * "6 NM north of EDFE", or "on the way, 38 NM from EDFE" for a point away
 * from both airports; with "compulsory" where it is.
 */
export function reportingPointPlace(point: ReportingPoint, t: TFunction): string {
  const distance = Math.round(point.distanceNm);
  const where = point.onTheWay
    ? t(CommonKey.vrpOnTheWay, { distance, airport: point.airport })
    : t(CommonKey.vrpWhere, {
        distance,
        direction: t(DirectionKeys[point.direction]),
        airport: point.airport,
      });
  return point.compulsory ? `${where}, ${t(CommonKey.vrpCompulsory)}` : where;
}

const AirspaceKindKeys: Readonly<Record<AirspaceKind, CommonKey>> = {
  [AirspaceKind.restricted]: CommonKey.airspaceKindRestricted,
  [AirspaceKind.danger]: CommonKey.airspaceKindDanger,
  [AirspaceKind.prohibited]: CommonKey.airspaceKindProhibited,
  [AirspaceKind.ctr]: CommonKey.airspaceKindCtr,
  [AirspaceKind.tmz]: CommonKey.airspaceKindTmz,
  [AirspaceKind.rmz]: CommonKey.airspaceKindRmz,
  [AirspaceKind.tma]: CommonKey.airspaceKindTma,
  [AirspaceKind.cta]: CommonKey.airspaceKindCta,
  [AirspaceKind.tra]: CommonKey.airspaceKindTra,
  [AirspaceKind.tsa]: CommonKey.airspaceKindTsa,
  [AirspaceKind.atz]: CommonKey.airspaceKindAtz,
  [AirspaceKind.matz]: CommonKey.airspaceKindMatz,
  [AirspaceKind.gliding]: CommonKey.airspaceKindGliding,
  [AirspaceKind.sporting]: CommonKey.airspaceKindSporting,
  [AirspaceKind.militaryTraining]: CommonKey.airspaceKindMilitaryTraining,
  [AirspaceKind.other]: CommonKey.airspaceKindOther,
};

/** "CTR, class D". */
export function airspaceKind(airspace: LegAirspace, t: TFunction): string {
  const kind = t(AirspaceKindKeys[airspace.kind]);
  return airspace.icaoClass === null
    ? kind
    : `${kind}, ${t(CommonKey.airspaceClass, { class: airspace.icaoClass })}`;
}

/** "GND – 2500 ft MSL". */
export function airspaceLimits(airspace: LegAirspace): string {
  return `${limitText(airspace.lower)} – ${limitText(airspace.upper)}`;
}

/** "3–9 NM from EDFE", or "the whole leg". */
export function airspaceAlong(
  airspace: LegAirspace,
  legNm: number,
  from: string,
  t: TFunction,
): string {
  if (airspace.entryNm === 0 && airspace.exitNm >= legNm - AirspaceLimit.sampleNm)
    return t(CommonKey.airspaceWhole);
  return t(CommonKey.airspaceAlong, {
    entry: Math.round(airspace.entryNm),
    exit: Math.round(airspace.exitNm),
    airport: from,
  });
}
