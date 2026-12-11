/**
 * Country and region outlines (data/areas, made by scripts/build-areas.mjs):
 * read on the first request for each file, then kept, and handed out one
 * area at a time.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import { AreaCodePattern, type AreaOutline, type Island } from '@xtour/core';

export const AreaFile = {
  countries: 'countries.json.gz',
  regions: 'regions.json.gz',
  /** Small islands with airports, for the badges (scripts/build-islands.mjs). */
  islands: 'islands.json.gz',
} as const;

type AreaTable = Readonly<Record<string, Omit<AreaOutline, 'code'>>>;

export class AreaOutlines {
  private readonly tables = new Map<string, Promise<AreaTable>>();

  constructor(private readonly directory: string) {}

  /** The outline of a country ("UA") or region ("UA-46"); undefined when there is none. */
  async outline(code: string): Promise<AreaOutline | undefined> {
    if (!AreaCodePattern.test(code)) return undefined;
    const table = await this.table(code.includes('-') ? AreaFile.regions : AreaFile.countries);
    const area = Object.hasOwn(table, code) ? table[code] : undefined;
    return area === undefined ? undefined : { code, name: area.name, polygons: area.polygons };
  }

  /** Every country's outline, for the countries a leg flies over. */
  async countries(): Promise<AreaOutline[]> {
    const table = await this.table(AreaFile.countries);
    return Object.entries(table).map(([code, area]) => ({
      code,
      name: area.name,
      polygons: area.polygons,
    }));
  }

  private table(file: string): Promise<AreaTable> {
    let table = this.tables.get(file);
    if (table === undefined) {
      table = readFile(path.join(this.directory, file)).then(
        (bytes) => JSON.parse(gunzipSync(bytes).toString('utf8')) as AreaTable,
      );
      // A failed read is tried again on the next request.
      table.catch(() => this.tables.delete(file));
      this.tables.set(file, table);
    }
    return table;
  }

  private islandList: Promise<readonly Island[]> | undefined;

  /** The islands the badges know; read once. */
  islands(): Promise<readonly Island[]> {
    if (this.islandList === undefined) {
      const read = readFile(path.join(this.directory, AreaFile.islands)).then(
        (bytes) =>
          (JSON.parse(gunzipSync(bytes).toString('utf8')) as { islands: Island[] }).islands,
      );
      read.catch(() => {
        this.islandList = undefined;
      });
      this.islandList = read;
    }
    return this.islandList;
  }
}
