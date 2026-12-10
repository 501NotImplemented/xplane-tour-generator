/**
 * The race editions the app knows (plan, section 22): each read on the
 * organiser's route page on the day given, towns and climbs placed from
 * Wikidata. A stage is never guessed; an edition not presented yet is
 * not listed.
 */
import type { CyclingEdition } from './cycling-race';

export const CyclingEditions: readonly CyclingEdition[] = [];
