import { mkdtemp, rm, writeFile } from 'node:fs/promises';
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
