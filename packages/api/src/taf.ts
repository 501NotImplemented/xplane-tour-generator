/**
 * The TAFs of route candidates' airports, from the Aviation Weather Center
 * (aviationweather.gov, NOAA), for the weather check (plan, section 22.1,
 * item 3). An airport without a TAF of its own gets the nearest station's
 * within `TafSearch.radiusNm`, with its distance; those are found with one
 * search over a box around all of them, not one request per airport.
 */
import {
  greatCircleDistanceNm,
  type GeoPoint,
  type TafPeriod,
  type TafReport,
  type TafReports,
} from '@xtour/core';
import type { MetarAirport } from './metar';
import type { FetchJson } from './wikimedia-picture';

export const TafSearch = {
  radiusNm: 50,
  /** TAFs are issued every few hours; kept this long before they are asked again. */
  cacheMinutes: 30,
} as const;

const Api = 'https://aviationweather.gov/api/data/taf';
const IcaoCode = /^[A-Z]{4}$/;
const MillisecondsPerSecond = 1000;
const MillisecondsPerMinute = 60_000;
const KmPerStatuteMile = 1.609344;
/** "6+" statute miles: 10 km or more, as the report means it. */
const UnlimitedVisibilityKm = 10;
const NmPerDegreeLatitude = 60;
const HalfTurnDegrees = 180;
const DegreesToRadians = Math.PI / HalfTurnDegrees;
const BoxDecimals = 3;
const MinCosine = 0.1;
const Rounding = 10;
const CeilingCovers = new Set(['BKN', 'OVC', 'OVX']);
const TemporaryChanges = new Set(['TEMPO', 'PROB']);

const isoOf = (seconds: unknown): string | null =>
  typeof seconds === 'number' ? new Date(seconds * MillisecondsPerSecond).toISOString() : null;

function visibilityKm(value: unknown): number | null {
  if (typeof value === 'number') return Math.round(value * KmPerStatuteMile * Rounding) / Rounding;
  if (typeof value === 'string' && value.endsWith('+')) return UnlimitedVisibilityKm;
  if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) {
    return visibilityKm(Number(value));
  }
  return null;
}

function ceilingFeet(clouds: unknown, verticalVisibility: unknown): number | null {
  const bases = Array.isArray(clouds)
    ? (clouds as Record<string, unknown>[])
        .filter((cloud) => typeof cloud.cover === 'string' && CeilingCovers.has(cloud.cover))
        .map((cloud) => cloud.base)
        .filter((base): base is number => typeof base === 'number')
    : [];
  if (typeof verticalVisibility === 'number') bases.push(verticalVisibility);
  return bases.length === 0 ? null : Math.min(...bases);
}

function periodOf(entry: Record<string, unknown>): TafPeriod | undefined {
  const from = isoOf(entry.timeFrom);
  const to = isoOf(entry.timeTo);
  if (from === null || to === null) return undefined;
  const change = typeof entry.fcstChange === 'string' ? entry.fcstChange : '';
  const probability = typeof entry.probability === 'number' ? entry.probability : null;
  return {
    from,
    to,
    // "PROB30" without TEMPO is a temporary spell too.
    temporary: TemporaryChanges.has(change) || probability !== null,
    probability,
    visibilityKm: visibilityKm(entry.visib),
    ceilingFeet: ceilingFeet(entry.clouds, entry.vertVis),
    weather: typeof entry.wxString === 'string' && entry.wxString !== '' ? entry.wxString : null,
  };
}

interface Station extends GeoPoint {
  readonly report: TafReport;
}

/** The TAFs of an answer; the most recent one per station. */
export function tafsOf(answer: unknown): Station[] {
  if (!Array.isArray(answer)) return [];
  const stations = new Map<string, Station>();
  for (const entry of answer as Record<string, unknown>[]) {
    const { icaoId, rawTAF, lat, lon, validTimeFrom, validTimeTo, fcsts } = entry;
    if (typeof icaoId !== 'string' || typeof rawTAF !== 'string') continue;
    if (typeof lat !== 'number' || typeof lon !== 'number') continue;
    const validFrom = isoOf(validTimeFrom);
    const validTo = isoOf(validTimeTo);
    if (validFrom === null || validTo === null || !Array.isArray(fcsts)) continue;
    const known = stations.get(icaoId);
    if (known !== undefined && known.report.validFrom >= validFrom) continue;
    stations.set(icaoId, {
      latitude: lat,
      longitude: lon,
      report: {
        station: icaoId,
        distanceNm: 0,
        raw: rawTAF,
        validFrom,
        validTo,
        periods: (fcsts as Record<string, unknown>[])
          .map(periodOf)
          .filter((period): period is TafPeriod => period !== undefined),
      },
    });
  }
  return [...stations.values()];
}

/** The box holding every station within the radius of any of the airports. */
export function boxAroundAll(
  airports: readonly GeoPoint[],
  radiusNm: number = TafSearch.radiusNm,
): string {
  const latitudeSpan = radiusNm / NmPerDegreeLatitude;
  const south = Math.min(...airports.map((airport) => airport.latitude)) - latitudeSpan;
  const north = Math.max(...airports.map((airport) => airport.latitude)) + latitudeSpan;
  const widest = Math.max(Math.abs(south), Math.abs(north));
  const longitudeSpan = latitudeSpan / Math.max(MinCosine, Math.cos(widest * DegreesToRadians));
  const west = Math.min(...airports.map((airport) => airport.longitude)) - longitudeSpan;
  const east = Math.max(...airports.map((airport) => airport.longitude)) + longitudeSpan;
  return [south, west, north, east].map((value) => value.toFixed(BoxDecimals)).join(',');
}

const codeOf = (airport: MetarAirport): string | null =>
  airport.icaoCode ?? (IcaoCode.test(airport.ident) ? airport.ident : null);

/** The airports' TAFs: their own, else the nearest station's. */
export async function findTafs(
  airports: readonly MetarAirport[],
  fetchJson: FetchJson,
): Promise<TafReports> {
  const codes = [...new Set(airports.map(codeOf).filter((code): code is string => code !== null))];
  const own = new Map<string, TafReport>();
  if (codes.length > 0) {
    const answer = await fetchJson(
      `${Api}?${new URLSearchParams({ ids: codes.join(','), format: 'json' })}`,
    );
    for (const station of tafsOf(answer)) own.set(station.report.station, station.report);
  }
  const result: Record<string, TafReport | null> = {};
  const missing: MetarAirport[] = [];
  for (const airport of airports) {
    const code = codeOf(airport);
    const report = code === null ? undefined : own.get(code);
    if (report === undefined) missing.push(airport);
    else result[airport.ident] = report;
  }
  if (missing.length > 0) {
    const answer = await fetchJson(
      `${Api}?${new URLSearchParams({ bbox: boxAroundAll(missing), format: 'json' })}`,
    );
    const stations = tafsOf(answer);
    for (const airport of missing) result[airport.ident] = nearestTaf(airport, stations);
  }
  return result;
}

/** The nearest station's TAF within the radius, with its distance. */
export function nearestTaf(
  airport: GeoPoint,
  stations: readonly Station[],
  radiusNm: number = TafSearch.radiusNm,
): TafReport | null {
  let best: { station: Station; distance: number } | undefined;
  for (const station of stations) {
    const distance = greatCircleDistanceNm(airport, station);
    if (distance <= radiusNm && (best === undefined || distance < best.distance))
      best = { station, distance };
  }
  if (best === undefined) return null;
  return { ...best.station.report, distanceNm: Math.round(best.distance * Rounding) / Rounding };
}

/** The lookup with a cache per airport. */
export function tafLookup(
  fetchJson: FetchJson,
  now: () => number = Date.now,
): (airports: readonly MetarAirport[]) => Promise<TafReports> {
  const cache = new Map<string, { at: number; report: TafReport | null }>();
  const maxAge = TafSearch.cacheMinutes * MillisecondsPerMinute;
  return async (airports) => {
    const fresh = (ident: string) => {
      const hit = cache.get(ident);
      return hit !== undefined && now() - hit.at < maxAge ? hit : undefined;
    };
    const missing = airports.filter((airport) => fresh(airport.ident) === undefined);
    if (missing.length > 0) {
      const found = await findTafs(missing, fetchJson);
      for (const [ident, report] of Object.entries(found)) cache.set(ident, { at: now(), report });
    }
    return Object.fromEntries(
      airports.map((airport) => [airport.ident, fresh(airport.ident)?.report ?? null]),
    );
  };
}
