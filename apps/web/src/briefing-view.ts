/**
 * Which briefing a page shows: the one in the UI (or booklet) language,
 * else English, as with Wikipedia texts; nothing is translated. Pure.
 */
import type { TourBriefing } from '@xtour/core';

const EnglishLanguage = 'en';

/** "uk-UA" → "uk". */
const baseOf = (language: string): string => language.split('-')[0]?.toLowerCase() ?? language;

/** The entry for the language (exact, then by base language), else English. */
export function inLanguage<T>(
  byLanguage: Readonly<Record<string, T>> | null | undefined,
  language: string,
): T | undefined {
  if (byLanguage === null || byLanguage === undefined) return undefined;
  const entries = Object.entries(byLanguage);
  const exact = entries.find(([code]) => code.toLowerCase() === language.toLowerCase());
  if (exact !== undefined) return exact[1];
  const base = entries.find(([code]) => baseOf(code) === baseOf(language));
  if (base !== undefined) return base[1];
  return entries.find(([code]) => baseOf(code) === EnglishLanguage)?.[1];
}

/** The tour's name in the language, when the author gave one; the name otherwise. */
export function titleIn(
  titles: Readonly<Record<string, string>> | undefined,
  name: string,
  language: string,
): string {
  const title = inLanguage(titles, language)?.trim() ?? '';
  return title === '' ? name : title;
}

/** The briefing text in the language, or undefined when there is none to show. */
export function briefingTextIn(
  briefings: Readonly<Record<string, TourBriefing>> | undefined,
  language: string,
): string | undefined {
  const text = inLanguage(briefings, language)?.text.trim() ?? '';
  return text === '' ? undefined : text;
}

/** Briefing titles by language, for `titleIn`. */
export const briefingTitles = (
  briefings: Readonly<Record<string, TourBriefing>> | undefined,
): Record<string, string> =>
  Object.fromEntries(
    Object.entries(briefings ?? {}).map(([language, briefing]) => [language, briefing.title]),
  );

/** A leg's briefing text in the language, or undefined. */
export function legBriefingIn(
  booklet: Readonly<Record<string, string>> | null,
  language: string,
): string | undefined {
  const text = inLanguage(booklet, language)?.trim() ?? '';
  return text === '' ? undefined : text;
}

/** Languages to offer: the UI's, the installed locales, and those the tour has. */
export function briefingLanguages(
  uiLanguage: string,
  locales: readonly string[],
  present: readonly string[],
): string[] {
  return [...new Set([baseOf(uiLanguage), ...locales, ...present, EnglishLanguage])];
}

/** A language's own name in the UI language ("uk" → "українська"). */
export function languageName(code: string, uiLanguage: string): string {
  try {
    return new Intl.DisplayNames([uiLanguage], { type: 'language' }).of(code) ?? code;
  } catch {
    return code;
  }
}
