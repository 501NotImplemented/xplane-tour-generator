/**
 * OurAirports (public domain, https://ourairports.com/data/): the secondary
 * airport source (plan, section 5). It is not a list of airports to fly to —
 * only `apt.dat` says what exists in X-Plane — but it adds the airport type,
 * scheduled service, alternative names in other scripts (Київ, Львів) and
 * the country of airports whose `apt.dat` entry has none.
 */
import { parseCsvRecords } from './csv';

/** OurAirports' `type` column. */
export const OurAirportType = {
  large: 'large_airport',
  medium: 'medium_airport',
  small: 'small_airport',
  heliport: 'heliport',
  seaplaneBase: 'seaplane_base',
  balloonport: 'balloonport',
  closed: 'closed',
} as const;
export type OurAirportType = (typeof OurAirportType)[keyof typeof OurAirportType];

export interface OurAirport {
  /** OurAirports' own numeric id. */
  readonly id: number;
  readonly ident: string;
  readonly type: string;
  readonly name: string;
  readonly latitude: number;
  readonly longitude: number;
  /** ISO 3166-1 alpha-2 */
  readonly isoCountry: string;
  /** ISO 3166-2, e.g. UA-30 */
  readonly isoRegion: string | null;
  readonly municipality: string | null;
  readonly scheduledService: boolean;
  readonly icaoCode: string | null;
  readonly iataCode: string | null;
  readonly gpsCode: string | null;
  readonly localCode: string | null;
  /** Comma-separated alternative names and codes. */
  readonly keywords: string | null;
  readonly wikipediaLink: string | null;
}

export interface OurCountry {
  /** ISO 3166-1 alpha-2 */
  readonly code: string;
  readonly name: string;
  readonly continent: string;
  readonly keywords: string | null;
}

/** The snapshot description shipped next to the files (data/ourairports/snapshot.json). */
export interface OurAirportsSnapshot {
  /** Download date, YYYY-MM-DD. */
  readonly date: string;
  readonly files: {
    readonly airports: string;
    readonly countries: string;
    /** regions.csv; snapshots made before it was added lack it. */
    readonly regions?: string | undefined;
  };
}

/** An ISO 3166-2 region ("UA-46") and its English name ("Lviv Oblast"). */
export interface OurRegion {
  readonly code: string;
  readonly name: string;
}

/** Reads airports.csv; rows without a name or a usable position are left out. */
export function readOurAirports(csv: string): OurAirport[] {
  const airports: OurAirport[] = [];
  for (const row of parseCsvRecords(csv)) {
    const id = Number(row['id']);
    const latitude = numberOrNaN(row['latitude_deg']);
    const longitude = numberOrNaN(row['longitude_deg']);
    const ident = row['ident'] ?? '';
    const name = row['name'] ?? '';
    if (!Number.isInteger(id) || ident === '' || name === '') continue;
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) continue;
    airports.push({
      id,
      ident,
      type: row['type'] ?? '',
      name,
      latitude,
      longitude,
      isoCountry: row['iso_country'] ?? '',
      isoRegion: orNull(row['iso_region']),
      municipality: orNull(row['municipality']),
      scheduledService: row['scheduled_service'] === 'yes',
      icaoCode: orNull(row['icao_code']),
      iataCode: orNull(row['iata_code']),
      gpsCode: orNull(row['gps_code']),
      localCode: orNull(row['local_code']),
      keywords: orNull(row['keywords']),
      wikipediaLink: orNull(row['wikipedia_link']),
    });
  }
  return airports;
}

export function readOurCountries(csv: string): OurCountry[] {
  return parseCsvRecords(csv)
    .filter((row) => (row['code'] ?? '') !== '' && (row['name'] ?? '') !== '')
    .map((row) => ({
      code: row['code'] ?? '',
      name: row['name'] ?? '',
      continent: row['continent'] ?? '',
      keywords: orNull(row['keywords']),
    }));
}

export function readOurRegions(csv: string): OurRegion[] {
  return parseCsvRecords(csv)
    .filter((row) => (row['code'] ?? '') !== '' && (row['name'] ?? '') !== '')
    .map((row) => ({ code: row['code'] ?? '', name: row['name'] ?? '' }));
}

/** Number() reads an empty field as 0; a missing coordinate must not become the equator. */
function numberOrNaN(value: string | undefined): number {
  return value === undefined || value.trim() === '' ? Number.NaN : Number(value);
}

function orNull(value: string | undefined): string | null {
  const trimmed = value?.trim() ?? '';
  return trimmed === '' ? null : trimmed;
}
