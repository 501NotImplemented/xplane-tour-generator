/**
 * The Ukrainian airfields repository (Phase 2): its folder is a setting,
 * its airfields are read on demand and kept until the folder changes or a
 * minute has passed (packs get installed while the application runs).
 */
import type { UkrainianAirfield, UkrainianAirfields } from '@xtour/core';
import { readUkrainianAirfields } from '@xtour/xplane';

const CacheMs = 60_000;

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
