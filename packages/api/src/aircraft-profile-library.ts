/**
 * The pilot's aircraft performance profiles for ferry flights (plan,
 * Phase 9): one file, `aircraft-profiles.json` in the data folder, written
 * whole on each change. Imported from Little Navmap or typed in.
 */
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { FuelUnit, LnmRunwayType, PerformanceSource, type AircraftProfile } from '@xtour/core';
import { ApiLimit } from './api.constants';

const JsonIndent = 2;
const NotFoundCode = 'ENOENT';

export const AircraftProfileFile = {
  name: 'aircraft-profiles.json',
  format: 'xtour-aircraft-profiles',
  version: 1,
} as const;
/** Profiles kept at most. */
export const MaxAircraftProfiles = 100;
/** Larger than any aircraft's fuel or speed; a typo, not a value. */
const MaxPerformanceValue = 1_000_000;
const MaxFileNameLength = 260;
const MaxTypeLength = 8;

const value = z.number().positive().max(MaxPerformanceValue).nullable();
const phase = z.object({ speedKts: value, fuelFlowPerHour: value });
const verticalPhase = phase.extend({ verticalSpeedFpm: value });

/** A profile as the pilot sends it (no id or time: the library gives those). */
export const AircraftPerformanceSchema = z.object({
  name: z.string().trim().min(1).max(ApiLimit.maxTourNameLength),
  aircraftType: z.string().trim().min(1).max(MaxTypeLength).nullable(),
  source: z.enum([PerformanceSource.littleNavmap, PerformanceSource.manual]),
  fileName: z.string().max(MaxFileNameLength).nullable(),
  fuelUnit: z.enum([FuelUnit.pounds, FuelUnit.gallons]),
  jetFuel: z.boolean(),
  usableFuel: value,
  taxiFuel: value,
  cruise: phase,
  climb: verticalPhase,
  descent: verticalPhase,
  minRunwayFeet: value,
  runwayType: z.enum(LnmRunwayType).nullable().optional(),
});

const StoredProfile = AircraftPerformanceSchema.extend({
  id: z.uuid(),
  updatedAt: z.iso.datetime(),
});

const Stored = z.object({
  format: z.literal(AircraftProfileFile.format),
  version: z.number().int().positive(),
  profiles: z.array(StoredProfile).max(MaxAircraftProfiles),
});

export class AircraftProfileLibrary {
  constructor(private readonly folder: string) {}

  private get file(): string {
    return path.join(this.folder, AircraftProfileFile.name);
  }

  async list(): Promise<AircraftProfile[]> {
    let text: string;
    try {
      text = await readFile(this.file, 'utf8');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === NotFoundCode) return [];
      throw error;
    }
    const parsed = Stored.safeParse(JSON.parse(text));
    return parsed.success ? parsed.data.profiles : [];
  }

  async get(id: string): Promise<AircraftProfile | undefined> {
    return (await this.list()).find((profile) => profile.id === id);
  }

  /** Adds the profile, or replaces the one with its id. */
  async save(profile: AircraftProfile): Promise<void> {
    const profiles = (await this.list()).filter((existing) => existing.id !== profile.id);
    if (profiles.length >= MaxAircraftProfiles) throw new Error('too many aircraft profiles');
    await this.write([...profiles, profile]);
  }

  async remove(id: string): Promise<boolean> {
    const profiles = await this.list();
    const kept = profiles.filter((profile) => profile.id !== id);
    if (kept.length === profiles.length) return false;
    await this.write(kept);
    return true;
  }

  private async write(profiles: readonly AircraftProfile[]): Promise<void> {
    await mkdir(this.folder, { recursive: true });
    const body = {
      format: AircraftProfileFile.format,
      version: AircraftProfileFile.version,
      profiles: [...profiles].sort((a, b) => a.name.localeCompare(b.name)),
    };
    const temporary = `${this.file}.tmp`;
    await writeFile(temporary, `${JSON.stringify(body, null, JsonIndent)}\n`, 'utf8');
    await rename(temporary, this.file);
  }
}
