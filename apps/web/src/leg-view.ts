/**
 * Words and links of the leg table: the suggested VFR altitude and the
 * SimBrief dispatch link. Kept apart from the component for tests.
 */
import { CommonKey, suggestedVfrAltitude, type FrequencyDetail, type RouteLeg } from '@xtour/core';

const MinutesPerHour = 60;
const MinuteDigits = 2;

/** "1:21": the table's short form of a leg's time. */
export function compactDuration(minutes: number): string {
  const total = Math.max(0, Math.round(minutes));
  return `${Math.floor(total / MinutesPerHour)}:${String(total % MinutesPerHour).padStart(MinuteDigits, '0')}`;
}

/** SimBrief knows airports by ICAO code only: four letters. */
const IcaoCode = /^[A-Z]{4}$/;
const SimBriefDispatch = 'https://www.simbrief.com/system/dispatch.php';

/** A pre-filled SimBrief flight plan, or undefined for strips without an ICAO code. */
export function simBriefUrl(from: string, to: string): string | undefined {
  if (!IcaoCode.test(from) || !IcaoCode.test(to)) return undefined;
  return `${SimBriefDispatch}?${new URLSearchParams({ orig: from, dest: to })}`;
}

export interface LegAirport {
  readonly ident: string;
  readonly name: string;
  readonly elevationFeet?: number | null | undefined;
}

/**
 * The suggested VFR altitude of a leg, for VFR aircraft classes only, over
 * the highest ground on its way when that is known.
 */
export function legAltitude(
  leg: RouteLeg & { readonly ifr?: { readonly cruiseFeet: number } },
  airports: readonly LegAirport[],
  visualRules: boolean,
  highestGroundFeet?: number,
): number | undefined {
  // A leg with an IFR route flies its planned level (section 22).
  if (leg.ifr !== undefined) return leg.ifr.cruiseFeet;
  if (!visualRules) return undefined;
  const elevation = (ident: string) =>
    airports.find((airport) => airport.ident === ident)?.elevationFeet;
  return suggestedVfrAltitude(
    leg.courseMagnetic,
    [elevation(leg.from), elevation(leg.to)],
    highestGroundFeet,
  );
}

const SurfaceKeys: Readonly<Record<string, string>> = {
  asphalt: CommonKey.legsSurfaceAsphalt,
  concrete: CommonKey.legsSurfaceConcrete,
  grass: CommonKey.legsSurfaceGrass,
  dirt: CommonKey.legsSurfaceDirt,
  gravel: CommonKey.legsSurfaceGravel,
  lakebed: CommonKey.legsSurfaceLakebed,
  water: CommonKey.legsSurfaceWater,
  snow: CommonKey.legsSurfaceSnow,
  transparent: CommonKey.legsSurfaceTransparent,
};

/** The translation key of a runway surface from the airport database. */
export function runwaySurfaceKey(surface: string): string {
  return SurfaceKeys[surface] ?? CommonKey.legsSurfaceUnknown;
}

/** Radio calls are the same in every language: ATIS, TWR, GND… */
const FrequencyCalls: Readonly<Record<string, string>> = {
  recorded: 'ATIS',
  delivery: 'DEL',
  ground: 'GND',
  tower: 'TWR',
  approach: 'APP',
  departure: 'DEP',
};

/** "TWR"; the station's own name ("Babice Radio") for UNICOM and kinds without a short call. */
export function frequencyLabel(frequency: FrequencyDetail): string {
  const call = FrequencyCalls[frequency.kind];
  if (call !== undefined) return call;
  return frequency.name.trim() === '' ? frequency.kind.toUpperCase() : frequency.name;
}

const VariationDecimals = 1;

/** "3.4° E", "1.2° W": magnetic variation as charts give it. */
export function formatVariation(degreesEast: number): string {
  const rounded = Number(degreesEast.toFixed(VariationDecimals));
  if (rounded === 0) return '0°';
  return `${Math.abs(rounded).toFixed(VariationDecimals)}° ${rounded > 0 ? 'E' : 'W'}`;
}
