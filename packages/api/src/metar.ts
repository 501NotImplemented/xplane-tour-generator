/**
 * The latest METAR of the leg's airports, from the Aviation Weather Center
 * (aviationweather.gov, NOAA). An airport without a report of its own, such
 * as a strip, gets the nearest reporting station within
 * `MetarSearch.radiusNm`, with its distance, so the pilot knows how far the
 * weather is from.
 */
import {
  greatCircleDistanceNm,
  type GeoPoint,
  type MetarReport,
  type MetarReports,
} from '@xtour/core';
import type { FetchJson } from './wikimedia-picture';

export interface MetarAirport extends GeoPoint {
  readonly ident: string;
  readonly icaoCode: string | null;
}

export const MetarSearch = {
  radiusNm: 50,
  /** Reports are kept this long before they are asked again. */
  cacheMinutes: 5,
} as const;

const Api = 'https://aviationweather.gov/api/data/metar';
const IcaoCode = /^[A-Z]{4}$/;
const NmPerDegreeLatitude = 60;
const MillisecondsPerSecond = 1000;
const MillisecondsPerMinute = 60_000;
const HalfTurnDegrees = 180;
const DegreesToRadians = Math.PI / HalfTurnDegrees;
/** Decimals of the box's corners: about 100 m. */
const BoxDecimals = 3;
const MinCosine = 0.1;
const Rounding = 10;

interface Station extends GeoPoint {
  readonly report: MetarReport;
}

/** Stations of an answer, those without a raw report left out. */
export function stationsOf(answer: unknown): Station[] {
  if (!Array.isArray(answer)) return [];
  const stations: Station[] = [];
  for (const entry of answer as Record<string, unknown>[]) {
    const { icaoId, rawOb, lat, lon, obsTime, reportTime, name, fltCat } = entry;
    if (typeof icaoId !== 'string' || typeof rawOb !== 'string') continue;
    if (typeof lat !== 'number' || typeof lon !== 'number') continue;
    const observedAt =
      typeof obsTime === 'number'
        ? new Date(obsTime * MillisecondsPerSecond).toISOString()
        : typeof reportTime === 'string'
          ? reportTime
          : '';
    stations.push({
      latitude: lat,
      longitude: lon,
      report: {
        station: icaoId,
        stationName: typeof name === 'string' ? name : null,
        distanceNm: 0,
        raw: rawOb,
        observedAt,
        flightCategory: typeof fltCat === 'string' && fltCat !== '' ? fltCat : null,
      },
    });
  }
  return stations;
}

/** The nearest station within the radius, with its distance. */
export function nearestReport(
  airport: GeoPoint,
  stations: readonly Station[],
  radiusNm: number = MetarSearch.radiusNm,
): MetarReport | null {
  let best: { station: Station; distance: number } | undefined;
  for (const station of stations) {
    const distance = greatCircleDistanceNm(airport, station);
    if (distance <= radiusNm && (best === undefined || distance < best.distance))
      best = { station, distance };
  }
  if (best === undefined) return null;
  return { ...best.station.report, distanceNm: Math.round(best.distance * Rounding) / Rounding };
}

const codeOf = (airport: MetarAirport): string | null =>
  airport.icaoCode ?? (IcaoCode.test(airport.ident) ? airport.ident : null);

/** The box around an airport that holds every station within the radius. */
export function boxAround(airport: GeoPoint, radiusNm: number = MetarSearch.radiusNm): string {
  const latitudeSpan = radiusNm / NmPerDegreeLatitude;
  const longitudeSpan =
    latitudeSpan / Math.max(MinCosine, Math.cos(airport.latitude * DegreesToRadians));
  return [
    airport.latitude - latitudeSpan,
    airport.longitude - longitudeSpan,
    airport.latitude + latitudeSpan,
    airport.longitude + longitudeSpan,
  ]
    .map((value) => value.toFixed(BoxDecimals))
    .join(',');
}

/** The reports of the airports: their own, else the nearest station's. */
export async function findMetars(
  airports: readonly MetarAirport[],
  fetchJson: FetchJson,
): Promise<MetarReports> {
  const result: Record<string, MetarReport | null> = {};
  const codes = [...new Set(airports.map(codeOf).filter((code): code is string => code !== null))];
  const own = new Map<string, MetarReport>();
  if (codes.length > 0) {
    const answer = await fetchJson(
      `${Api}?${new URLSearchParams({ ids: codes.join(','), format: 'json' })}`,
    );
    for (const station of stationsOf(answer)) own.set(station.report.station, station.report);
  }
  for (const airport of airports) {
    const code = codeOf(airport);
    const report = code === null ? undefined : own.get(code);
    if (report !== undefined) {
      result[airport.ident] = report;
      continue;
    }
    const answer = await fetchJson(
      `${Api}?${new URLSearchParams({ bbox: boxAround(airport), format: 'json' })}`,
    );
    result[airport.ident] = nearestReport(airport, stationsOf(answer));
  }
  return result;
}

/** The lookup with a short cache per airport, so a busy page does not ask each time. */
export function metarLookup(
  fetchJson: FetchJson,
  now: () => number = Date.now,
): (airports: readonly MetarAirport[]) => Promise<MetarReports> {
  const cache = new Map<string, { at: number; report: MetarReport | null }>();
  const maxAge = MetarSearch.cacheMinutes * MillisecondsPerMinute;
  return async (airports) => {
    const fresh = (ident: string) => {
      const hit = cache.get(ident);
      return hit !== undefined && now() - hit.at < maxAge ? hit : undefined;
    };
    const missing = airports.filter((airport) => fresh(airport.ident) === undefined);
    if (missing.length > 0) {
      const found = await findMetars(missing, fetchJson);
      for (const [ident, report] of Object.entries(found)) cache.set(ident, { at: now(), report });
    }
    return Object.fromEntries(
      airports.map((airport) => [airport.ident, fresh(airport.ident)?.report ?? null]),
    );
  };
}
