/**
 * Airline schedules from the pilot's own files (packages/core
 * flight-schedules): the Random Flight Database program's archive or one of
 * its databases, or OpenSky Network's monthly flight lists the pilot
 * downloaded (a file, or a folder of them). Read once and kept in the data
 * folder as an airline list and a file of flights per airline. Nothing is
 * downloaded or shared.
 */
import { createReadStream } from 'node:fs';
import {
  access,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rename,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { DatabaseSync } from 'node:sqlite';
import { createGunzip } from 'node:zlib';
import { unzipSync } from 'fflate';
import {
  OpenSkyFlights,
  ScheduleImportStage,
  type ScheduleImportProgress,
  OpenSkySource,
  ScheduleSource,
  TimeBasis,
  openSkyColumns,
  airlineFacts,
  flightNumberPrefix,
  scheduleNetworkFlights,
  scheduledAirlines,
  type Airline,
  type ScheduleRow,
  type ScheduledAirline,
  type ScheduledFlight,
} from '@xtour/core';

const NotFoundCode = 'ENOENT';
const ListFile = 'airlines.json';
const FlightsFolder = 'flights';
const ZipExtension = '.zip';
const GzipExtension = '.gz';
const CsvExtension = /\.csv(\.gz)?$/iu;
/** The columns a schedule table has (the program's French names). */
const ScheduleColumns = ['Compagnies', 'ICAO_DEP', 'ICAO_ARR', 'Heure_DEP', 'Jours'] as const;
const IcaoCode = /^[A-Z]{3}$/u;
const IataCode = /^[A-Z0-9]{2}$/u;
/** Made-up codes for airlines with none: "Z" and three letters or digits. */
const MadeUpPrefix = 'Z';
const MadeUpDigits = 3;
const Base36 = 36;

/** An airline of the schedules, as the list keeps it. */
export interface ScheduleAirline extends Airline {
  /** Flights (a number, route and time) in the schedules. */
  readonly flights: number;
  readonly base: string | undefined;
  /** Airport pairs flown, either way counted once. */
  readonly routes: number;
}

/** Where the schedules were read from. */
export const ScheduleKind = { randomFlightDatabase: 'rfdb', openSky: 'opensky' } as const;
export type ScheduleKind = (typeof ScheduleKind)[keyof typeof ScheduleKind];

export interface ScheduleList {
  /** When the file was read. */
  readonly importedAt: string;
  /** The file's (or folder's) name, for the pilot to know which. */
  readonly file: string;
  /** Absent in lists read before OpenSky's files could be: Random Flight Database. */
  readonly kind?: ScheduleKind;
  /** The times of the flights: local (Random Flight Database) or UTC (OpenSky). */
  readonly timeBasis?: TimeBasis;
  readonly airlines: readonly ScheduleAirline[];
}

/** An airline the app knows by its ICAO code: its name for OpenSky's callsigns. */
export interface KnownAirline {
  readonly name: string;
  readonly iata: string;
  readonly country?: string | undefined;
}

/** The file holds no schedules the app can read. */
export class NoSchedulesError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'NoSchedulesError';
  }
}

interface ListedName {
  readonly icao: string;
  readonly iata: string;
  readonly country: string | undefined;
}

const text = (value: unknown): string => (typeof value === 'string' ? value : '');

/** The name of the table that holds schedules; undefined when none does. */
function scheduleTable(database: DatabaseSync): string | undefined {
  const tables = database
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
    .all()
    .map((row) => text(row.name));
  return tables.find((table) => {
    const columns = database
      .prepare(`PRAGMA table_info("${table.replace(/"/gu, '""')}")`)
      .all()
      .map((row) => text(row.name));
    return ScheduleColumns.every((column) => columns.includes(column));
  });
}

function* scheduleRows(file: string): Generator<ScheduleRow> {
  const database = new DatabaseSync(file, { readOnly: true });
  try {
    const table = scheduleTable(database);
    if (table === undefined) return;
    const rows = database
      .prepare(
        `SELECT Compagnies, ICAO_DEP, ICAO_ARR, Avion, Heure_DEP, Numero_Vol, Jours FROM "${table.replace(/"/gu, '""')}"`,
      )
      .iterate();
    for (const row of rows) {
      yield {
        airline: text(row.Compagnies),
        from: text(row.ICAO_DEP),
        to: text(row.ICAO_ARR),
        aircraft: text(row.Avion) === '' ? null : text(row.Avion),
        departs: text(row.Heure_DEP),
        flightNumber: text(row.Numero_Vol),
        day: text(row.Jours),
      };
    }
  } finally {
    database.close();
  }
}

/** The program's airline list: each name with its codes and country. */
function listedNames(file: string): Map<string, ListedName> {
  const names = new Map<string, ListedName>();
  const database = new DatabaseSync(file, { readOnly: true });
  try {
    const rows = database
      .prepare('SELECT nameAirline, codeIcaoAirline, codeIataAirline, nameCountry FROM callsigns')
      .all();
    for (const row of rows) {
      const name = text(row.nameAirline).trim().toLowerCase();
      if (name === '' || names.has(name)) continue;
      const country = text(row.nameCountry).trim();
      names.set(name, {
        icao: text(row.codeIcaoAirline).trim().toUpperCase(),
        iata: text(row.codeIataAirline).trim().toUpperCase(),
        country: country === '' ? undefined : country,
      });
    }
  } catch {
    // Not the program's airline list: the codes come from the flight numbers.
  } finally {
    database.close();
  }
  return names;
}

/** Each airline with its code: listed ICAO, else its flight numbers' letters, else made up. */
export function scheduleCodes(
  airlines: readonly ScheduledAirline[],
  names: ReadonlyMap<string, ListedName>,
): { readonly airline: ScheduledAirline; readonly listed: Airline }[] {
  const taken = new Set<string>();
  let madeUp = 0;
  const madeUpCode = (): string => {
    let code: string;
    do {
      madeUp += 1;
      code = `${MadeUpPrefix}${madeUp.toString(Base36).toUpperCase().padStart(MadeUpDigits, '0')}`;
    } while (taken.has(code));
    return code;
  };
  // The biggest airlines choose first, so a code two names share goes to the one it belongs to.
  const bySize = [...airlines].sort((a, b) => b.flights.length - a.flights.length);
  const coded = new Map<ScheduledAirline, Airline>();
  for (const airline of bySize) {
    const listed = names.get(airline.name.toLowerCase());
    const icao = listed !== undefined && IcaoCode.test(listed.icao) ? listed.icao : '';
    const prefix = flightNumberPrefix(airline.flights.map((flight) => flight.flightNumber));
    const code = [icao, prefix].find(
      (candidate): candidate is string =>
        candidate !== undefined && candidate !== '' && !taken.has(candidate),
    );
    const chosen = code ?? madeUpCode();
    taken.add(chosen);
    coded.set(airline, {
      code: chosen,
      name: airline.name,
      icao: icao !== '' ? icao : (prefix ?? ''),
      iata: listed !== undefined && IataCode.test(listed.iata) ? listed.iata : '',
      ...(listed?.country === undefined ? {} : { country: listed.country }),
    });
  }
  return airlines.flatMap((airline) => {
    const listed = coded.get(airline);
    return listed === undefined ? [] : [{ airline, listed }];
  });
}

/**
 * OpenSky's flight lists to read: the file itself when it is one (a CSV,
 * gzipped or not), the folder's flightlist_….csv(.gz) files when it is a
 * folder; undefined for any other file.
 */
async function openSkyFiles(file: string): Promise<string[] | undefined> {
  if ((await stat(file)).isDirectory()) {
    const names = (await readdir(file)).filter((name) => OpenSkySource.file.test(name)).sort();
    if (names.length === 0) {
      throw new NoSchedulesError(
        `${path.basename(file)} has no ${OpenSkySource.name} flight lists (flightlist_….csv.gz).`,
      );
    }
    return names.map((name) => path.join(file, name));
  }
  return CsvExtension.test(file) ? [file] : undefined;
}

/** One flight list read line by line, unpacked on the way when gzipped. */
async function readOpenSky(file: string, flights: OpenSkyFlights): Promise<void> {
  const raw = createReadStream(file);
  const input = file.toLowerCase().endsWith(GzipExtension) ? raw.pipe(createGunzip()) : raw;
  const lines = createInterface({ input, crlfDelay: Infinity });
  let columns: ReturnType<typeof openSkyColumns>;
  let first = true;
  try {
    for await (const line of lines) {
      if (first) {
        first = false;
        columns = openSkyColumns(line);
        if (columns === undefined) {
          throw new NoSchedulesError(
            `${path.basename(file)} is not one of ${OpenSkySource.name}'s flight lists.`,
          );
        }
        continue;
      }
      if (columns !== undefined && line !== '') flights.add(line, columns);
    }
  } finally {
    lines.close();
    raw.destroy();
  }
}

/** Saving tells how far it got once in so many airlines. */
const SavingReportEvery = 50;

const safeCode = (code: string): string => code.toUpperCase().replace(/[^A-Z0-9]/gu, '');

async function writeAtomic(file: string, content: string): Promise<void> {
  await mkdir(path.dirname(file), { recursive: true });
  const temporary = `${file}.tmp`;
  await writeFile(temporary, content, 'utf8');
  await rename(temporary, file);
}

export class ScheduleData {
  /** Told how far the import being run got. */
  private report: (progress: ScheduleImportProgress) => void = () => undefined;

  constructor(
    private readonly folder: string,
    private readonly now: () => Date = () => new Date(),
  ) {}

  /** The airlines of the schedules read last; undefined before any file is read. */
  async list(): Promise<ScheduleList | undefined> {
    try {
      return JSON.parse(await readFile(path.join(this.folder, ListFile), 'utf8')) as ScheduleList;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === NotFoundCode) return undefined;
      throw error;
    }
  }

  /** An airline's flights; undefined when the schedules do not have it. */
  async flights(code: string): Promise<readonly ScheduledFlight[] | undefined> {
    try {
      return JSON.parse(
        await readFile(path.join(this.folder, FlightsFolder, `${safeCode(code)}.json`), 'utf8'),
      ) as ScheduledFlight[];
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === NotFoundCode) return undefined;
      throw error;
    }
  }

  /**
   * Reads the program's archive (Random Flight Database.zip) or one of its
   * databases, in place of the schedules read before.
   */
  async import(
    file: string,
    known: ReadonlyMap<string, KnownAirline> = new Map(),
    onProgress: (progress: ScheduleImportProgress) => void = () => undefined,
  ): Promise<ScheduleList> {
    this.report = onProgress;
    try {
      const lists = await openSkyFiles(file);
      if (lists !== undefined) return await this.importOpenSky(file, lists, known);
      return await this.importDatabase(file);
    } finally {
      this.report = () => undefined;
    }
  }

  /**
   * OpenSky's flight lists: each airline callsign and route seen at least
   * twice is a flight on the weekdays it was seen, at the UTC time it was
   * most often first seen. Airlines are named as the app knows their codes.
   */
  private async importOpenSky(
    file: string,
    lists: readonly string[],
    known: ReadonlyMap<string, KnownAirline>,
  ): Promise<ScheduleList> {
    const flights = new OpenSkyFlights();
    for (const [index, list] of lists.entries()) {
      this.report({
        stage: ScheduleImportStage.reading,
        index: index + 1,
        total: lists.length,
        file: path.basename(list),
      });
      await readOpenSky(list, flights);
    }
    const name = (code: string): string => known.get(code)?.name ?? code;
    const airlines = scheduledAirlines(flights.rows(name));
    if (airlines.length === 0) {
      throw new NoSchedulesError(
        `${path.basename(file)} has no airline flights with both airports: choose ${OpenSkySource.name}'s flight lists (flightlist_….csv.gz) or their folder.`,
      );
    }
    const names = new Map(
      [...known].map(([icao, airline]) => [
        airline.name.toLowerCase(),
        { icao, iata: airline.iata, country: airline.country },
      ]),
    );
    return this.save(file, airlines, names, ScheduleKind.openSky, TimeBasis.utc);
  }

  private async importDatabase(file: string): Promise<ScheduleList> {
    const scratch = await mkdtemp(path.join(os.tmpdir(), 'xtour-schedules-'));
    try {
      if (file.toLowerCase().endsWith(ZipExtension)) {
        this.report({ stage: ScheduleImportStage.unpacking, file: path.basename(file) });
      }
      const { databases, airlineList } = await this.databases(file, scratch);
      // The first database's airlines are kept whole; another adds only airlines it lacks.
      const airlines: ScheduledAirline[] = [];
      const seen = new Set<string>();
      for (const [index, database] of databases.entries()) {
        this.report({
          stage: ScheduleImportStage.reading,
          index: index + 1,
          total: databases.length,
          file: path.basename(database),
        });
        const found = scheduledAirlines(scheduleRows(database)).filter(
          (airline) => !seen.has(airline.name.toLowerCase()),
        );
        for (const airline of found) seen.add(airline.name.toLowerCase());
        airlines.push(...found);
      }
      if (airlines.length === 0) {
        throw new NoSchedulesError(
          `${path.basename(file)} has no ${ScheduleSource.name} schedules: choose the program's archive or its Database.db.`,
        );
      }
      const names = airlineList === undefined ? new Map() : listedNames(airlineList);
      return await this.save(
        file,
        airlines,
        names,
        ScheduleKind.randomFlightDatabase,
        TimeBasis.local,
      );
    } finally {
      await rm(scratch, { recursive: true, force: true });
    }
  }

  /** The airlines coded and kept, each with its flights, in place of those read before. */
  private async save(
    file: string,
    airlines: readonly ScheduledAirline[],
    names: ReadonlyMap<string, ListedName>,
    kind: ScheduleKind,
    timeBasis: TimeBasis,
  ): Promise<ScheduleList> {
    const coded = scheduleCodes(airlines, names);
    const flightsFolder = path.join(this.folder, FlightsFolder);
    await rm(flightsFolder, { recursive: true, force: true });
    await mkdir(flightsFolder, { recursive: true });
    const listed: ScheduleAirline[] = [];
    for (const [index, { airline, listed: entry }] of coded.entries()) {
      if (index % SavingReportEvery === 0) {
        this.report({ stage: ScheduleImportStage.saving, index: index + 1, total: coded.length });
      }
      await writeFile(
        path.join(flightsFolder, `${safeCode(entry.code)}.json`),
        JSON.stringify(airline.flights),
        'utf8',
      );
      const facts = airlineFacts(scheduleNetworkFlights(airline.flights));
      listed.push({
        ...entry,
        flights: airline.flights.length,
        base: facts.base,
        routes: facts.routes,
      });
    }
    const list: ScheduleList = {
      importedAt: this.now().toISOString(),
      file: path.basename(file),
      kind,
      timeBasis,
      airlines: listed.sort((a, b) => a.name.localeCompare(b.name)),
    };
    await writeAtomic(path.join(this.folder, ListFile), JSON.stringify(list));
    return list;
  }

  /** The schedule databases and the airline list of the file, unpacked when an archive. */
  private async databases(
    file: string,
    scratch: string,
  ): Promise<{ readonly databases: string[]; readonly airlineList: string | undefined }> {
    if (file.toLowerCase().endsWith(ZipExtension)) {
      const wanted = new Set<string>([...ScheduleSource.databases, ScheduleSource.airlineList]);
      const entries = unzipSync(new Uint8Array(await readFile(file)), {
        filter: (entry) => wanted.has(path.posix.basename(entry.name)),
      });
      const unpacked = new Map<string, string>();
      for (const [name, bytes] of Object.entries(entries)) {
        const base = path.posix.basename(name);
        if (unpacked.has(base)) continue;
        const target = path.join(scratch, base);
        await writeFile(target, bytes);
        unpacked.set(base, target);
      }
      return {
        databases: ScheduleSource.databases.flatMap((name) => unpacked.get(name) ?? []),
        airlineList: unpacked.get(ScheduleSource.airlineList),
      };
    }
    const beside = path.join(path.dirname(file), ScheduleSource.airlineList);
    const hasList = await access(beside).then(
      () => true,
      () => false,
    );
    return { databases: [file], airlineList: hasList ? beside : undefined };
  }
}
