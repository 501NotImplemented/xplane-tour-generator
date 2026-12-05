/**
 * Features of the author's own builds only (the Ukrainian airfields
 * repository). Set at build time from XTOUR_PERSONAL=1, which only
 * `npm run dev:personal` sets: in a public build the constant is false and
 * the bundler drops the code behind it, so this module keeps its own words
 * and API calls instead of shared locale keys and API paths.
 */
import { UkrainianAirfieldsPath, type UkrainianAirfields } from '@xtour/core';
import { expectOk, send } from './api-client';

export type { UkrainianAirfields };

declare const __XTOUR_PERSONAL__: boolean;

export const PersonalFeatures: boolean = __XTOUR_PERSONAL__;

/** The Ukrainian airfields repository and its airfields. */
export const ukrainianAirfields = async (): Promise<UkrainianAirfields> =>
  (await expectOk(await fetch(UkrainianAirfieldsPath))).json() as Promise<UkrainianAirfields>;

export const setUkrainianAirfields = async (
  repository: string | null,
): Promise<UkrainianAirfields> => send('PUT', UkrainianAirfieldsPath, { repository });

type Plural = Partial<Record<Intl.LDMLPluralRule, string>> & { readonly other: string };

interface PersonalWords {
  readonly preferUa: string;
  readonly uaFolder: string;
  readonly uaSave: string;
  readonly uaNoFolder: string;
  readonly uaNotFound: string;
  /** {count} and {installed}. */
  readonly uaCount: Plural;
}

const English: PersonalWords = {
  preferUa: 'Prefer airfields from XPlaneUkrainianAirfields',
  uaFolder: 'Repository folder',
  uaSave: 'Use this folder',
  uaNoFolder: 'Choose the repository folder to use its airfields.',
  uaNotFound: 'No airfield packs in this folder.',
  uaCount: {
    one: '{count} airfield in the repository, {installed} installed in X-Plane.',
    other: '{count} airfields in the repository, {installed} installed in X-Plane.',
  },
};

const Words: Readonly<Record<string, PersonalWords>> = {
  en: English,
  uk: {
    preferUa: 'Віддавати перевагу аеродромам із XPlaneUkrainianAirfields',
    uaFolder: 'Тека репозиторію',
    uaSave: 'Використати цю теку',
    uaNoFolder: 'Виберіть теку репозиторію, щоб використати його аеродроми.',
    uaNotFound: 'У цій теці немає пакетів аеродромів.',
    uaCount: {
      one: '{count} аеродром у репозиторії, встановлено в X-Plane: {installed}.',
      few: '{count} аеродроми в репозиторії, встановлено в X-Plane: {installed}.',
      many: '{count} аеродромів у репозиторії, встановлено в X-Plane: {installed}.',
      other: '{count} аеродрому в репозиторії, встановлено в X-Plane: {installed}.',
    },
  },
};

const wordsFor = (language: string): PersonalWords =>
  Words[language.split('-')[0] ?? ''] ?? English;

export function personalText(
  key: Exclude<keyof PersonalWords, 'uaCount'>,
  language: string,
): string {
  return wordsFor(language)[key];
}

/** "824 airfields, 717 installed", or why there are none. */
export function ukrainianAirfieldsText(source: UkrainianAirfields, language: string): string {
  const words = wordsFor(language);
  if (source.repository === null) return words.uaNoFolder;
  if (source.problem !== null) return words.uaNotFound;
  const count = source.airfields.length;
  const installed = source.airfields.filter((airfield) => airfield.installed).length;
  const form = words.uaCount[new Intl.PluralRules(language).select(count)] ?? words.uaCount.other;
  return form.replace('{count}', String(count)).replace('{installed}', String(installed));
}
