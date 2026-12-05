/**
 * How sights and reporting points are told on the page: their labels and
 * where they lie, in the UI language.
 */
import {
  CommonKey,
  CourseSide,
  SightKind,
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

const SideKeys: Readonly<Record<CourseSide, CommonKey>> = {
  [CourseSide.left]: CommonKey.sightsLeft,
  [CourseSide.right]: CommonKey.sightsRight,
  [CourseSide.on]: CommonKey.sightsOn,
};

/** "castle, 2 NM left, 34 NM from EDFE". */
export function sightPlace(sight: Sight, from: string, t: TFunction): string {
  return [
    t(KindKeys[sight.kind]),
    t(SideKeys[sight.side], { distance: Math.round(sight.offNm) }),
    t(CommonKey.sightsAlong, { distance: Math.round(sight.alongNm), from }),
  ].join(', ');
}

/** "6 NM north of EDFE", with "compulsory" where it is. */
export function reportingPointPlace(point: ReportingPoint, t: TFunction): string {
  const where = t(CommonKey.vrpWhere, {
    distance: Math.round(point.distanceNm),
    direction: t(DirectionKeys[point.direction]),
    airport: point.airport,
  });
  return point.compulsory ? `${where}, ${t(CommonKey.vrpCompulsory)}` : where;
}
