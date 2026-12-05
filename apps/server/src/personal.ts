/**
 * Features of the author's own builds only (the Ukrainian airfields
 * repository): on when the server runs from the repository with
 * XTOUR_PERSONAL=1 (`npm run dev:personal`). A bundled or packaged server
 * never has them: main.ts checks XTOUR_BUNDLED where it calls
 * personalRoutes, so the bundler drops this code.
 */
import path from 'node:path';
import type { HttpApp } from './http/http-server';
import {
  readRepositoryFolder,
  registerUkrainianAirfieldsRoutes,
  UkrainianAirfieldsService,
  writeRepositoryFolder,
} from './airports/ukrainian-airfields-service';

const PersonalFileName = 'personal.json';

export function personalFeatures(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.XTOUR_PERSONAL === '1';
}

export interface PersonalOptions {
  /** Where personal.json is kept (the settings folder). */
  readonly configDirectory: string;
  readonly xplaneRoot: () => string | null;
}

/** The routes of the personal features, with their saved state loaded. */
export async function personalRoutes(options: PersonalOptions): Promise<(app: HttpApp) => void> {
  const file = path.join(options.configDirectory, PersonalFileName);
  let repository = await readRepositoryFolder(file);
  const service = new UkrainianAirfieldsService({
    repository: () => repository,
    saveRepository: async (folder) => {
      repository = folder;
      await writeRepositoryFolder(file, folder);
    },
    xplaneRoot: options.xplaneRoot,
    now: () => Date.now(),
  });
  return (app) => registerUkrainianAirfieldsRoutes(app, service);
}
