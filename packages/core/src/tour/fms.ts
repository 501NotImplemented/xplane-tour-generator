/**
 * X-Plane flight plans (plan, section 13, "Other formats"): one FMS file of
 * the version 11 format per leg, for `Output/FMS plans/`, where the
 * aircraft's FMS and GPS units load them.
 *
 *   I
 *   1100 Version
 *   CYCLE 2612
 *   ADEP EDFE
 *   ADES EDFM
 *   NUMENR 2
 *   1 EDFE ADEP 364.000000 49.961250 8.643611
 *   1 EDFM ADES 309.000000 49.472500 8.514167
 *
 * Entry types: 1 airport, 28 latitude/longitude point. The via column is
 * ADEP, ADES or DRCT (direct). Altitudes are in feet: field elevation for
 * airports.
 */
import type { Tour, TourLeg, TourStop } from './tour-types';

export const FmsFormat = {
  extension: '.fms',
  version: 1100,
  /** X-Plane's folder for flight plans, below the installation. */
  folder: ['Output', 'FMS plans'],
  coordinateDecimals: 6,
  altitudeDecimals: 6,
} as const;

const EntryType = { airport: 1, latLon: 28 } as const;
const Via = { departure: 'ADEP', destination: 'ADES', direct: 'DRCT' } as const;

const MsPerDay = 86_400_000;
const AiracDays = 28;
/** AIRAC 2501 took effect on 23 January 2025. */
const AiracReference = Date.parse('2025-01-23T00:00:00Z');
const YearDigits = 100;
const CycleDigits = 2;
const LegNumberDigits = 2;

/** The AIRAC cycle in effect on a date, as FMS files name it ("2612"). */
export function airacCycle(at: Date): string {
  const cycles = Math.floor((at.getTime() - AiracReference) / (AiracDays * MsPerDay));
  const effective = new Date(AiracReference + cycles * AiracDays * MsPerDay);
  const year = effective.getUTCFullYear();
  const dayOfYear = Math.floor((effective.getTime() - Date.UTC(year, 0, 1)) / MsPerDay);
  const number = Math.floor(dayOfYear / AiracDays) + 1;
  return `${String(year % YearDigits).padStart(CycleDigits, '0')}${String(number).padStart(CycleDigits, '0')}`;
}

/** FMS idents have no spaces; X-Plane matches airports by ident and position. */
const fmsIdent = (ident: string): string => ident.replace(/\s+/g, '');

function entry(
  type: number,
  ident: string,
  via: string,
  altitudeFeet: number,
  latitude: number,
  longitude: number,
): string {
  return [
    type,
    fmsIdent(ident),
    via,
    altitudeFeet.toFixed(FmsFormat.altitudeDecimals),
    latitude.toFixed(FmsFormat.coordinateDecimals),
    longitude.toFixed(FmsFormat.coordinateDecimals),
  ].join(' ');
}

/** The FMS file of one leg. */
export function legFms(from: TourStop, to: TourStop, leg: TourLeg, cycleAt: Date): string {
  const entries = [
    entry(
      EntryType.airport,
      from.ident,
      Via.departure,
      from.elevationFeet ?? 0,
      from.latitude,
      from.longitude,
    ),
    ...leg.waypoints.map((point, index) =>
      entry(
        point.action !== undefined && point.ident !== null ? EntryType.airport : EntryType.latLon,
        point.ident ?? `WP${index + 1}`,
        Via.direct,
        0,
        point.latitude,
        point.longitude,
      ),
    ),
    entry(
      EntryType.airport,
      to.ident,
      Via.destination,
      to.elevationFeet ?? 0,
      to.latitude,
      to.longitude,
    ),
  ];
  return [
    'I',
    `${FmsFormat.version} Version`,
    `CYCLE ${airacCycle(cycleAt)}`,
    `ADEP ${fmsIdent(from.ident)}`,
    `ADES ${fmsIdent(to.ident)}`,
    `NUMENR ${entries.length}`,
    ...entries,
    '',
  ].join('\n');
}

export interface FmsFile {
  /** File name only, for example "alaska-loop-01-PAMR-PATK.fms". */
  readonly name: string;
  readonly content: string;
}

/** One FMS file per leg; `slug` starts every file name. */
export function tourFms(tour: Tour, slug: string, cycleAt: Date): FmsFile[] {
  return tour.legs.map((leg, index) => {
    const from = tour.stops[index] as TourStop;
    const to = tour.stops[index + 1] as TourStop;
    const number = String(index + 1).padStart(LegNumberDigits, '0');
    return {
      name: `${slug}-${number}-${fmsIdent(from.ident)}-${fmsIdent(to.ident)}${FmsFormat.extension}`,
      content: legFms(from, to, leg, cycleAt),
    };
  });
}
