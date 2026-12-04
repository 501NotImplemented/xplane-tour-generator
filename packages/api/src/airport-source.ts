/**
 * What the API reads airports from. The local server passes its airport
 * database service (which also keeps the data in step with X-Plane); the
 * CLI and the MCP server pass the database file itself, read as it is.
 */
import type {
  AirportDetail,
  AirportSearchFilters,
  AirportSummary,
  GeneratorAirport,
} from '@xtour/core';
import type { AirportDatabase } from '@xtour/data';

export interface AirportSource {
  search(query: string, filters?: AirportSearchFilters, limit?: number): AirportSummary[];
  airport(ident: string): AirportDetail | undefined;
  /** Every land airport with its runways; may be cached by the source. */
  generatorPool(): readonly GeneratorAirport[];
  /** Date of the OurAirports snapshot the data was matched with. */
  ourAirportsSnapshot(): string | null;
}

/** An open database file as a source; the generator pool is read once. */
export class DatabaseAirportSource implements AirportSource {
  private pool: readonly GeneratorAirport[] | undefined;

  constructor(private readonly database: AirportDatabase) {}

  search(query: string, filters?: AirportSearchFilters, limit?: number): AirportSummary[] {
    return this.database.search(query, filters, limit);
  }

  airport(ident: string): AirportDetail | undefined {
    return this.database.airport(ident);
  }

  generatorPool(): readonly GeneratorAirport[] {
    this.pool ??= this.database.generatorPool();
    return this.pool;
  }

  ourAirportsSnapshot(): string | null {
    return this.database.ourAirportsSnapshot();
  }
}
