/**
 * The pilot's aircraft performance profiles for ferry flights (plan,
 * Phase 9): one file, `aircraft-profiles.json` in the data folder, written
 * whole on each change. Imported from Little Navmap or typed in; and the
 * `.lnmperf` files of a folder the pilot names, read as they are each time.
 */
import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import {
  AircraftClassId,
  FuelUnit,
  LnmRunwayType,
  parseLnmPerf,
  PerformanceSource,
  type AircraftProfile,
} from '@xtour/core';
import { ApiLimit } from './api.constants';
import { FolderLimit, Uuid } from './aircraft-profile.constants';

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
  aircraftClass: z.enum(AircraftClassId).nullable().optional(),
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

/** Performance files of a profile folder: Little Navmap's. */
const PerformanceExtension = '.lnmperf';
/** Files of a profile folder read at most, subfolders included. */
export const MaxFolderProfiles = 500;

export class AircraftProfileLibrary {
  /**
   * `folder`: the data folder. `profileFolder`: the pilot's folder of
   * `.lnmperf` files, or null.
   */
  constructor(
    private readonly folder: string,
    private readonly profileFolder: () => string | null = () => null,
  ) {}

  private get file(): string {
    return path.join(this.folder, AircraftProfileFile.name);
  }

  /** The kept profiles, then those of the pilot's folder. */
  async list(): Promise<AircraftProfile[]> {
    return [...(await this.kept()), ...(await this.fromFolder()).profiles];
  }

  /**
   * The profiles read from the pilot's folder, and how many of its files
   * could not be read.
   */
  async fromFolder(): Promise<{ profiles: AircraftProfile[]; unreadable: number }> {
    const folder = this.profileFolder();
    if (folder === null || folder.trim() === '') return { profiles: [], unreadable: 0 };
    let names: string[];
    try {
      names = await readdir(folder, { recursive: true });
    } catch {
      return { profiles: [], unreadable: 0 };
    }
    const files = names
      .filter((name) => name.toLowerCase().endsWith(PerformanceExtension))
      .sort((a, b) => a.localeCompare(b))
      .slice(0, MaxFolderProfiles);
    const profiles: AircraftProfile[] = [];
    let unreadable = 0;
    for (const name of files) {
      const file = path.join(folder, name);
      try {
        const info = await stat(file);
        if (!info.isFile() || info.size > FolderLimit.maxFileBytes) throw new Error('not a file');
        const performance = parseLnmPerf(await readFile(file, 'utf8'), path.basename(name));
        profiles.push({
          ...performance,
          id: folderProfileId(file),
          updatedAt: info.mtime.toISOString(),
          fromFolder: true,
        });
      } catch {
        unreadable += 1;
      }
    }
    return { profiles, unreadable };
  }

  private async kept(): Promise<AircraftProfile[]> {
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
    const profiles = (await this.kept()).filter((existing) => existing.id !== profile.id);
    if (profiles.length >= MaxAircraftProfiles) throw new Error('too many aircraft profiles');
    await this.write([...profiles, profile]);
  }

  async remove(id: string): Promise<boolean> {
    const profiles = await this.kept();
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

/** A stable id for a folder's file: the same file keeps its id between reads. */
function folderProfileId(file: string): string {
  const hex = createHash('sha1').update(path.resolve(file).toLowerCase()).digest('hex').split('');
  hex[Uuid.versionAt] = '5';
  hex[Uuid.variantAt] = (
    (Number.parseInt(hex[Uuid.variantAt] ?? '0', Uuid.hexBase) & Uuid.variantBits) |
    Uuid.variantMark
  ).toString(Uuid.hexBase);
  let at = 0;
  return Uuid.groups
    .map((length) => {
      const group = hex.slice(at, at + length).join('');
      at += length;
      return group;
    })
    .join('-');
}
