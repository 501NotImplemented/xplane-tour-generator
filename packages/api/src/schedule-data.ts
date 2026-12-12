/**
 * Airline schedules from the pilot's own Random Flight Database file
 * (packages/core flight-schedules): read once from the program's archive
 * or one of its databases, and kept in the data folder as an airline list
 * and a file of flights per airline. Nothing is downloaded or shared.
 */
import { access, mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { unzipSync } from 'fflate';
import {
  ScheduleSource,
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

export interface ScheduleList {
  /** When the file was read. */
  readonly importedAt: string;
  /** The file's name, for the pilot to know which. */
  readonly file: string;
  readonly airlines: readonly ScheduleAirline[];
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

const safeCode = (code: string): string => code.toUpperCase().replace(/[^A-Z0-9]/gu, '');

async function writeAtomic(file: string, content: string): Promise<void> {
  await mkdir(path.dirname(file), { recursive: true });
  const temporary = `${file}.tmp`;
  await writeFile(temporary, content, 'utf8');
  await rename(temporary, file);
}

export class ScheduleData {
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
  async import(file: string): Promise<ScheduleList> {
    const scratch = await mkdtemp(path.join(os.tmpdir(), 'xtour-schedules-'));
    try {
      const { databases, airlineList } = await this.databases(file, scratch);
      // The first database's airlines are kept whole; another adds only airlines it lacks.
      const airlines: ScheduledAirline[] = [];
      const seen = new Set<string>();
      for (const database of databases) {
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
      const coded = scheduleCodes(airlines, names);
      const flightsFolder = path.join(this.folder, FlightsFolder);
      await rm(flightsFolder, { recursive: true, force: true });
      await mkdir(flightsFolder, { recursive: true });
      const listed: ScheduleAirline[] = [];
      for (const { airline, listed: entry } of coded) {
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
        airlines: listed.sort((a, b) => a.name.localeCompare(b.name)),
      };
      await writeAtomic(path.join(this.folder, ListFile), JSON.stringify(list));
      return list;
    } finally {
      await rm(scratch, { recursive: true, force: true });
    }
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
