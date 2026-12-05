/**
 * The author's `XPlaneUkrainianAirfields` scenery repository (Phase 2): a
 * folder per oblast, a scenery pack per airfield. It is a preferred source
 * for the Ukraine preset: its airfields get a bonus when the generator
 * chooses stops, and the pack's install status is shown.
 */

/** Where a preset's preferred airports come from. */
export const PreferredSource = {
  ukrainianAirfields: 'ukrainian-airfields',
} as const;
export type PreferredSource = (typeof PreferredSource)[keyof typeof PreferredSource];

export interface UkrainianAirfield {
  /** The ident X-Plane uses (apt.dat header row). */
  readonly ident: string;
  readonly name: string;
  /** The repository's region folder ("Kyiv region"). */
  readonly region: string;
  /** The scenery pack's folder name. */
  readonly pack: string;
  /** The pack is in `Custom Scenery` and enabled in scenery_packs.ini. */
  readonly installed: boolean;
}

/** GET /api/ukrainian-airfields */
export interface UkrainianAirfields {
  /** The repository folder from the settings; null: none set. */
  readonly repository: string | null;
  /** Empty when no repository is set or it could not be read. */
  readonly airfields: readonly UkrainianAirfield[];
  /** The folder is set but holds no airfield packs. */
  readonly problem: 'not-found' | null;
}
