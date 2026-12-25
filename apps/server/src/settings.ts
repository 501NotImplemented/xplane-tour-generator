/**
 * User settings: one JSON file in the configuration folder, validated with
 * Zod on every load.
 *
 * Every setting has a documented default, so a missing file or a missing
 * field simply means "default". A file that is not valid JSON or breaks the
 * schema is never overwritten: the application starts with defaults, logs
 * the problem with its location, and leaves the user's file for them to fix.
 */
import { randomUUID } from 'node:crypto';
import { copyFile, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { SharedCatalogUrl, SightDensity, SourceLocale } from '@xtour/core';
import { DefaultPluginLinkPort } from '@xtour/xplane';
import { ScoreWeightsSchema } from '@xtour/api';
import {
  AnyFreePort,
  DefaultCompanionPort,
  DefaultServerPort,
  FileName,
  HighestPort,
  JsonIndentation,
} from './server.constants';

export const SettingsSchema = z.object({
  server: z
    .object({
      /** Preferred port; 0 lets the operating system choose. */
      port: z.number().int().min(AnyFreePort).max(HighestPort).default(DefaultServerPort),
    })
    .prefault({}),
  ui: z
    .object({
      language: z.string().min(1).default(SourceLocale),
      openWindowOnStart: z.boolean().default(true),
      /** How many sights a leg shows: "fewer", "normal" or "more". */
      sightDensity: z.enum(SightDensity).default(SightDensity.normal),
    })
    .prefault({}),
  xplane: z
    .object({
      /** The X-Plane 12 folder; null until discovered or chosen by the user. */
      installationPath: z.string().nullable().default(null),
      /** TCP port the companion plugin connects to. */
      pluginLinkPort: z
        .number()
        .int()
        .min(AnyFreePort + 1)
        .max(HighestPort)
        .default(DefaultPluginLinkPort),
      /**
       * Shared secret of the plugin link, generated on first start and
       * written into the plugin's connection.json. Unlike the UI session
       * token it is stable, because the plugin outlives application restarts.
       */
      pluginLinkToken: z.string().nullable().default(null),
    })
    .prefault({}),
  /**
   * The second-screen companion (plan, section 22.1): a read-only page for a
   * tablet or phone on the home network. Off by default; while on, it
   * listens on every network interface on its own port.
   */
  companion: z
    .object({
      enabled: z.boolean().default(false),
      port: z
        .number()
        .int()
        .min(AnyFreePort + 1)
        .max(HighestPort)
        .default(DefaultCompanionPort),
    })
    .prefault({}),
  /** Where the pilot keeps files the app reads; null: the usual place. */
  paths: z
    .object({
      /**
       * X-Plane's logbook: a file, or a folder of them. Null: the
       * installation's Output/logbooks.
       */
      logbook: z.string().nullable().default(null),
      /** A folder of Little Navmap `.lnmperf` files, read as aircraft profiles. */
      aircraftProfiles: z.string().nullable().default(null),
    })
    .prefault({}),
  /** Folders of scenery packs downloaded but not installed (scenery-folders-service.ts). */
  sceneryFolders: z.array(z.string()).default([]),
  /** Keys of outside data sources the user signed up for. */
  sources: z
    .object({
      /** openAIP API key (www.openaip.net, free, non-commercial use): VFR reporting points. */
      openAipApiKey: z.string().nullable().default(null),
    })
    .prefault({}),
  /** The route generator. */
  generator: z
    .object({
      /** Weights of the score's parts (section 4); {} or absent: balanced. */
      scoreWeights: z.union([z.object({}).strict(), ScoreWeightsSchema]).default({}),
    })
    .prefault({}),
  /** Community catalogs (Phase 4): addresses of their `index.json`. */
  catalogs: z
    .object({
      urls: z.array(z.string()).default([SharedCatalogUrl]),
    })
    .prefault({}),
});
export type Settings = z.infer<typeof SettingsSchema>;

export type SettingsLoadResult =
  | { readonly kind: 'loaded'; readonly settings: Settings }
  | { readonly kind: 'created'; readonly settings: Settings }
  | {
      readonly kind: 'invalid';
      readonly settings: Settings;
      readonly problem: string;
      /** Where the file that could not be read was copied, before anything writes over it. */
      readonly backup: string;
    };

/** "2026-12-13T14:29:25.123Z" → "20261213-142925" */
const backupStamp = (at: Date): string =>
  at.toISOString().slice(0, 'YYYY-MM-DDTHH:mm:ss'.length).replace(/[-:]/g, '').replace('T', '-');

export class SettingsStore {
  readonly filePath: string;

  constructor(configDirectory: string) {
    this.filePath = path.join(configDirectory, FileName.settings);
  }

  async load(now: Date = new Date()): Promise<SettingsLoadResult> {
    const defaults = SettingsSchema.parse({});
    let text: string;
    try {
      text = await readFile(this.filePath, 'utf8');
    } catch (error) {
      if (isFileNotFound(error)) {
        await this.save(defaults);
        return { kind: 'created', settings: defaults };
      }
      throw error;
    }

    let problem: string | undefined;
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch (error) {
      problem = `not valid JSON: ${String(error)}`;
    }
    const parsed = problem === undefined ? SettingsSchema.safeParse(json) : undefined;
    if (parsed?.success === true) return { kind: 'loaded', settings: parsed.data };
    problem ??= parsed === undefined ? 'invalid' : z.prettifyError(parsed.error);
    // The app goes on with the defaults and will save them: the pilot's
    // file is kept beside it first, so nothing they set is lost.
    const backup = `${this.filePath}.bad-${backupStamp(now)}`;
    await copyFile(this.filePath, backup);
    return { kind: 'invalid', settings: defaults, problem, backup };
  }

  /** Written through a temporary file: a crash mid-write leaves the old file whole. */
  async save(settings: Settings): Promise<void> {
    await mkdir(path.dirname(this.filePath), { recursive: true });
    const temporary = `${this.filePath}.${randomUUID()}.tmp`;
    await writeFile(temporary, `${JSON.stringify(settings, null, JsonIndentation)}\n`, 'utf8');
    await rename(temporary, this.filePath);
  }
}

export function isFileNotFound(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'ENOENT';
}
