/**
 * Aircraft performance profiles for ferry flights (plan, section 3.8 and
 * Phase 9; decided 2026-12-07): from the pilot's own Little Navmap
 * `.lnmperf` files or typed in a form. There are no built-in presets: a
 * value the pilot has not given stays missing, and the ferry planner says
 * so instead of guessing.
 *
 * Little Navmap writes an unset value as 0; it is read as missing.
 */

import { parseRunwayType, type LnmRunwayType } from './runway-need';
import { AircraftClassId } from '../generator/generator.constants';
import { ClassGuessKts } from './aircraft.constants';

export const FuelUnit = { pounds: 'lbs', gallons: 'gal' } as const;
export type FuelUnit = (typeof FuelUnit)[keyof typeof FuelUnit];

export const PerformanceSource = { littleNavmap: 'lnmperf', manual: 'manual' } as const;
export type PerformanceSource = (typeof PerformanceSource)[keyof typeof PerformanceSource];

export interface FlightPhasePerformance {
  /** True airspeed, knots; null when not given. */
  readonly speedKts: number | null;
  /** Fuel flow in the profile's unit per hour; null when not given. */
  readonly fuelFlowPerHour: number | null;
}

export interface AircraftPerformance {
  readonly name: string;
  /** ICAO type designator ("C172"); null when not given. */
  readonly aircraftType: string | null;
  readonly source: PerformanceSource;
  /** The imported file's name, for the briefing. */
  readonly fileName: string | null;
  readonly fuelUnit: FuelUnit;
  readonly jetFuel: boolean;
  readonly usableFuel: number | null;
  readonly taxiFuel: number | null;
  readonly cruise: FlightPhasePerformance;
  readonly climb: FlightPhasePerformance & { readonly verticalSpeedFpm: number | null };
  readonly descent: FlightPhasePerformance & { readonly verticalSpeedFpm: number | null };
  readonly minRunwayFeet: number | null;
  /** Little Navmap's `RunwayType`; null when not given. */
  readonly runwayType?: LnmRunwayType | null | undefined;
  /** What the generator plans for; missing: guessed from the fuel and the speed. */
  readonly aircraftClass?: AircraftClassId | null | undefined;
}

/** A stored profile. */
export interface AircraftProfile extends AircraftPerformance {
  readonly id: string;
  readonly updatedAt: string;
  /**
   * Read from the pilot's folder of `.lnmperf` files: it changes with its
   * file, and is not kept or removed here.
   */
  readonly fromFolder?: true | undefined;
}

/** What a ferry plan needs at least; anything else only refines it. */
export const RequiredPerformance = ['usableFuel', 'cruiseSpeed', 'cruiseFuelFlow'] as const;
export type RequiredPerformance = (typeof RequiredPerformance)[number];

/** The values a ferry plan needs that the profile does not give. */
export function missingPerformance(profile: AircraftPerformance): RequiredPerformance[] {
  const missing: RequiredPerformance[] = [];
  if (profile.usableFuel === null) missing.push('usableFuel');
  if (profile.cruise.speedKts === null) missing.push('cruiseSpeed');
  if (profile.cruise.fuelFlowPerHour === null) missing.push('cruiseFuelFlow');
  return missing;
}

/** The inner text of the first `<name>` element of a piece of XML. */
function element(xml: string, name: string): string | undefined {
  const match = new RegExp(`<${name}>([\\s\\S]*?)</${name}>`).exec(xml);
  return match?.[1];
}

const XmlEntities: Readonly<Record<string, string>> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&apos;': "'",
};

const text = (value: string | undefined): string | null => {
  const decoded = (value ?? '')
    .replace(/&(amp|lt|gt|quot|apos);/g, (entity) => XmlEntities[entity] ?? entity)
    .trim();
  return decoded === '' ? null : decoded;
};

/** A number above 0, else missing (Little Navmap's 0 means unset). */
const positive = (value: string | undefined): number | null => {
  const number = Number(value);
  return value === undefined || !Number.isFinite(number) || number <= 0 ? null : number;
};

function phase(
  xml: string,
  name: string,
): FlightPhasePerformance & { verticalSpeedFpm: number | null } {
  const block = element(xml, name) ?? '';
  return {
    speedKts: positive(element(block, 'SpeedKtsTAS')),
    fuelFlowPerHour: positive(element(block, 'FuelFlowLbsGalPerHour')),
    verticalSpeedFpm: positive(element(block, 'VertSpeedFtPerMin')),
  };
}

export class LnmPerfError extends Error {}

/** Reads a Little Navmap performance file (format 1.0, XML). */
export function parseLnmPerf(xml: string, fileName: string | null = null): AircraftPerformance {
  const performance = element(xml, 'AircraftPerf');
  if (performance === undefined) throw new LnmPerfError('not a Little Navmap performance file');
  const options = element(performance, 'Options') ?? '';
  const perf = element(performance, 'Perf') ?? '';
  const cruise = phase(perf, 'Cruise');
  return {
    name: text(element(options, 'Name')) ?? fileName ?? 'Aircraft',
    aircraftType: text(element(options, 'AircraftType')),
    source: PerformanceSource.littleNavmap,
    fileName,
    fuelUnit: text(element(options, 'FuelAsVolume')) === '1' ? FuelUnit.gallons : FuelUnit.pounds,
    jetFuel: text(element(options, 'JetFuel')) === '1',
    usableFuel: positive(element(perf, 'UsableFuelLbsGal')),
    taxiFuel: positive(element(perf, 'TaxiFuelLbsGal')),
    cruise: { speedKts: cruise.speedKts, fuelFlowPerHour: cruise.fuelFlowPerHour },
    climb: phase(perf, 'Climb'),
    descent: phase(perf, 'Descent'),
    minRunwayFeet: positive(element(perf, 'MinRunwayLengthFt')),
    runwayType: parseRunwayType(text(element(perf, 'RunwayType'))),
  };
}

/**
 * The class a profile plans with: the one the pilot set, else a guess
 * from the fuel and the cruise speed (no speed: the most common class).
 */
export function profileClass(profile: AircraftPerformance): AircraftClassId {
  if (profile.aircraftClass !== undefined && profile.aircraftClass !== null)
    return profile.aircraftClass;
  const speed = profile.cruise.speedKts;
  if (profile.jetFuel) {
    if (speed !== null && speed >= ClassGuessKts.jet) return AircraftClassId.jet;
    if (speed !== null && speed >= ClassGuessKts.regionalTurboprop)
      return AircraftClassId.regionalTurboprop;
    return AircraftClassId.turboprop;
  }
  if (speed !== null && speed < ClassGuessKts.ultralight) return AircraftClassId.ultralight;
  return AircraftClassId.lightPiston;
}
