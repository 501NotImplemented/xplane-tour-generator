/**
 * The author's `XPlaneUkrainianAirfields` scenery repository (Phase 2): a
 * folder per oblast, a scenery pack per airfield. A personal feature of the
 * author's own builds (`npm run dev:personal`), never in a public build:
 * its airfields are preferred stops of the Ukraine preset.
 */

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

/** GET and PUT: the repository and its airfields (personal builds only). */
export const UkrainianAirfieldsPath = '/api/ukrainian-airfields';

/** GET /api/ukrainian-airfields */
export interface UkrainianAirfields {
  /** The repository folder from the settings; null: none set. */
  readonly repository: string | null;
  /** Empty when no repository is set or it could not be read. */
  readonly airfields: readonly UkrainianAirfield[];
  /** The folder is set but holds no airfield packs. */
  readonly problem: 'not-found' | null;
}
