/**
 * Reads the `XPlaneUkrainianAirfields` repository: `<region>/<pack>/Earth
 * nav data/apt.dat`. Only the airport header rows are read (1 land airport,
 * 16 seaplane base, 17 heliport), and each pack is checked against
 * scenery_packs.ini: installed means an enabled pack of the same folder name.
 */
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import type { UkrainianAirfield } from '@xtour/core';
import { PackAptDatPath, parseSceneryPacks, SceneryPacksFile } from './scenery-packs';

const AirportHeaderRows = new Set(['1', '16', '17']);
/** Row code, elevation, two unused fields, ident, then the name. */
const HeaderIdentField = 4;
const RepositoryHidden = /^[._]/;

export interface AptDatHeader {
  readonly ident: string;
  readonly name: string;
}

/** The airports an apt.dat defines, by their header rows. */
export function aptDatHeaders(text: string): AptDatHeader[] {
  const headers: AptDatHeader[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const fields = raw.trim().split(/\s+/);
    if (!AirportHeaderRows.has(fields[0] ?? '')) continue;
    const ident = fields[HeaderIdentField];
    if (ident === undefined) continue;
    headers.push({ ident, name: fields.slice(HeaderIdentField + 1).join(' ') });
  }
  return headers;
}

/** Folder names of the enabled packs in scenery_packs.ini, lower case. */
export function enabledPackNames(sceneryPacksText: string): Set<string> {
  return new Set(
    parseSceneryPacks(sceneryPacksText)
      .filter((entry) => entry.enabled && !entry.globalAirports)
      .map((entry) => path.basename(entry.path.replace(/\\/g, '/')).toLowerCase()),
  );
}

const folders = async (folder: string): Promise<string[]> => {
  try {
    const entries = await readdir(folder, { withFileTypes: true });
    return entries
      .filter((entry) => entry.isDirectory() && !RepositoryHidden.test(entry.name))
      .map((entry) => entry.name)
      .sort();
  } catch {
    return [];
  }
};

/** Every airfield of the repository; `xplaneRoot` null: none counts as installed. */
export async function readUkrainianAirfields(
  repository: string,
  xplaneRoot: string | null,
): Promise<UkrainianAirfield[]> {
  const installed =
    xplaneRoot === null
      ? new Set<string>()
      : enabledPackNames(
          await readFile(path.join(xplaneRoot, ...SceneryPacksFile), 'utf8').catch(() => ''),
        );
  const airfields: UkrainianAirfield[] = [];
  for (const region of await folders(repository)) {
    for (const pack of await folders(path.join(repository, region))) {
      const file = path.join(repository, region, pack, ...PackAptDatPath);
      const text = await readFile(file, 'utf8').catch(() => null);
      if (text === null) continue;
      for (const header of aptDatHeaders(text)) {
        airfields.push({
          ...header,
          region,
          pack,
          installed: installed.has(pack.toLowerCase()),
        });
      }
    }
  }
  return airfields;
}
