/**
 * Airline routes data (plan, section 22.1): VRS standing-data's airline
 * list and each airline's routes, downloaded only when the pilot asks and
 * kept in the data folder with the time they were fetched.
 */
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { strFromU8 } from 'fflate';
import {
  OpenFlightsSource,
  addedAirlineFlights,
  VrsSource,
  openFlightsAirportIdents,
  parseOpenFlightsAirlines,
  parseOpenFlightsRoutes,
  parseOpenFlightsRoutesByAirline,
  airlineFacts,
  parseVrsAirlines,
  parseVrsRoutes,
  vrsRoutePaths,
  type Airline,
  type AirlineFacts,
  type AirlineFlight,
  type HistoricAirline,
  WikidataHubSource,
  parseWikidataHubs,
  wikidataHubsByIcao,
  type WikidataHubs,
} from '@xtour/core';
import type { FetchBytes } from './catalog-client';

const NotFoundCode = 'ENOENT';
const JsonIndent = 2;
/** The airline list is a few hundred kilobytes; one airline's routes at most a few megabytes. */
const MaxAirlinesBytes = 8_000_000;
const MaxRoutesBytes = 16_000_000;

export const AirlineFile = {
  airlines: 'airlines.csv',
  meta: 'meta.json',
  routes: 'routes',
  /** OpenFlights' files (historic airlines), as downloaded. */
  historic: 'openflights',
  /** Airline hubs from Wikidata, as read from its answer. */
  hubs: 'wikidata-hubs.json',
} as const;
/** Wikidata's answer is about half a megabyte. */
const MaxHubsBytes = 8_000_000;

interface Meta {
  /** When the airline list was fetched; per airline, when its routes were. */
  readonly airlinesAt: string | null;
  readonly routesAt: Readonly<Record<string, string>>;
  /** When OpenFlights' files were fetched (historic airlines). */
  readonly historicAt?: string | null;
  /** When Wikidata's airline hubs were fetched. */
  readonly hubsAt?: string | null;
}

/** The data has no routes for the airline (none of its files exists), not a failed download. */
export class NoAirlineRoutesError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'NoAirlineRoutesError';
  }
}

/** The file is not there: the server answered 404 (see httpFetchBytes). */
const isMissingFile = (error: unknown): boolean =>
  error instanceof Error && error.message.startsWith('404 ');

const EmptyMeta: Meta = { airlinesAt: null, routesAt: {}, historicAt: null };

async function readText(file: string): Promise<string | undefined> {
  try {
    return await readFile(file, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === NotFoundCode) return undefined;
    throw error;
  }
}

async function writeAtomic(file: string, text: string): Promise<void> {
  await mkdir(path.dirname(file), { recursive: true });
  const temporary = `${file}.tmp`;
  await writeFile(temporary, text, 'utf8');
  await rename(temporary, file);
}

/** A route file name of a code, safe as a file name (codes are letters and digits). */
const safeCode = (code: string): string => code.toUpperCase().replace(/[^A-Z0-9]/gu, '');

export class AirlineData {
  /** historicFacts, kept for the download they were read from. */
  private facts:
    { readonly fetchedAt: string; readonly byCode: ReadonlyMap<string, AirlineFacts> } | undefined;
  private hubsByIcao: ReadonlyMap<string, readonly WikidataHubs[]> | undefined;

  constructor(
    private readonly folder: string,
    private readonly fetchBytes: FetchBytes,
    private readonly now: () => Date = () => new Date(),
  ) {}

  private async meta(): Promise<Meta> {
    const text = await readText(path.join(this.folder, AirlineFile.meta));
    if (text === undefined) return EmptyMeta;
    try {
      const parsed = JSON.parse(text) as Partial<Meta>;
      return {
        airlinesAt: parsed.airlinesAt ?? null,
        routesAt: parsed.routesAt ?? {},
        historicAt: parsed.historicAt ?? null,
        hubsAt: parsed.hubsAt ?? null,
      };
    } catch {
      return EmptyMeta;
    }
  }

  private async saveMeta(meta: Meta): Promise<void> {
    await writeAtomic(
      path.join(this.folder, AirlineFile.meta),
      `${JSON.stringify(meta, null, JsonIndent)}\n`,
    );
  }

  /** The airline list as last fetched, and when; empty before the first download. */
  async airlines(): Promise<{ readonly fetchedAt: string | null; readonly airlines: Airline[] }> {
    const meta = await this.meta();
    const text = await readText(path.join(this.folder, AirlineFile.airlines));
    return {
      fetchedAt: meta.airlinesAt,
      airlines: text === undefined ? [] : parseVrsAirlines(text),
    };
  }

  /**
   * Downloads the airline list again, and OpenFlights' files with it: the
   * list names no country and no base, OpenFlights does (as of 2014). Those
   * files failing to come does not fail the list.
   */
  async refreshAirlines(): Promise<string> {
    const bytes = await this.fetchBytes(`${VrsSource.raw}${VrsSource.airlines}`, MaxAirlinesBytes);
    await writeAtomic(path.join(this.folder, AirlineFile.airlines), strFromU8(bytes));
    const fetchedAt = this.now().toISOString();
    await this.saveMeta({ ...(await this.meta()), airlinesAt: fetchedAt });
    await this.refreshHistoric().catch(() => undefined);
    return fetchedAt;
  }

  /** Downloads the airline hubs of Wikidata again (half a megabyte). */
  async refreshHubs(): Promise<string> {
    const url = `${WikidataHubSource.endpoint}?${new URLSearchParams({
      format: 'json',
      query: WikidataHubSource.query,
    }).toString()}`;
    const hubs = parseWikidataHubs(JSON.parse(strFromU8(await this.fetchBytes(url, MaxHubsBytes))));
    if (hubs.length === 0) throw new Error('Wikidata answered with no airline hubs.');
    await writeAtomic(path.join(this.folder, AirlineFile.hubs), JSON.stringify(hubs));
    const fetchedAt = this.now().toISOString();
    await this.saveMeta({ ...(await this.meta()), hubsAt: fetchedAt });
    this.hubsByIcao = undefined;
    return fetchedAt;
  }

  /** Wikidata's airline hubs by ICAO code; empty before they are downloaded. */
  async hubs(): Promise<ReadonlyMap<string, readonly WikidataHubs[]>> {
    if (this.hubsByIcao !== undefined) return this.hubsByIcao;
    const text = await readText(path.join(this.folder, AirlineFile.hubs));
    let airlines: WikidataHubs[];
    try {
      airlines = text === undefined ? [] : (JSON.parse(text) as WikidataHubs[]);
    } catch {
      airlines = [];
    }
    this.hubsByIcao = wikidataHubsByIcao(airlines);
    return this.hubsByIcao;
  }

  /** An airline's routes as kept; undefined when they were never downloaded. */
  async routes(
    code: string,
  ): Promise<{ readonly fetchedAt: string; readonly flights: AirlineFlight[] } | undefined> {
    const meta = await this.meta();
    const fetchedAt = meta.routesAt[safeCode(code)];
    const text = await readText(this.routesFile(code));
    return fetchedAt === undefined || text === undefined
      ? undefined
      : { fetchedAt, flights: parseVrsRoutes(text) };
  }

  /**
   * Downloads an airline's routes: the one file, or else the files split by
   * the first digit (those missing are skipped). None at all: no routes.
   */
  async refreshRoutes(
    code: string,
  ): Promise<{ readonly fetchedAt: string; readonly flights: AirlineFlight[] }> {
    const paths = vrsRoutePaths(safeCode(code));
    // A file that is not there is skipped; any other failure is kept to report.
    let failure: unknown;
    const fetch = async (file: string): Promise<string | undefined> => {
      try {
        return strFromU8(await this.fetchBytes(`${VrsSource.raw}${file}`, MaxRoutesBytes));
      } catch (error) {
        if (!isMissingFile(error)) failure = error;
        return undefined;
      }
    };
    let texts = [await fetch(paths.all)].filter((text) => text !== undefined);
    if (texts.length === 0) {
      texts = (await Promise.all(paths.split.map(fetch))).filter((text) => text !== undefined);
    }
    if (texts.length === 0) {
      if (failure !== undefined) throw failure;
      throw new NoAirlineRoutesError(`${VrsSource.name} has no routes for ${code}.`);
    }
    // One file: the header once, then every file's rows.
    const [first = '', ...rest] = texts;
    const text = [first, ...rest.map((other) => other.split(/\r?\n/u).slice(1).join('\n'))].join(
      '\n',
    );
    await writeAtomic(this.routesFile(code), text);
    const fetchedAt = this.now().toISOString();
    const meta = await this.meta();
    await this.saveMeta({ ...meta, routesAt: { ...meta.routesAt, [safeCode(code)]: fetchedAt } });
    return { fetchedAt, flights: parseVrsRoutes(text) };
  }

  /** Historic airlines (OpenFlights) as last fetched, and when; empty before the first download. */
  async historicAirlines(): Promise<{
    readonly fetchedAt: string | null;
    readonly airlines: HistoricAirline[];
  }> {
    const meta = await this.meta();
    const text = await readText(this.historicFile(OpenFlightsSource.airlines));
    return {
      fetchedAt: meta.historicAt ?? null,
      airlines: text === undefined ? [] : parseOpenFlightsAirlines(text),
    };
  }

  /** Downloads OpenFlights' airline, route and airport files again (a few megabytes). */
  async refreshHistoric(): Promise<string> {
    for (const file of [
      OpenFlightsSource.airlines,
      OpenFlightsSource.routes,
      OpenFlightsSource.airports,
    ]) {
      const bytes = await this.fetchBytes(`${OpenFlightsSource.raw}${file}`, MaxRoutesBytes);
      await writeAtomic(this.historicFile(file), strFromU8(bytes));
    }
    const fetchedAt = this.now().toISOString();
    await this.saveMeta({ ...(await this.meta()), historicAt: fetchedAt });
    // Bases for the airlines with no routes; their failing to come does not fail the list.
    await this.refreshHubs().catch(() => undefined);
    return fetchedAt;
  }

  /** The codes whose routes are kept: the airlines the pilot already opened. */
  async keptRouteCodes(): Promise<ReadonlySet<string>> {
    return new Set(Object.keys((await this.meta()).routesAt));
  }

  /**
   * Several historic airlines' flights at once, the files read one time;
   * empty before they are downloaded.
   */
  async historicFlightsOf(
    airlines: readonly HistoricAirline[],
  ): Promise<ReadonlyMap<string, AirlineFlight[]>> {
    const routes = await readText(this.historicFile(OpenFlightsSource.routes));
    if (routes === undefined || airlines.length === 0) return new Map();
    const airports = await readText(this.historicFile(OpenFlightsSource.airports));
    const idents = openFlightsAirportIdents(airports ?? '');
    return new Map(
      airlines.map((airline) => [
        airline.code,
        [...parseOpenFlightsRoutes(routes, airline, idents), ...addedAirlineFlights(airline.icao)],
      ]),
    );
  }

  /**
   * The base and number of routes of every OpenFlights airline, by its
   * code: read once per download of the files and kept. Empty before then.
   */
  async historicFacts(): Promise<ReadonlyMap<string, AirlineFacts>> {
    const { fetchedAt, airlines } = await this.historicAirlines();
    if (fetchedAt === null) return new Map();
    if (this.facts?.fetchedAt === fetchedAt) return this.facts.byCode;
    const routes = await readText(this.historicFile(OpenFlightsSource.routes));
    const airports = await readText(this.historicFile(OpenFlightsSource.airports));
    const networks =
      routes === undefined
        ? new Map<string, AirlineFlight[]>()
        : parseOpenFlightsRoutesByAirline(
            routes,
            airlines,
            openFlightsAirportIdents(airports ?? ''),
          );
    // With the routes added from other sources (airline-route-additions).
    const byCode = new Map(
      airlines.flatMap((airline) => {
        const flights = [
          ...(networks.get(airline.code) ?? []),
          ...addedAirlineFlights(airline.icao),
        ];
        return flights.length === 0 ? [] : [[airline.code, airlineFacts(flights)] as const];
      }),
    );
    this.facts = { fetchedAt, byCode };
    return byCode;
  }

  /** A historic airline's routes; undefined before the files are downloaded. */
  async historicRoutes(
    code: string,
  ): Promise<{ readonly fetchedAt: string; readonly flights: AirlineFlight[] } | undefined> {
    const { fetchedAt, airlines } = await this.historicAirlines();
    const airline = airlines.find((entry) => entry.code === code.toUpperCase());
    const routes = await readText(this.historicFile(OpenFlightsSource.routes));
    const airports = await readText(this.historicFile(OpenFlightsSource.airports));
    if (fetchedAt === null || airline === undefined || routes === undefined) return undefined;
    return {
      fetchedAt,
      flights: [
        ...parseOpenFlightsRoutes(routes, airline, openFlightsAirportIdents(airports ?? '')),
        ...addedAirlineFlights(airline.icao),
      ],
    };
  }

  private historicFile(file: string): string {
    return path.join(this.folder, AirlineFile.historic, file);
  }

  private routesFile(code: string): string {
    return path.join(this.folder, AirlineFile.routes, `${safeCode(code)}.csv`);
  }
}
