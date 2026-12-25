/**
 * The database schema, as an ordered list of SQL migrations (plan, section
 * 15: no ORM). SQLite's `user_version` records how many have run; a new
 * migration is appended, never edited once released.
 *
 * The SQL lives in TypeScript rather than in .sql files so that it travels
 * inside the single executable without an asset lookup.
 */
import type { DatabaseSync } from 'node:sqlite';

export interface Migration {
  readonly version: number;
  readonly description: string;
  readonly sql: string;
}

export const Migrations: readonly Migration[] = [
  {
    version: 1,
    description: 'airports from apt.dat, their runways and frequencies, and search',
    sql: `
      CREATE TABLE data_sources (
        id            INTEGER PRIMARY KEY,
        kind          TEXT    NOT NULL,          -- 'apt.dat-global', later 'apt.dat-custom', 'ourairports'
        path          TEXT    NOT NULL UNIQUE,
        size_bytes    INTEGER NOT NULL,
        modified_ms   INTEGER NOT NULL,
        imported_at   TEXT    NOT NULL,          -- ISO 8601
        airport_count INTEGER NOT NULL
      );

      CREATE TABLE airports (
        id               INTEGER PRIMARY KEY,
        ident            TEXT    NOT NULL UNIQUE, -- the apt.dat header code
        kind             TEXT    NOT NULL,        -- land | seaplane-base | heliport
        name             TEXT    NOT NULL,
        latitude         REAL    NOT NULL,
        longitude        REAL    NOT NULL,
        elevation_ft     REAL    NOT NULL,
        icao_code        TEXT,
        iata_code        TEXT,
        faa_code         TEXT,
        local_code       TEXT,
        country_code     TEXT,                    -- ISO 3166-1 alpha-3
        country_name     TEXT,
        region_code      TEXT,
        state            TEXT,
        city             TEXT,
        closed           INTEGER NOT NULL,
        longest_runway_m REAL,                    -- land and water runways; NULL for pads only
        source_id        INTEGER NOT NULL REFERENCES data_sources(id)
      );
      CREATE INDEX airports_country ON airports(country_code);
      CREATE INDEX airports_position ON airports(latitude, longitude);
      CREATE INDEX airports_icao ON airports(icao_code);
      CREATE INDEX airports_iata ON airports(iata_code);

      CREATE TABLE runways (
        id               INTEGER PRIMARY KEY,
        airport_id       INTEGER NOT NULL REFERENCES airports(id) ON DELETE CASCADE,
        kind             TEXT    NOT NULL,        -- land | water | helipad
        name             TEXT    NOT NULL,
        length_m         REAL    NOT NULL,
        width_m          REAL    NOT NULL,
        surface          TEXT    NOT NULL,
        surface_code     INTEGER NOT NULL,
        end1_number      TEXT    NOT NULL,
        end1_latitude    REAL    NOT NULL,
        end1_longitude   REAL    NOT NULL,
        end1_displaced_m REAL    NOT NULL,
        end2_number      TEXT,                    -- NULL for helipads
        end2_latitude    REAL,
        end2_longitude   REAL,
        end2_displaced_m REAL
      );
      CREATE INDEX runways_airport ON runways(airport_id);

      CREATE TABLE frequencies (
        airport_id INTEGER NOT NULL REFERENCES airports(id) ON DELETE CASCADE,
        kind       TEXT    NOT NULL,
        megahertz  REAL    NOT NULL,
        name       TEXT    NOT NULL
      );
      CREATE INDEX frequencies_airport ON frequencies(airport_id);

      -- rowid = airports.id. Text is folded by the application (search-text.ts),
      -- so the tokenizer must not change it again.
      CREATE VIRTUAL TABLE airport_search USING fts5(
        codes, names,
        tokenize = 'unicode61 remove_diacritics 0'
      );
    `,
  },
  {
    version: 2,
    description: 'one airport row per source, scenery pack priority, effective and installed flags',
    // Everything here is derived from X-Plane's files, so the tables are
    // rebuilt and the next refresh imports them again.
    sql: `
      DROP TABLE airport_search;
      DROP TABLE frequencies;
      DROP TABLE runways;
      DROP TABLE airports;
      DROP TABLE data_sources;

      CREATE TABLE data_sources (
        id            INTEGER PRIMARY KEY,
        kind          TEXT    NOT NULL,          -- 'global' | 'custom'
        path          TEXT    NOT NULL UNIQUE,
        pack_name     TEXT    NOT NULL,
        priority      INTEGER NOT NULL,          -- 0 wins: scenery_packs.ini order
        size_bytes    INTEGER NOT NULL,
        modified_ms   INTEGER NOT NULL,
        imported_at   TEXT    NOT NULL,
        airport_count INTEGER NOT NULL
      );

      CREATE TABLE airports (
        id                INTEGER PRIMARY KEY,
        ident             TEXT    NOT NULL,
        kind              TEXT    NOT NULL,
        name              TEXT    NOT NULL,
        latitude          REAL    NOT NULL,
        longitude         REAL    NOT NULL,
        elevation_ft      REAL    NOT NULL,
        icao_code         TEXT,
        iata_code         TEXT,
        faa_code          TEXT,
        local_code        TEXT,
        country_code      TEXT,
        country_name      TEXT,
        region_code       TEXT,
        state             TEXT,
        city              TEXT,
        closed            INTEGER NOT NULL,
        gui_label         TEXT,
        longest_runway_m  REAL,
        source_id         INTEGER NOT NULL REFERENCES data_sources(id),
        -- The row X-Plane uses: from the highest-priority source that has the ident.
        effective         INTEGER NOT NULL DEFAULT 0,
        -- A custom pack has the airport, or the global file marks it 3D.
        installed_scenery INTEGER NOT NULL DEFAULT 0,
        UNIQUE (ident, source_id)
      );
      CREATE INDEX airports_ident ON airports(ident);
      CREATE INDEX airports_source ON airports(source_id);
      CREATE INDEX airports_effective_country ON airports(effective, country_code);
      CREATE INDEX airports_effective_position ON airports(effective, latitude, longitude);
      CREATE INDEX airports_icao ON airports(icao_code);
      CREATE INDEX airports_iata ON airports(iata_code);

      CREATE TABLE runways (
        id               INTEGER PRIMARY KEY,
        airport_id       INTEGER NOT NULL REFERENCES airports(id) ON DELETE CASCADE,
        kind             TEXT    NOT NULL,
        name             TEXT    NOT NULL,
        length_m         REAL    NOT NULL,
        width_m          REAL    NOT NULL,
        surface          TEXT    NOT NULL,
        surface_code     INTEGER NOT NULL,
        end1_number      TEXT    NOT NULL,
        end1_latitude    REAL    NOT NULL,
        end1_longitude   REAL    NOT NULL,
        end1_displaced_m REAL    NOT NULL,
        end2_number      TEXT,
        end2_latitude    REAL,
        end2_longitude   REAL,
        end2_displaced_m REAL
      );
      CREATE INDEX runways_airport ON runways(airport_id);

      CREATE TABLE frequencies (
        airport_id INTEGER NOT NULL REFERENCES airports(id) ON DELETE CASCADE,
        kind       TEXT    NOT NULL,
        megahertz  REAL    NOT NULL,
        name       TEXT    NOT NULL
      );
      CREATE INDEX frequencies_airport ON frequencies(airport_id);

      CREATE VIRTUAL TABLE airport_search USING fts5(
        codes, names,
        tokenize = 'unicode61 remove_diacritics 0'
      );
    `,
  },
  {
    version: 3,
    description: 'OurAirports snapshot, countries, and the link of each airport to them',
    sql: `
      CREATE TABLE metadata (
        key   TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

      CREATE TABLE ourairports (
        id                INTEGER PRIMARY KEY,   -- OurAirports' own id
        ident             TEXT    NOT NULL,
        type              TEXT    NOT NULL,
        name              TEXT    NOT NULL,
        latitude          REAL    NOT NULL,
        longitude         REAL    NOT NULL,
        iso_country       TEXT    NOT NULL,      -- ISO 3166-1 alpha-2
        iso_region        TEXT,
        municipality      TEXT,
        scheduled_service INTEGER NOT NULL,
        icao_code         TEXT,
        iata_code         TEXT,
        gps_code          TEXT,
        local_code        TEXT,
        keywords          TEXT,
        wikipedia_link    TEXT
      );

      CREATE TABLE countries (
        code      TEXT PRIMARY KEY,              -- ISO 3166-1 alpha-2
        name      TEXT NOT NULL,
        continent TEXT NOT NULL,
        keywords  TEXT
      );

      ALTER TABLE airports ADD COLUMN ourairports_id INTEGER;
      ALTER TABLE airports ADD COLUMN iso_country TEXT;
      -- 0 until the airport was matched against the current OurAirports snapshot.
      ALTER TABLE airports ADD COLUMN linked INTEGER NOT NULL DEFAULT 0;
      CREATE INDEX airports_linked ON airports(linked);
      CREATE INDEX airports_effective_iso_country ON airports(effective, iso_country);
    `,
  },
  {
    version: 4,
    description: 'ramp starts (apt.dat row 1300), for starting a flight at a parking spot',
    // The next refresh reads every apt.dat again to fill the new table.
    sql: `
      CREATE TABLE start_locations (
        airport_id     INTEGER NOT NULL REFERENCES airports(id) ON DELETE CASCADE,
        name           TEXT    NOT NULL,
        type           TEXT    NOT NULL,          -- gate | hangar | tie_down | misc
        aircraft_types TEXT    NOT NULL,
        latitude       REAL    NOT NULL,
        longitude      REAL    NOT NULL,
        heading        REAL    NOT NULL
      );
      CREATE INDEX start_locations_airport ON start_locations(airport_id);
      UPDATE data_sources SET modified_ms = -1;
    `,
  },
  {
    version: 5,
    description: 'Gateway 3D scenery apart from installed custom scenery (Phase 2)',
    sql: `
      ALTER TABLE airports ADD COLUMN gateway_3d INTEGER NOT NULL DEFAULT 0;
      UPDATE airports SET gateway_3d = ident IN (
        SELECT ident FROM airports WHERE gui_label = '3D');
      UPDATE airports SET installed_scenery = ident IN (
        SELECT a.ident FROM airports a JOIN data_sources s ON s.id = a.source_id
        WHERE s.kind = 'custom');
    `,
  },
  {
    version: 6,
    description: 'scenery folders: packs downloaded but not installed',
    sql: `
      -- A pack of a scenery folder: the archive or folder it is in.
      ALTER TABLE data_sources ADD COLUMN container TEXT;
      ALTER TABLE airports ADD COLUMN in_scenery_folder INTEGER NOT NULL DEFAULT 0;
      -- Only a scenery folder has the airport: X-Plane does not, yet.
      ALTER TABLE airports ADD COLUMN not_in_xplane INTEGER NOT NULL DEFAULT 0;
      CREATE TABLE scenery_folders (
        path       TEXT PRIMARY KEY,
        scanned_at TEXT NOT NULL
      );
      CREATE TABLE scenery_files (
        path        TEXT PRIMARY KEY,
        folder      TEXT    NOT NULL REFERENCES scenery_folders(path) ON DELETE CASCADE,
        size_bytes  INTEGER NOT NULL,
        modified_ms INTEGER NOT NULL,
        problem     TEXT
      );
      CREATE INDEX scenery_files_folder ON scenery_files(folder);
    `,
  },
];

/** Brings the database up to the newest schema; returns the version reached. */
export function migrate(
  database: DatabaseSync,
  migrations: readonly Migration[] = Migrations,
): number {
  const current = userVersion(database);
  for (const migration of migrations) {
    if (migration.version <= current) continue;
    database.exec('BEGIN');
    try {
      database.exec(migration.sql);
      // PRAGMA takes no parameters; the version is a number from this file.
      database.exec(`PRAGMA user_version = ${Math.trunc(migration.version)}`);
      database.exec('COMMIT');
    } catch (error) {
      database.exec('ROLLBACK');
      throw new Error(`Migration ${migration.version} failed: ${migration.description}`, {
        cause: error,
      });
    }
  }
  return userVersion(database);
}

/** The newest schema this version knows. */
export const LatestSchemaVersion = Math.max(...Migrations.map((migration) => migration.version));

export function userVersion(database: DatabaseSync): number {
  const row = database.prepare('PRAGMA user_version').get() as { user_version: number } | undefined;
  return row?.user_version ?? 0;
}
