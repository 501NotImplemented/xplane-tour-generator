/**
 * The airport database: SQLite through Node's built-in `node:sqlite` (plan,
 * section 15), one file in the application's data folder.
 *
 * Writes come from importers through `beginImport`, which replaces every
 * airport of one source inside one transaction: a failed or interrupted
 * import leaves the previous data intact. Reads are search and details.
 */
import { renameSync } from 'node:fs';
import { DatabaseSync, type SQLInputValue, type StatementSync } from 'node:sqlite';
import {
  hasActiveFilters,
  AirportMapFlag,
  type AirportDetail,
  type AirportStarts,
  type RampStart,
  type AirportMapPoint,
  type AirportSearchFilters,
  type AirportSummary,
  type CountrySummary,
  type FrequencyDetail,
  type GeneratorAirport,
  type GeneratorRunway,
  isMilitaryAirfield,
} from '@xtour/core';
import type { SurfaceCategory } from '../apt-dat/apt-dat.constants';
import type { AirportKind, AptAirport, RunwayKind } from '../apt-dat/apt-dat-types';
import { AirportMatcher, type MatchableOurAirport } from '../ourairports/airport-matcher';
import type { OurAirport, OurCountry } from '../ourairports/ourairports';
import { foldForSearch, searchWords } from '../search/search-text';
import { LatestSchemaVersion, migrate, userVersion } from './migrations';

export interface DataSourceFile {
  readonly kind: string;
  readonly path: string;
  /** Folder name of the scenery pack, or "Global Airports". */
  readonly packName: string;
  /** 0 wins (scenery_packs.ini order). */
  readonly priority: number;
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
  a.country_code, coalesce(a.country_name, c.name) AS country_name, a.iso_country, a.city,
  a.closed, a.longest_runway_m, a.installed_scenery, a.gateway_3d, o.type AS airport_type,
  coalesce(o.scheduled_service, 0) AS scheduled_service`;
/** Joins SummaryColumns needs; `a` is the airport. */
const SummaryJoins = `LEFT JOIN ourairports o ON o.id = a.ourairports_id
  LEFT JOIN countries c ON c.code = a.iso_country`;

/**
 * Size counts in the text search: "Kyiv" brings up Boryspil and Zhuliany
 * before the city's helipads and the oblast's strips, whose names match
 * as well or better. bm25 is lower for a better match, so the bonus is
 * taken off; a big enough bonus to lift an airliner airport over a few
 * words more, not over a match on its code (codes weigh ten times).
 */
const SearchSizeBonus = `(CASE o.type WHEN 'large_airport' THEN 8 WHEN 'medium_airport' THEN 5
  ELSE 0 END + CASE WHEN coalesce(o.scheduled_service, 0) = 1 THEN 3 ELSE 0 END)`;

const MetadataKey = { ourAirportsSnapshot: 'ourairports.snapshot' } as const;

/**
 * How long a connection waits for another one to finish writing: the MCP
 * server opens the same file while the app imports, and without a wait
 * its migration check fails at once with SQLITE_BUSY.
 */
const BusyTimeoutMs = 5000;
const InMemory = ':memory:';

function connect(file: string): DatabaseSync {
  const database = new DatabaseSync(file, { timeout: BusyTimeoutMs });
  database.exec('PRAGMA journal_mode = WAL');
  database.exec('PRAGMA foreign_keys = ON');
  return database;
}

export class AirportDatabase {
  private readonly database: DatabaseSync;

  private constructor(private readonly file: string) {
    let database = connect(file);
    if (file !== InMemory && userVersion(database) > LatestSchemaVersion) {
      // Made by a newer version of the app (one rolled back since): its
      // schema is unknown here. The database is only read from X-Plane's
      // files and OurAirports, so it is set aside and built again.
      database.close();
      renameSync(file, `${file}.newer-${Date.now()}`);
      database = connect(file);
    }
    this.database = database;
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
    const row = this.database
      .prepare('SELECT count(*) AS n FROM airports WHERE effective = 1')
      .get() as { n: number };
    return row.n;
  }

  /** True when this exact file (same size and time) was imported already. */
  isImported(source: DataSourceFile): boolean {
    const row = this.database
      .prepare('SELECT size_bytes, modified_ms FROM data_sources WHERE path = ?')
      .get(source.path) as { size_bytes: number; modified_ms: number } | undefined;
    return row?.size_bytes === source.sizeBytes && row.modified_ms === source.modifiedMs;
  }

  /**
   * The import writes on a connection of its own: until it commits, search,
   * the map and the generator read the airports as they were (WAL), instead
   * of seeing the source's old rows already gone for the minutes a large
   * apt.dat takes.
   */
  beginImport(source: DataSourceFile): AirportImport {
    const own = this.file !== InMemory;
    return new AirportImportTransaction(own ? connect(this.file) : this.database, source, own);
  }

  /**
   * Airports for a typeahead: an exact code (ident, ICAO, IATA, FAA, local)
   * first, then names and codes that start with every word of the query.
   * Open airports come before closed ones. Filters narrow the result; with
   * filters and no words, the airports with the longest runways come first.
   */
  search(
    query: string,
    filters: AirportSearchFilters = {},
    limit = DefaultSearchLimit,
  ): AirportSummary[] {
    const words = searchWords(query);
    const filter = filterSql(filters);
    if (words.length === 0) {
      if (!hasActiveFilters(filters)) return [];
      const rows = this.database
        .prepare(
          `SELECT ${SummaryColumns} FROM airports a ${SummaryJoins}
           WHERE a.effective = 1 ${filter.sql}
           ORDER BY a.closed, a.longest_runway_m IS NULL, a.longest_runway_m DESC, a.ident
           LIMIT ?`,
        )
        .all(...filter.params, limit) as unknown as SummaryRow[];
      return rows.map(toSummary);
    }

    const results = new Map<string, AirportSummary>();
    if (words.length === 1) {
      const code = query.trim().toUpperCase();
      const exact = this.database
        .prepare(
          `SELECT ${SummaryColumns} FROM airports a ${SummaryJoins}
           WHERE a.effective = 1
             AND ? IN (a.ident, a.icao_code, a.iata_code, a.faa_code, a.local_code)
             ${filter.sql}
           ORDER BY a.closed, a.ident = ? DESC
           LIMIT ?`,
        )
        .all(code, ...filter.params, code, limit) as unknown as SummaryRow[];
      for (const row of exact) results.set(row.ident, toSummary(row));
    }

    // Words hold only letters and digits, so quoting them is enough.
    const match = words.map((word) => `"${word}"*`).join(' ');
    const found = this.database
      .prepare(
        `SELECT ${SummaryColumns} FROM airport_search s
         JOIN airports a ON a.id = s.rowid ${SummaryJoins}
         WHERE airport_search MATCH ? AND a.effective = 1 ${filter.sql}
         ORDER BY a.closed, bm25(airport_search, 10.0, 1.0) - ${SearchSizeBonus}
         LIMIT ?`,
      )
      .all(match, ...filter.params, limit) as unknown as SummaryRow[];
    for (const row of found) {
      if (results.size >= limit) break;
      if (!results.has(row.ident)) results.set(row.ident, toSummary(row));
    }
    return [...results.values()];
  }

  /** Every airport X-Plane uses that passes the filters, for the map. */
  mapPoints(filters: AirportSearchFilters = {}): AirportMapPoint[] {
    const filter = filterSql(filters);
    const rows = this.database
      .prepare(
        `SELECT a.ident, a.longitude, a.latitude, a.kind, a.closed, a.installed_scenery, a.gateway_3d,
                coalesce(o.scheduled_service, 0) AS scheduled, a.longest_runway_m, o.type
         FROM airports a ${SummaryJoins}
         WHERE a.effective = 1 ${filter.sql}`,
      )
      .all(...filter.params) as unknown as MapRow[];
    return rows.map((row) => [
      row.ident,
      row.longitude,
      row.latitude,
      row.kind,
      (row.closed ? AirportMapFlag.closed : 0) |
        (row.installed_scenery ? AirportMapFlag.installed : 0) |
        (row.gateway_3d ? AirportMapFlag.gateway3d : 0) |
        (row.scheduled ? AirportMapFlag.scheduled : 0),
      row.longest_runway_m === null ? null : Math.round(row.longest_runway_m),
      row.type,
    ]);
  }

  /**
   * Land airports X-Plane uses, with their land runways, for the route
   * generator (M3). The generator filters them by aircraft class itself.
   */
  generatorPool(): GeneratorAirport[] {
    const runways = new Map<number, GeneratorRunway[]>();
    const runwayRows = this.database
      .prepare(
        `SELECT r.airport_id, r.length_m, r.surface, r.kind FROM runways r
         JOIN airports a ON a.id = r.airport_id
         WHERE a.effective = 1`,
      )
      .all() as unknown as {
      airport_id: number;
      length_m: number;
      surface: string;
      kind: RunwayKind;
    }[];
    for (const row of runwayRows) {
      const list = runways.get(row.airport_id) ?? [];
      list.push({ lengthMeters: row.length_m, surface: row.surface, kind: row.kind });
      runways.set(row.airport_id, list);
    }
    const rows = this.database
      .prepare(
        `SELECT a.id, a.ident, a.name, a.latitude, a.longitude, a.elevation_ft, a.kind, a.closed,
                a.iso_country, a.installed_scenery, a.gateway_3d, o.type AS airport_type,
                coalesce(o.scheduled_service, 0) AS scheduled_service,
                o.name AS ourairports_name, o.keywords, o.iso_region
         FROM airports a LEFT JOIN ourairports o ON o.id = a.ourairports_id
         WHERE a.effective = 1`,
      )
      .all() as unknown as PoolRow[];
    return rows.map((row) => ({
      ident: row.ident,
      name: row.name,
      latitude: row.latitude,
      longitude: row.longitude,
      kind: row.kind,
      closed: row.closed === 1,
      isoCountry: row.iso_country,
      ...(row.iso_region === null ? {} : { isoRegion: row.iso_region }),
      airportType: row.airport_type,
      scheduledService: row.scheduled_service === 1,
      installedScenery: row.installed_scenery === 1,
      gateway3d: row.gateway_3d === 1,
      military: isMilitaryAirfield(row.ident, [row.name, row.ourairports_name, row.keywords]),
      elevationFeet: row.elevation_ft,
      runways: runways.get(row.id) ?? [],
    }));
  }

  /** Countries with at least one airport X-Plane uses, by English name. */
  countries(): CountrySummary[] {
    return this.database
      .prepare(
        `SELECT a.iso_country AS code, coalesce(c.name, a.iso_country) AS name,
                count(*) AS airportCount
         FROM airports a LEFT JOIN countries c ON c.code = a.iso_country
         WHERE a.effective = 1 AND a.iso_country IS NOT NULL AND a.iso_country <> ''
         GROUP BY a.iso_country
         ORDER BY name`,
      )
      .all() as unknown as CountrySummary[];
  }

  airport(ident: string): AirportDetail | undefined {
    // `+a.effective`: SQLite would otherwise pick the (effective, …) index
    // and read every airport; the ident index finds the few rows at once.
    const row = this.database
      .prepare(
        `SELECT ${SummaryColumns}, a.id, a.elevation_ft, a.faa_code, a.local_code,
                a.region_code, a.state, o.iso_region, o.wikipedia_link
         FROM airports a ${SummaryJoins} WHERE a.ident = ? AND +a.effective = 1`,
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
    const packs = this.database
      .prepare(
        `SELECT s.pack_name AS packName, s.kind FROM airports a
         JOIN data_sources s ON s.id = a.source_id
         WHERE a.ident = ? ORDER BY s.priority`,
      )
      .all(ident) as unknown as { packName: string; kind: string }[];
    return {
      ...toSummary(row),
      elevationFeet: row.elevation_ft,
      faaCode: row.faa_code,
      localCode: row.local_code,
      regionCode: row.region_code,
      state: row.state,
      isoRegion: row.iso_region,
      wikipediaLink: row.wikipedia_link,
      runways: runways.map((runway) => ({
        kind: runway.kind,
        name: runway.name,
        lengthMeters: runway.length_m,
        widthMeters: runway.width_m,
        surface: runway.surface,
      })),
      frequencies,
      sceneryPacks: packs.map((pack) => ({ packName: pack.packName, kind: pack.kind })),
    };
  }

  /** Where a flight can start at the airport X-Plane uses for the ident (M8). */
  airportStarts(ident: string): AirportStarts | undefined {
    const row = this.database
      .prepare('SELECT id FROM airports WHERE ident = ? AND +effective = 1')
      .get(ident) as { id: number } | undefined;
    if (row === undefined) return undefined;
    const ramps = this.database
      .prepare(
        `SELECT name, type, aircraft_types AS aircraftTypes FROM start_locations
         WHERE airport_id = ? ORDER BY rowid`,
      )
      .all(row.id) as unknown as RampStart[];
    const runways = this.database
      .prepare(
        `SELECT end1_number, end2_number FROM runways
         WHERE airport_id = ? AND kind <> 'helipad' ORDER BY length_m DESC`,
      )
      .all(row.id) as unknown as { end1_number: string; end2_number: string | null }[];
    return {
      ident,
      ramps: ramps.map((ramp) => ({ ...ramp })),
      runways: runways.flatMap((runway) =>
        runway.end2_number === null
          ? [runway.end1_number]
          : [runway.end1_number, runway.end2_number],
      ),
    };
  }

  /**
   * Ends a refresh: forgets sources that are gone (a pack removed or
   * disabled), stores the current priorities, and recomputes which row of
   * each airport X-Plane uses and which airports have installed scenery.
   */
  finishRefresh(current: readonly Pick<DataSourceFile, 'path' | 'packName' | 'priority'>[]): {
    removedSources: number;
  } {
    const database = this.database;
    database.exec('BEGIN');
    try {
      const known = database.prepare('SELECT id, path FROM data_sources').all() as {
        id: number;
        path: string;
      }[];
      const wanted = new Map(current.map((source) => [source.path, source]));
      let removedSources = 0;
      for (const source of known) {
        const next = wanted.get(source.path);
        if (next === undefined) {
          deleteSource(database, source.id);
          removedSources += 1;
        } else {
          database
            .prepare('UPDATE data_sources SET priority = ?, pack_name = ? WHERE id = ?')
            .run(next.priority, next.packName, source.id);
        }
      }
      database.exec(`UPDATE airports SET effective = 0;
        UPDATE airports SET effective = 1 WHERE id IN (
          SELECT id FROM (
            SELECT a.id, row_number() OVER (
              PARTITION BY a.ident ORDER BY s.priority, a.id) AS rank
            FROM airports a JOIN data_sources s ON s.id = a.source_id)
          WHERE rank = 1);
        UPDATE airports SET installed_scenery = ident IN (
          SELECT a.ident FROM airports a JOIN data_sources s ON s.id = a.source_id
          WHERE s.kind = 'custom');
        UPDATE airports SET gateway_3d = ident IN (
          SELECT ident FROM airports WHERE gui_label = '3D');`);
      this.linkOurAirports();
      database.exec('COMMIT');
      return { removedSources };
    } catch (error) {
      database.exec('ROLLBACK');
      throw error;
    }
  }

  /** Date of the OurAirports snapshot in the database, or null. */
  ourAirportsSnapshot(): string | null {
    const row = this.database
      .prepare('SELECT value FROM metadata WHERE key = ?')
      .get(MetadataKey.ourAirportsSnapshot) as { value: string } | undefined;
    return row?.value ?? null;
  }

  /**
   * Replaces the OurAirports data with a new snapshot. Every airport is
   * matched again at the next `finishRefresh`.
   */
  replaceOurAirports(
    snapshot: string,
    airports: readonly OurAirport[],
    countries: readonly OurCountry[],
  ): void {
    const database = this.database;
    database.exec('BEGIN');
    try {
      database.exec('DELETE FROM ourairports; DELETE FROM countries;');
      const insertAirport = database.prepare(
        `INSERT OR IGNORE INTO ourairports (id, ident, type, name, latitude, longitude, iso_country,
           iso_region, municipality, scheduled_service, icao_code, iata_code, gps_code, local_code,
           keywords, wikipedia_link)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      for (const a of airports) {
        insertAirport.run(
          a.id,
          a.ident,
          a.type,
          a.name,
          a.latitude,
          a.longitude,
          a.isoCountry,
          a.isoRegion,
          a.municipality,
          a.scheduledService ? 1 : 0,
          a.icaoCode,
          a.iataCode,
          a.gpsCode,
          a.localCode,
          a.keywords,
          a.wikipediaLink,
        );
      }
      const insertCountry = database.prepare(
        'INSERT OR IGNORE INTO countries (code, name, continent, keywords) VALUES (?, ?, ?, ?)',
      );
      for (const c of countries) insertCountry.run(c.code, c.name, c.continent, c.keywords);
      database
        .prepare('INSERT OR REPLACE INTO metadata (key, value) VALUES (?, ?)')
        .run(MetadataKey.ourAirportsSnapshot, snapshot);
      database.exec('UPDATE airports SET linked = 0');
      database.exec('COMMIT');
    } catch (error) {
      database.exec('ROLLBACK');
      throw error;
    }
  }

  /**
   * Matches every airport not yet matched against the OurAirports snapshot
   * (see AirportMatcher), and puts the names found there into search.
   */
  private linkOurAirports(): void {
    const database = this.database;
    const pending = database
      .prepare(
        `SELECT id, ident, kind, name, latitude, longitude, icao_code, iata_code, faa_code,
                local_code, city, state, country_name
         FROM airports WHERE linked = 0`,
      )
      .all() as unknown as LinkRow[];
    if (pending.length === 0) return;

    const rows = database
      .prepare(
        `SELECT id, ident, type, name, latitude, longitude, iso_country AS isoCountry,
                icao_code AS icaoCode, iata_code AS iataCode, gps_code AS gpsCode,
                local_code AS localCode, municipality, keywords
         FROM ourairports`,
      )
      .all() as unknown as OurAirportRow[];
    const matcher = new AirportMatcher(rows);
    const byId = new Map(rows.map((row) => [row.id, row]));
    const countries = new Map(
      (
        database.prepare('SELECT code, name FROM countries').all() as {
          code: string;
          name: string;
        }[]
      ).map((country) => [country.code, country.name]),
    );

    const update = database.prepare(
      'UPDATE airports SET ourairports_id = ?, iso_country = ?, linked = 1 WHERE id = ?',
    );
    const deleteSearch = database.prepare('DELETE FROM airport_search WHERE rowid = ?');
    const insertSearch = database.prepare(
      'INSERT INTO airport_search (rowid, codes, names) VALUES (?, ?, ?)',
    );
    for (const airport of pending) {
      const match = matcher.match({
        ident: airport.ident,
        kind: airport.kind,
        latitude: airport.latitude,
        longitude: airport.longitude,
        icaoCode: airport.icao_code,
        faaCode: airport.faa_code,
        localCode: airport.local_code,
      });
      update.run(match.ourAirportId, match.isoCountry, airport.id);
      const ours = match.ourAirportId === null ? undefined : byId.get(match.ourAirportId);
      const text = searchText({
        codes: [
          airport.ident,
          airport.icao_code,
          airport.iata_code,
          airport.faa_code,
          airport.local_code,
          ours?.ident ?? null,
          ours?.iataCode ?? null,
          ours?.gpsCode ?? null,
        ],
        names: [
          airport.name,
          airport.city,
          airport.state,
          airport.country_name,
          ours?.name ?? null,
          ours?.municipality ?? null,
          ...(ours?.keywords?.split(',') ?? []),
          match.isoCountry === null ? null : (countries.get(match.isoCountry) ?? null),
        ],
      });
      deleteSearch.run(airport.id);
      insertSearch.run(airport.id, text.codes, text.names);
    }
  }
}

interface PoolRow {
  id: number;
  ident: string;
  name: string;
  latitude: number;
  longitude: number;
  elevation_ft: number;
  kind: string;
  closed: number;
  iso_country: string | null;
  installed_scenery: number;
  gateway_3d: number;
  airport_type: string | null;
  scheduled_service: number;
  ourairports_name: string | null;
  keywords: string | null;
  iso_region: string | null;
}

interface MapRow {
  ident: string;
  longitude: number;
  latitude: number;
  kind: string;
  closed: number;
  installed_scenery: number;
  gateway_3d: number;
  scheduled: number;
  longest_runway_m: number | null;
  type: string | null;
}

interface LinkRow {
  id: number;
  ident: string;
  kind: string;
  name: string;
  latitude: number;
  longitude: number;
  icao_code: string | null;
  iata_code: string | null;
  faa_code: string | null;
  local_code: string | null;
  city: string | null;
  state: string | null;
  country_name: string | null;
}

interface OurAirportRow extends MatchableOurAirport {
  name: string;
  iataCode: string | null;
  municipality: string | null;
  keywords: string | null;
}

/** The two search columns, folded (see search-text.ts). */
function searchText(values: {
  codes: readonly (string | null)[];
  names: readonly (string | null)[];
}): { codes: string; names: string } {
  return { codes: foldList(values.codes), names: foldList(values.names) };
}

/**
 * The filters as SQL conditions on `a` (airports), `o` (ourairports),
 * each starting with AND, and their parameters in order.
 */
function filterSql(filters: AirportSearchFilters): { sql: string; params: SQLInputValue[] } {
  const conditions: string[] = [];
  const params: SQLInputValue[] = [];
  const inList = (column: string, values: readonly string[] | undefined) => {
    if (!values || values.length === 0) return;
    conditions.push(`AND ${column} IN (${values.map(() => '?').join(', ')})`);
    params.push(...values);
  };
  inList('a.kind', filters.kinds);
  inList('a.iso_country', filters.countries);
  inList('o.type', filters.types);
  if (filters.openOnly) conditions.push('AND a.closed = 0');
  if (filters.installedOnly) conditions.push('AND a.installed_scenery = 1');
  if (filters.scheduledOnly) conditions.push('AND o.scheduled_service = 1');

  // Surface and length: both on the same runway.
  const surfaces = filters.surfaces ?? [];
  const minLength = filters.minRunwayMeters ?? 0;
  if (surfaces.length > 0 || minLength > 0) {
    let runway = `SELECT 1 FROM runways r WHERE r.airport_id = a.id AND r.kind <> 'helipad'`;
    if (surfaces.length > 0) {
      runway += ` AND r.surface IN (${surfaces.map(() => '?').join(', ')})`;
      params.push(...surfaces);
    }
    if (minLength > 0) {
      runway += ' AND r.length_m >= ?';
      params.push(minLength);
    }
    conditions.push(`AND EXISTS (${runway})`);
  }
  return { sql: conditions.join(' '), params };
}

/** Removes a source with its airports, their runways, frequencies and search rows. */
function deleteSource(database: DatabaseSync, sourceId: number): void {
  database
    .prepare(
      'DELETE FROM airport_search WHERE rowid IN (SELECT id FROM airports WHERE source_id = ?)',
    )
    .run(sourceId);
  database.prepare('DELETE FROM airports WHERE source_id = ?').run(sourceId);
  database.prepare('DELETE FROM data_sources WHERE id = ?').run(sourceId);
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
  iso_country: string | null;
  city: string | null;
  closed: number;
  longest_runway_m: number | null;
  installed_scenery: number;
  gateway_3d: number;
  airport_type: string | null;
  scheduled_service: number;
}

interface DetailRow {
  id: number;
  elevation_ft: number;
  faa_code: string | null;
  local_code: string | null;
  region_code: string | null;
  state: string | null;
  iso_region: string | null;
  wikipedia_link: string | null;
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
    isoCountry: row.iso_country,
    airportType: row.airport_type,
    scheduledService: row.scheduled_service !== 0,
    city: row.city,
    closed: row.closed !== 0,
    longestRunwayMeters: row.longest_runway_m,
    installedScenery: row.installed_scenery !== 0,
    gateway3d: row.gateway_3d !== 0,
  };
}

class AirportImportTransaction implements AirportImport {
  private readonly sourceId: number;
  private readonly insertAirport: StatementSync;
  private readonly insertRunway: StatementSync;
  private readonly insertFrequency: StatementSync;
  private readonly insertStart: StatementSync;
  private readonly insertSearch: StatementSync;
  private count = 0;
  private open = true;

  /** Airports whose effective row may change: the source's old ones and its new ones. */
  private readonly touched = new Set<string>();

  constructor(
    private readonly database: DatabaseSync,
    private readonly source: DataSourceFile,
    /** Whether the connection is the import's own, closed when it ends. */
    private readonly ownConnection = false,
  ) {
    database.exec('BEGIN IMMEDIATE');
    this.sourceId = this.replaceSource();
    this.insertAirport = database.prepare(
      `INSERT INTO airports (ident, kind, name, latitude, longitude, elevation_ft, icao_code,
         iata_code, faa_code, local_code, country_code, country_name, region_code, state, city,
         closed, gui_label, longest_runway_m, source_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(ident, source_id) DO NOTHING`,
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
    this.insertStart = database.prepare(
      `INSERT INTO start_locations (airport_id, name, type, aircraft_types, latitude, longitude,
         heading) VALUES (?, ?, ?, ?, ?, ?, ?)`,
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
      const idents = this.database
        .prepare('SELECT ident FROM airports WHERE source_id = ?')
        .all(previous.id) as { ident: string }[];
      for (const row of idents) this.touched.add(row.ident);
      deleteSource(this.database, previous.id);
    }
    const inserted = this.database
      .prepare(
        `INSERT INTO data_sources (kind, path, pack_name, priority, size_bytes, modified_ms,
           imported_at, airport_count)
         VALUES (?, ?, ?, ?, ?, ?, ?, 0)`,
      )
      .run(
        this.source.kind,
        this.source.path,
        this.source.packName,
        this.source.priority,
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
      airport.guiLabel,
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
    for (const start of airport.startLocations) {
      this.insertStart.run(
        id,
        start.name,
        start.type,
        start.aircraftTypes,
        start.latitude,
        start.longitude,
        start.headingDegrees,
      );
    }
    for (const frequency of airport.frequencies) {
      this.insertFrequency.run(id, frequency.kind, frequency.megahertz, frequency.name);
    }
    // OurAirports' names are added when the airport is matched (linkOurAirports).
    const text = searchText({
      codes: [
        airport.ident,
        airport.icaoCode,
        airport.iataCode,
        airport.faaCode,
        airport.localCode,
      ],
      names: [airport.name, airport.city, airport.state, airport.countryName],
    });
    this.insertSearch.run(id, text.codes, text.names);
  }

  commit(): number {
    this.ensureOpen();
    this.database
      .prepare('UPDATE data_sources SET airport_count = ? WHERE id = ?')
      .run(this.count, this.sourceId);
    this.markEffective();
    this.database.exec('COMMIT');
    this.end();
    return this.count;
  }

  rollback(): void {
    if (!this.open) return;
    this.database.exec('ROLLBACK');
    this.end();
  }

  /**
   * Which row of each airport the source touched X-Plane uses, worked out
   * before the commit: readers go from the old airports straight to the
   * new ones, never to none. finishRefresh works it out again for all.
   */
  private markEffective(): void {
    const added = this.database
      .prepare('SELECT ident FROM airports WHERE source_id = ?')
      .all(this.sourceId) as { ident: string }[];
    for (const row of added) this.touched.add(row.ident);
    if (this.touched.size === 0) return;
    this.database.exec('CREATE TEMP TABLE IF NOT EXISTS touched_idents (ident TEXT PRIMARY KEY)');
    this.database.exec('DELETE FROM touched_idents');
    const insert = this.database.prepare('INSERT OR IGNORE INTO touched_idents (ident) VALUES (?)');
    for (const ident of this.touched) insert.run(ident);
    this.database.exec(`UPDATE airports SET effective = 0
        WHERE ident IN (SELECT ident FROM touched_idents);
      UPDATE airports SET effective = 1 WHERE id IN (
        SELECT id FROM (
          SELECT a.id, row_number() OVER (
            PARTITION BY a.ident ORDER BY s.priority, a.id) AS rank
          FROM airports a JOIN data_sources s ON s.id = a.source_id
          WHERE a.ident IN (SELECT ident FROM touched_idents))
        WHERE rank = 1);
      UPDATE airports SET installed_scenery = ident IN (
          SELECT a.ident FROM airports a JOIN data_sources s ON s.id = a.source_id
          WHERE s.kind = 'custom')
        WHERE ident IN (SELECT ident FROM touched_idents);
      UPDATE airports SET gateway_3d = ident IN (
          SELECT ident FROM airports WHERE gui_label = '3D')
        WHERE ident IN (SELECT ident FROM touched_idents);
      DELETE FROM touched_idents;`);
  }

  private end(): void {
    this.open = false;
    if (this.ownConnection) this.database.close();
  }

  private ensureOpen(): void {
    if (!this.open) throw new Error('This import has already ended.');
  }
}

function foldList(values: readonly (string | null)[]): string {
  const present = values.map((value) => value?.trim() ?? '').filter((value) => value !== '');
  return [...new Set(present)].map(foldForSearch).join(' ');
}
