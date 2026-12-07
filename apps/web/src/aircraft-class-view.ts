/**
 * The aircraft type list of the forms: short names with typical types, VFR
 * and IFR classes apart, and under the list what the generator does with the
 * chosen class, read from its parameters (AircraftClasses), not written out
 * by hand, so the text cannot drift from the routes.
 */
import {
  AircraftClasses,
  AircraftClassId,
  CommonKey,
  RunwayKindName,
  runwayKindsOf,
  type AircraftClass,
  type LengthUnit,
} from '@xtour/core';
import type { TFunction } from 'i18next';
import { AircraftClassKeys } from './generator-form';
import { formatRunway } from './length-unit';

const ExampleKeys: Readonly<Record<AircraftClassId, CommonKey>> = {
  [AircraftClassId.ultralight]: CommonKey.generatorClassExamplesUltralight,
  [AircraftClassId.stol]: CommonKey.generatorClassExamplesStol,
  [AircraftClassId.lightPiston]: CommonKey.generatorClassExamplesLightPiston,
  [AircraftClassId.turboprop]: CommonKey.generatorClassExamplesTurboprop,
  [AircraftClassId.regionalTurboprop]: CommonKey.generatorClassExamplesRegionalTurboprop,
  [AircraftClassId.jet]: CommonKey.generatorClassExamplesJet,
  [AircraftClassId.seaplane]: CommonKey.generatorClassExamplesSeaplane,
  [AircraftClassId.helicopter]: CommonKey.generatorClassExamplesHelicopter,
};

export interface AircraftClassGroup {
  readonly label: string;
  readonly options: readonly { readonly id: AircraftClassId; readonly text: string }[];
}

/** "Light piston — C172, PA-28, SR22", VFR classes first, in the order of AircraftClassId. */
export function aircraftClassGroups(t: TFunction): AircraftClassGroup[] {
  const option = (id: AircraftClassId) => ({
    id,
    text: t(CommonKey.generatorClassOption, {
      name: t(AircraftClassKeys[id]),
      examples: t(ExampleKeys[id]),
    }),
  });
  const ids = Object.values(AircraftClassId);
  return [
    {
      label: t(CommonKey.generatorClassGroupVisual),
      options: ids.filter((id) => AircraftClasses[id].visualRules).map(option),
    },
    {
      label: t(CommonKey.generatorClassGroupInstrument),
      options: ids.filter((id) => !AircraftClasses[id].visualRules).map(option),
    },
  ];
}

function runwayText(aircraft: AircraftClass, unit: LengthUnit, t: TFunction): string {
  const kinds = runwayKindsOf(aircraft);
  const length = formatRunway(aircraft.minRunwayMeters, unit, t);
  if (kinds.includes(RunwayKindName.helipad)) return t(CommonKey.generatorClassRunwayHelipad);
  if (kinds.includes(RunwayKindName.water)) {
    return t(CommonKey.generatorClassRunwayWater, { length });
  }
  if (aircraft.surfaces.includes('dirt')) return t(CommonKey.generatorClassRunwayAny, { length });
  if (aircraft.surfaces.includes('grass')) return t(CommonKey.generatorClassRunwaySoft, { length });
  return t(CommonKey.generatorClassRunwayPaved, { length });
}

/** "Legs 40–150 NM · runways from 1,640 ft, paved, grass or gravel · cruise ≈110 kt · VFR, in daylight" */
export function aircraftClassSummary(id: AircraftClassId, unit: LengthUnit, t: TFunction): string {
  const aircraft = AircraftClasses[id];
  return t(CommonKey.generatorClassSummary, {
    min: aircraft.legNm.min,
    max: aircraft.legNm.max,
    runway: runwayText(aircraft, unit, t),
    speed: aircraft.cruiseKts,
    rules: t(
      aircraft.visualRules
        ? CommonKey.generatorClassRulesVisual
        : CommonKey.generatorClassRulesInstrument,
    ),
  });
}
