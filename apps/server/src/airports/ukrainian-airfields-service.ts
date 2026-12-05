/**
 * The Ukrainian airfields repository (Phase 2, the author's own builds
 * only): its folder is kept in personal.json, its airfields are read on
 * demand and kept until the folder changes or a minute has passed (packs
 * get installed while the application runs).
 */
import { readFile, writeFile } from 'node:fs/promises';
import { z } from 'zod';
import {
  UkrainianAirfieldsPath,
  type UkrainianAirfield,
  type UkrainianAirfields,
} from '@xtour/core';
import { readUkrainianAirfields } from '@xtour/xplane';
import type { HttpApp } from '../http/http-server';
import { HttpStatus } from '../server.constants';

const CacheMs = 60_000;
const MaxPathLength = 1024;
const JsonIndent = 2;
// Schemas are made where used, so a bundle without the personal features
// carries none of this module.
const repositoryBody = () => z.object({ repository: z.string().max(MaxPathLength).nullable() });
const personalFile = () => z.object({ ukrainianAirfields: z.string().nullable().default(null) });

export interface UkrainianAirfieldsServiceOptions {
  readonly repository: () => string | null;
  readonly saveRepository: (folder: string | null) => Promise<void>;
  readonly xplaneRoot: () => string | null;
  readonly now: () => number;
  readonly read?: typeof readUkrainianAirfields;
}

export class UkrainianAirfieldsService {
  private cached: { key: string; at: number; airfields: readonly UkrainianAirfield[] } | undefined;

  constructor(private readonly options: UkrainianAirfieldsServiceOptions) {}

  async get(): Promise<UkrainianAirfields> {
    const repository = this.options.repository();
    if (repository === null) return { repository, airfields: [], problem: null };
    const key = `${repository}|${this.options.xplaneRoot() ?? ''}`;
    const now = this.options.now();
    if (this.cached === undefined || this.cached.key !== key || now - this.cached.at > CacheMs) {
      const read = this.options.read ?? readUkrainianAirfields;
      this.cached = { key, at: now, airfields: await read(repository, this.options.xplaneRoot()) };
    }
    const airfields = this.cached.airfields;
    return { repository, airfields, problem: airfields.length === 0 ? 'not-found' : null };
  }

  async setRepository(folder: string | null): Promise<UkrainianAirfields> {
    const cleaned = folder === null || folder.trim() === '' ? null : folder.trim();
    await this.options.saveRepository(cleaned);
    this.cached = undefined;
    return this.get();
  }
}

/** The repository folder saved in a JSON file; a missing or broken file: none. */
export async function readRepositoryFolder(file: string): Promise<string | null> {
  try {
    const parsed = personalFile().safeParse(JSON.parse(await readFile(file, 'utf8')));
    return parsed.success ? parsed.data.ukrainianAirfields : null;
  } catch {
    return null;
  }
}

export async function writeRepositoryFolder(file: string, folder: string | null): Promise<void> {
  await writeFile(
    file,
    `${JSON.stringify({ ukrainianAirfields: folder }, null, JsonIndent)}
`,
  );
}

/** GET and PUT of the repository and its airfields. */
export function registerUkrainianAirfieldsRoutes(
  app: HttpApp,
  service: UkrainianAirfieldsService,
): void {
  app.get(UkrainianAirfieldsPath, async () => service.get());
  app.put(UkrainianAirfieldsPath, async (request, reply) => {
    const body = repositoryBody().safeParse(request.body);
    if (!body.success) return reply.code(HttpStatus.badRequest).send({ error: body.error.issues });
    return service.setRepository(body.data.repository);
  });
}
