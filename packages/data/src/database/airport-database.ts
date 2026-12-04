/**
 * The airport database: SQLite through Node's built-in `node:sqlite` (plan,
 * section 15), one file in the application's data folder.
 *
 * Writes come from importers through `beginImport`, which replaces every
 * airport of one source inside one transaction: a failed or interrupted
 * import leaves the previous data intact. Reads are search and details.
 */
import { DatabaseSync, type StatementSync } from 'node:sqlite';
import type { AirportDetail, AirportSummary, FrequencyDetail } from '@xtour/core';
import type { SurfaceCategory } from '../apt-dat/apt-dat.constants';
import type { AirportKind, AptAirport, RunwayKind } from '../apt-dat/apt-dat-types';
import { foldForSearch, searchWords } from '../search/search-text';
import { migrate } from './migrations';

export interface DataSourceFile {
  readonly kind: string;
  readonly path: string;
  readonly sizeBytes: number;
  readonly modifiedMs: number;
}

/** An import in progress: add airports, then commit (or roll back). */
export interface AirportImport {
  add(airport: AptAirport): void;
  /** Ends the transaction; returns how many airports the source now has. */
  commit(): number;
  rollback(): void;
}

export const DefaultSearchLimit = 20;

const SummaryColumns = `a.ident, a.kind, a.name, a.latitude, a.longitude, a.icao_code, a.iata_code,
  a.country_code, a.country_name, a.city, a.closed, a.longest_runway_m`;

export class AirportDatabase {
  private readonly database: DatabaseSync;

  private constructor(file: string) {
    this.database = new DatabaseSync(file);
    this.database.exec('PRAGMA journal_mode = WAL');
    this.database.exec('PRAGMA foreign_keys = ON');
    migrate(this.database);
  }

  /** Opens (or creates) the database file and brings its schema up to date. */
  static open(file: string): AirportDatabase {
    return new AirportDatabase(file);
  }

  close(): void {
    this.database.close();
  }

  airportCount(): number {
    const row = this.database.prepare('SELECT count(*) AS n FROM airports').get() as { n: number };
    return row.n;
  }

  /** True when this exact file (same size and time) was imported already. */
  isImported(source: DataSourceFile): boolean {
    const row = this.database
      .prepare('SELECT size_bytes, modified_ms FROM data_sources WHERE path = ?')
      .get(source.path) as { size_bytes: number; modified_ms: number } | undefined;
    return row?.size_bytes === source.sizeBytes && row.modified_ms === source.modifiedMs;
  }

  beginImport(source: DataSourceFile): AirportImport {
    return new AirportImportTransaction(this.database, source);
  }

  /**
   * Airports for a typeahead: an exact code (ident, ICAO, IATA, FAA, local)
   * first, then names and codes that start with every word of the query.
   * Open airports come before closed ones.
   */
  search(query: string, limit = DefaultSearchLimit): AirportSummary[] {
    const words = searchWords(query);
    if (words.length === 0) return [];

    const results = new Map<string, AirportSummary>();
    if (words.length === 1) {
      const code = query.trim().toUpperCase();
      const exact = this.database
        .prepare(
          `SELECT ${SummaryColumns} FROM airports a
           WHERE ? IN (a.ident, a.icao_code, a.iata_code, a.faa_code, a.local_code)
           ORDER BY a.closed, a.ident = ? DESC
           LIMIT ?`,
        )
        .all(code, code, limit) as unknown as SummaryRow[];
      for (const row of exact) results.set(row.ident, toSummary(row));
    }

    // Words hold only letters and digits, so quoting them is enough.
    const match = words.map((word) => `"${word}"*`).join(' ');
    const found = this.database
      .prepare(
        `SELECT ${SummaryColumns} FROM airport_search s
         JOIN airports a ON a.id = s.rowid
         WHERE airport_search MATCH ?
         ORDER BY a.closed, bm25(airport_search, 10.0, 1.0)
         LIMIT ?`,
      )
      .all(match, limit) as unknown as SummaryRow[];
    for (const row of found) {
      if (results.size >= limit) break;
      if (!results.has(row.ident)) results.set(row.ident, toSummary(row));
    }
    return [...results.values()];
  }

  airport(ident: string): AirportDetail | undefined {
    const row = this.database
      .prepare(
        `SELECT ${SummaryColumns}, a.id, a.elevation_ft, a.faa_code, a.local_code,
                a.region_code, a.state
         FROM airports a WHERE a.ident = ?`,
      )
      .get(ident) as (SummaryRow & DetailRow) | undefined;
    if (row === undefined) return undefined;
    const runways = this.database
      .prepare(
        `SELECT kind, name, length_m, width_m, surface FROM runways
         WHERE airport_id = ? ORDER BY kind, length_m DESC`,
      )
      .all(row.id) as unknown as RunwayRow[];
    const frequencies = this.database
      .prepare('SELECT kind, megahertz, name FROM frequencies WHERE airport_id = ? ORDER BY rowid')
      .all(row.id) as unknown as FrequencyDetail[];
    return {
      ...toSummary(row),
      elevationFeet: row.elevation_ft,
      faaCode: row.faa_code,
      localCode: row.local_code,
      regionCode: row.region_code,
      state: row.state,
      runways: runways.map((runway) => ({
        kind: runway.kind,
        name: runway.name,
        lengthMeters: runway.length_m,
        widthMeters: runway.width_m,
        surface: runway.surface,
      })),
      frequencies,
    };
  }
}

interface SummaryRow {
  ident: string;
  kind: AirportKind;
  name: string;
  latitude: number;
  longitude: number;
  icao_code: string | null;
  iata_code: string | null;
  country_code: string | null;
  country_name: string | null;
  city: string | null;
  closed: number;
  longest_runway_m: number | null;
}

interface DetailRow {
  id: number;
  elevation_ft: number;
  faa_code: string | null;
  local_code: string | null;
  region_code: string | null;
  state: string | null;
}

interface RunwayRow {
  kind: RunwayKind;
  name: string;
  length_m: number;
  width_m: number;
  surface: SurfaceCategory;
}

function toSummary(row: SummaryRow): AirportSummary {
  return {
    ident: row.ident,
    kind: row.kind,
    name: row.name,
    latitude: row.latitude,
    longitude: row.longitude,
    icaoCode: row.icao_code,
    iataCode: row.iata_code,
    countryCode: row.country_code,
    countryName: row.country_name,
    city: row.city,
    closed: row.closed !== 0,
    longestRunwayMeters: row.longest_runway_m,
  };
}

class AirportImportTransaction implements AirportImport {
  private readonly sourceId: number;
  private readonly insertAirport: StatementSync;
  private readonly insertRunway: StatementSync;
  private readonly insertFrequency: StatementSync;
  private readonly insertSearch: StatementSync;
  private count = 0;
  private open = true;

  constructor(
    private readonly database: DatabaseSync,
    private readonly source: DataSourceFile,
  ) {
    database.exec('BEGIN');
    this.sourceId = this.replaceSource();
    this.insertAirport = database.prepare(
      `INSERT INTO airports (ident, kind, name, latitude, longitude, elevation_ft, icao_code,
         iata_code, faa_code, local_code, country_code, country_name, region_code, state, city,
         closed, longest_runway_m, source_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(ident) DO NOTHING`,
    );
    this.insertRunway = database.prepare(
      `INSERT INTO runways (airport_id, kind, name, length_m, width_m, surface, surface_code,
         end1_number, end1_latitude, end1_longitude, end1_displaced_m,
         end2_number, end2_latitude, end2_longitude, end2_displaced_m)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    this.insertFrequency = database.prepare(
      'INSERT INTO frequencies (airport_id, kind, megahertz, name) VALUES (?, ?, ?, ?)',
    );
    this.insertSearch = database.prepare(
      'INSERT INTO airport_search (rowid, codes, names) VALUES (?, ?, ?)',
    );
  }

  /** Forgets everything the source held before; returns its id. */
  private replaceSource(): number {
    const previous = this.database
      .prepare('SELECT id FROM data_sources WHERE path = ?')
      .get(this.source.path) as { id: number } | undefined;
    if (previous !== undefined) {
      this.database
        .prepare(
          'DELETE FROM airport_search WHERE rowid IN (SELECT id FROM airports WHERE source_id = ?)',
        )
        .run(previous.id);
      this.database.prepare('DELETE FROM airports WHERE source_id = ?').run(previous.id);
      this.database.prepare('DELETE FROM data_sources WHERE id = ?').run(previous.id);
    }
    const inserted = this.database
      .prepare(
        `INSERT INTO data_sources (kind, path, size_bytes, modified_ms, imported_at, airport_count)
         VALUES (?, ?, ?, ?, ?, 0)`,
      )
      .run(
        this.source.kind,
        this.source.path,
        this.source.sizeBytes,
        this.source.modifiedMs,
        new Date().toISOString(),
      );
    return Number(inserted.lastInsertRowid);
  }

  add(airport: AptAirport): void {
    const longest = airport.runways
      .filter((runway) => runway.kind !== 'helipad')
      .reduce<number | null>((max, runway) => Math.max(max ?? 0, runway.lengthMeters), null);
    const result = this.insertAirport.run(
      airport.ident,
      airport.kind,
      airport.name,
      airport.position.latitude,
      airport.position.longitude,
      airport.elevationFeet,
      airport.icaoCode,
      airport.iataCode,
      airport.faaCode,
      airport.localCode,
      airport.countryCode,
      airport.countryName,
      airport.regionCode,
      airport.state,
      airport.city,
      airport.closed ? 1 : 0,
      longest,
      this.sourceId,
    );
    // A second airport with the same ident in one file: the first one wins,
    // as in the simulator.
    if (result.changes === 0) return;
    const id = Number(result.lastInsertRowid);
    this.count += 1;

    for (const runway of airport.runways) {
      const [first, second] = runway.ends;
      if (first === undefined) continue;
      this.insertRunway.run(
        id,
        runway.kind,
        runway.name,
        runway.lengthMeters,
        runway.widthMeters,
        runway.surface,
        runway.surfaceCode,
        first.number,
        first.latitude,
        first.longitude,
        first.displacedThresholdMeters,
        second?.number ?? null,
        second?.latitude ?? null,
        second?.longitude ?? null,
        second?.displacedThresholdMeters ?? null,
      );
    }
    for (const frequency of airport.frequencies) {
      this.insertFrequency.run(id, frequency.kind, frequency.megahertz, frequency.name);
    }
    const codes = [
      airport.ident,
      airport.icaoCode,
      airport.iataCode,
      airport.faaCode,
      airport.localCode,
    ];
    const names = [airport.name, airport.city, airport.state, airport.countryName];
    this.insertSearch.run(id, foldList(codes), foldList(names));
  }

  commit(): number {
    this.ensureOpen();
    this.database
      .prepare('UPDATE data_sources SET airport_count = ? WHERE id = ?')
      .run(this.count, this.sourceId);
    this.database.exec('COMMIT');
    this.open = false;
    return this.count;
  }

  rollback(): void {
    if (!this.open) return;
    this.database.exec('ROLLBACK');
    this.open = false;
  }

  private ensureOpen(): void {
    if (!this.open) throw new Error('This import has already ended.');
  }
}

function foldList(values: readonly (string | null)[]): string {
  return [...new Set(values.filter((value): value is string => value !== null))]
    .map(foldForSearch)
    .join(' ');
}
