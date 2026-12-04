import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AirportSourceKind,
  GlobalAirportsPackName,
  airportSources,
  parseSceneryPacks,
} from '../scenery-packs';

const ini = [
  'I',
  '1000 Version',
  'SCENERY',
  '',
  'SCENERY_PACK Custom Scenery/EDFE Egelsbach/',
  'SCENERY_PACK_DISABLED Custom Scenery/Old Pack/',
  'SCENERY_PACK Custom Scenery/Library Only/',
  'SCENERY_PACK *GLOBAL_AIRPORTS*',
  'SCENERY_PACK C:\\Ortho\\UKLL Below Global\\',
  '',
].join('\r\n');

describe('parseSceneryPacks', () => {
  it('reads packs in order with their state, without trailing slashes', () => {
    expect(parseSceneryPacks(ini)).toEqual([
      { path: 'Custom Scenery/EDFE Egelsbach', enabled: true, globalAirports: false },
      { path: 'Custom Scenery/Old Pack', enabled: false, globalAirports: false },
      { path: 'Custom Scenery/Library Only', enabled: true, globalAirports: false },
      { path: '*GLOBAL_AIRPORTS*', enabled: true, globalAirports: true },
      { path: 'C:\\Ortho\\UKLL Below Global', enabled: true, globalAirports: false },
    ]);
  });
});

describe('airportSources', () => {
  const root = path.resolve('/xp12');
  // An absolute pack path as this system writes it: C:\... on Windows, /... elsewhere.
  const outsidePack = path.resolve('/ortho', 'UKLL Below Global');
  const ini = [
    'SCENERY_PACK Custom Scenery/EDFE Egelsbach/',
    'SCENERY_PACK_DISABLED Custom Scenery/Old Pack/',
    'SCENERY_PACK Custom Scenery/Library Only/',
    'SCENERY_PACK *GLOBAL_AIRPORTS*',
    `SCENERY_PACK ${outsidePack}${path.sep}`,
  ].join('\n');
  const withAptDat = new Set([
    path.join(root, 'Custom Scenery/EDFE Egelsbach', 'Earth nav data', 'apt.dat'),
    path.join(root, 'Custom Scenery/Old Pack', 'Earth nav data', 'apt.dat'),
    path.join(outsidePack, 'Earth nav data', 'apt.dat'),
  ]);
  const exists = (file: string) => withAptDat.has(file);

  it('keeps enabled packs with an apt.dat, and the global file in its place', () => {
    const sources = airportSources(root, parseSceneryPacks(ini), exists);
    expect(sources.map((source) => [source.packName, source.kind, source.priority])).toEqual([
      ['EDFE Egelsbach', AirportSourceKind.custom, 0],
      [GlobalAirportsPackName, AirportSourceKind.global, 1],
      ['UKLL Below Global', AirportSourceKind.custom, 2],
    ]);
    expect(sources[1]?.file).toBe(
      path.join(root, 'Global Scenery', 'Global Airports', 'Earth nav data', 'apt.dat'),
    );
  });

  it('puts the global file last when the list has no *GLOBAL_AIRPORTS* line', () => {
    const sources = airportSources(
      root,
      parseSceneryPacks('SCENERY_PACK Custom Scenery/EDFE Egelsbach/'),
      exists,
    );
    expect(sources.map((source) => source.kind)).toEqual([
      AirportSourceKind.custom,
      AirportSourceKind.global,
    ]);
  });
});
