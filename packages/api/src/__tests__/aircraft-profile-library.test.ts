import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { AircraftProfile } from '@xtour/core';
import {
  AircraftPerformanceSchema,
  AircraftProfileFile,
  AircraftProfileLibrary,
} from '../aircraft-profile-library';

let folder: string;
beforeEach(async () => {
  folder = await mkdtemp(path.join(os.tmpdir(), 'xtour-profiles-'));
});
afterEach(async () => {
  await rm(folder, { recursive: true, force: true });
});

const profile = (id: string, name: string): AircraftProfile => ({
  id,
  name,
  updatedAt: '2026-12-07T20:00:00.000Z',
  aircraftType: 'BE58',
  source: 'manual',
  fileName: null,
  fuelUnit: 'gal',
  jetFuel: false,
  usableFuel: 166,
  taxiFuel: null,
  cruise: { speedKts: 190, fuelFlowPerHour: 27.5 },
  climb: { speedKts: null, fuelFlowPerHour: null, verticalSpeedFpm: null },
  descent: { speedKts: null, fuelFlowPerHour: null, verticalSpeedFpm: null },
  minRunwayFeet: null,
});

describe('the aircraft profiles', () => {
  it('saves, replaces, lists by name and removes', async () => {
    const library = new AircraftProfileLibrary(folder);
    expect(await library.list()).toEqual([]);
    await library.save(profile('11111111-1111-4111-8111-111111111111', 'Baron'));
    await library.save(profile('22222222-2222-4222-8222-222222222222', 'Arrow'));
    await library.save({ ...profile('11111111-1111-4111-8111-111111111111', 'Baron 58') });
    expect((await library.list()).map((entry) => entry.name)).toEqual(['Arrow', 'Baron 58']);
    expect(await library.remove('22222222-2222-4222-8222-222222222222')).toBe(true);
    expect(await library.remove('22222222-2222-4222-8222-222222222222')).toBe(false);
    expect((await library.get('11111111-1111-4111-8111-111111111111'))?.usableFuel).toBe(166);
  });

  it('ignores a file of another shape', async () => {
    await writeFile(path.join(folder, AircraftProfileFile.name), '{"format":"other"}');
    expect(await new AircraftProfileLibrary(folder).list()).toEqual([]);
  });

  it('refuses a negative fuel or an empty name', () => {
    const { cruise, climb, descent, ...rest } = profile('x', 'Baron');
    const body = {
      name: rest.name,
      aircraftType: rest.aircraftType,
      source: rest.source,
      fileName: rest.fileName,
      fuelUnit: rest.fuelUnit,
      jetFuel: rest.jetFuel,
      usableFuel: rest.usableFuel,
      taxiFuel: rest.taxiFuel,
      minRunwayFeet: rest.minRunwayFeet,
      cruise,
      climb,
      descent,
    };
    expect(AircraftPerformanceSchema.safeParse(body).success).toBe(true);
    expect(AircraftPerformanceSchema.safeParse({ ...body, usableFuel: -1 }).success).toBe(false);
    expect(AircraftPerformanceSchema.safeParse({ ...body, name: ' ' }).success).toBe(false);
  });
});

const perfFile = (name: string) => `<?xml version="1.0" encoding="UTF-8"?>
<LittleNavmap><AircraftPerf><Options><Name>${name}</Name><AircraftType>C172</AircraftType>
<FuelAsVolume>1</FuelAsVolume><JetFuel>0</JetFuel></Options><Perf>
<UsableFuelLbsGal>53</UsableFuelLbsGal><MinRunwayLengthFt>1500</MinRunwayLengthFt>
<Cruise><FuelFlowLbsGalPerHour>9</FuelFlowLbsGalPerHour><SpeedKtsTAS>115</SpeedKtsTAS></Cruise>
</Perf></AircraftPerf></LittleNavmap>`;

describe('a folder of Little Navmap files', () => {
  it('lists each file as a profile with an id that stays, after the kept ones', async () => {
    const perf = path.join(folder, 'perf');
    await mkdir(path.join(perf, 'Cessna'), { recursive: true });
    await writeFile(path.join(perf, 'Cessna', 'C172.lnmperf'), perfFile('Skyhawk'));
    await writeFile(path.join(perf, 'broken.lnmperf'), 'not xml');
    await writeFile(path.join(perf, 'notes.txt'), 'ignored');
    const library = new AircraftProfileLibrary(folder, () => perf);
    await library.save(profile('5d3b9a2e-8f1c-4b6a-9e2d-1a2b3c4d5e6f', 'Baron 58'));
    const listed = await library.list();
    expect(listed.map((entry) => [entry.name, entry.fromFolder])).toEqual([
      ['Baron 58', undefined],
      ['Skyhawk', true],
    ]);
    const folderProfile = listed[1];
    expect(AircraftPerformanceSchema.shape.name.parse(folderProfile?.name)).toBe('Skyhawk');
    expect(folderProfile?.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-/u);
    expect((await library.list())[1]?.id).toBe(folderProfile?.id);
    expect(await library.get(folderProfile?.id ?? '')).toMatchObject({ name: 'Skyhawk' });
    expect(await library.remove(folderProfile?.id ?? '')).toBe(false);
    expect((await library.fromFolder()).unreadable).toBe(1);
    expect(
      await new AircraftProfileLibrary(folder, () => path.join(folder, 'none')).fromFolder(),
    ).toEqual({ profiles: [], unreadable: 0 });
  });
});
