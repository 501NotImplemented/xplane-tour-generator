// The three test tours end to end (plan, section 16, Phase 1 "Done when"),
// on the real airport database: generate, save, export as `.xtour`, import
// into an empty library, write FMS plans.
//
// It needs a database the application built from X-Plane's files:
// XTOUR_AIRPORT_DATABASE, or the application's own in %LOCALAPPDATA%. CI has
// neither, so there it is skipped. The database is copied first (VACUUM
// INTO), so the application's file is only read.
import { describe, expect, it } from 'vitest';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterAll } from 'vitest';
import {
  TestPresetId,
  TestPresets,
  WarningCode,
  type GeneratorResult,
  type TestPreset,
} from '@xtour/core';
import { AirportDatabase } from '@xtour/data';
import { DatabaseAirportSource } from '../airport-source';
import { CompleteGeneratorRequest, GenerateCandidatesInput } from '../api-inputs';
import { ImportAction, TourApi } from '../tour-api';
import { TourLibrary } from '../tour-library';

const DatabaseFileName = 'airports.sqlite';
const ApplicationFolder = 'XTourGenerator';

function sourceDatabase(): string | undefined {
  const file =
    process.env['XTOUR_AIRPORT_DATABASE'] ??
    (process.env['LOCALAPPDATA'] === undefined
      ? undefined
      : path.join(process.env['LOCALAPPDATA'], ApplicationFolder, DatabaseFileName));
  return file !== undefined && existsSync(file) ? file : undefined;
}

const source = sourceDatabase();
const folder = mkdtempSync(path.join(os.tmpdir(), 'xtour-presets-'));
const now = () => new Date('2026-12-05T12:00:00Z');

function openCopy(file: string): AirportDatabase {
  const copy = path.join(folder, DatabaseFileName);
  const reader = new DatabaseSync(file, { readOnly: true });
  reader.prepare('VACUUM INTO ?').run(copy);
  reader.close();
  return AirportDatabase.open(copy);
}

function idents(result: GeneratorResult): string[][] {
  return result.candidates.map((candidate) => candidate.airports.map((airport) => airport.ident));
}

describe.skipIf(source === undefined)('test tours on the real airport database', () => {
  const database = openCopy(source ?? '');
  const airports = new DatabaseAirportSource(database);
  const api = (library: string) =>
    new TourApi({
      airports,
      tours: new TourLibrary(path.join(folder, library), 'test'),
      fmsFolder: () => path.join(folder, 'fms'),
      now,
    });
  const home = api('home');
  const preset = (id: TestPresetId): TestPreset =>
    TestPresets.find((item) => item.id === id) as TestPreset;

  afterAll(() => {
    database.close();
    rmSync(folder, { recursive: true, force: true });
  });

  it('finds PALH, and Kyiv and Lviv by Cyrillic and Latin names', () => {
    expect(home.getAirport({ ident: 'PALH' }).airport.ident).toBe('PALH');
    for (const [query, ident] of [
      ['Київ', 'UKKK'],
      ['Zhuliany', 'UKKK'],
      ['Львів', 'UKLL'],
      ['Lviv', 'UKLL'],
    ]) {
      const found = home.searchAirports({ query: query ?? '', limit: 10 }).airports;
      expect(found.map((airport) => airport.ident)).toContain(ident);
    }
  });

  describe.each(TestPresets.map((item) => item.id))('%s', (id) => {
    const request = GenerateCandidatesInput.parse(preset(id).request);
    const result = home.generateCandidates(request);

    it('gives candidates, the same ones for the same seed', () => {
      expect(result.problem).toBeUndefined();
      expect(result.candidates.length).toBeGreaterThan(0);
      expect(idents(home.generateCandidates(request))).toEqual(idents(result));
    });

    it('has alternates for every leg, or says there are none', () => {
      for (const candidate of result.candidates) {
        for (const [index, leg] of candidate.legs.entries()) {
          if (leg.alternates.length > 0) continue;
          expect(candidate.warnings).toContainEqual(
            expect.objectContaining({ code: WarningCode.noAlternate, leg: index }),
          );
        }
      }
    });

    it('marks the route simulation-only exactly when the preset is', () => {
      for (const candidate of result.candidates) {
        const marked = candidate.warnings.some(
          (warning) => warning.code === WarningCode.simulationOnly,
        );
        expect(marked).toBe(preset(id).simulationOnly);
      }
    });

    it('survives save, .xtour export and import unchanged, and writes FMS plans', async () => {
      const saved = (
        await home.saveTour({
          name: `Preset ${id}`,
          request: CompleteGeneratorRequest.parse(result.request),
          rank: 1,
        })
      ).tour;
      const bytes = (await home.exportPackage({ id: saved.id })).bytes;
      const imported = await api(`other-${id}`).importPackage(bytes);
      expect(imported.action).toBe(ImportAction.created);
      expect(imported.tour.stops).toEqual(saved.stops);
      expect(imported.tour.legs).toEqual(saved.legs);
      expect(imported.tour.warnings).toEqual(saved.warnings);
      const fms = await home.exportFms({ id: saved.id });
      expect(fms.files).toHaveLength(saved.legs.length);
    });
  });

  it('keeps EDDF out of the Germany tour and starts at EDFE', () => {
    const result = home.generateCandidates(
      GenerateCandidatesInput.parse(preset(TestPresetId.germany).request),
    );
    for (const candidate of result.candidates) {
      expect(candidate.airports[0]?.ident).toBe('EDFE');
      const used = [
        ...candidate.airports.map((airport) => airport.ident),
        ...candidate.legs.flatMap((leg) => leg.alternates.map((alternate) => alternate.ident)),
      ];
      expect(used).not.toContain('EDDF');
    }
  });

  it('refuses a package that is not one', async () => {
    await expect(home.importPackage(new Uint8Array([1, 2, 3, 4]))).rejects.toThrow();
  });
});
