/**
 * Validation of translation files against the English source locale.
 *
 * Translations are plain data files that users may write, share and import
 * (plan, section 19), so a broken or outdated file must never break the UI.
 * Instead of failing, the loader runs every namespace file through
 * `validateNamespace` and collects a report: keys the source does not know,
 * keys the translation still lacks (shown as coverage, the text falls back to
 * English), interpolation variables that do not match the source, and plural
 * forms the language does not have.
 *
 * Plurals follow the i18next convention: the base key carries a suffix with a
 * CLDR plural category (`files_one`, `files_few`, `files_other`). The set of
 * categories a language may use comes from `Intl.PluralRules`, so Ukrainian
 * accepts `few` and `many` while English rejects them.
 */

export const LocaleIssueKind = {
  invalidJson: 'invalid-json',
  invalidValue: 'invalid-value',
  unknownKey: 'unknown-key',
  missingKey: 'missing-key',
  variableMismatch: 'variable-mismatch',
  invalidPluralForm: 'invalid-plural-form',
} as const;
export type LocaleIssueKind = (typeof LocaleIssueKind)[keyof typeof LocaleIssueKind];

/** Issues of these kinds are errors; the others only lower coverage. */
const ErrorIssueKinds: ReadonlySet<LocaleIssueKind> = new Set([
  LocaleIssueKind.invalidJson,
  LocaleIssueKind.invalidValue,
  LocaleIssueKind.unknownKey,
  LocaleIssueKind.variableMismatch,
  LocaleIssueKind.invalidPluralForm,
]);

export interface LocaleIssue {
  readonly locale: string;
  readonly namespace: string;
  readonly kind: LocaleIssueKind;
  /** Dotted key the issue is about; empty for whole-file issues. */
  readonly key: string;
  readonly detail: string;
}

export function isErrorIssue(issue: LocaleIssue): boolean {
  return ErrorIssueKinds.has(issue.kind);
}

/** A namespace file flattened into dotted keys and string values. */
export type FlatResources = ReadonlyMap<string, string>;

export interface FlattenResult {
  readonly resources: FlatResources;
  readonly invalidKeys: readonly string[];
}

/**
 * Turns the nested JSON of a namespace file into dotted keys. Any leaf that is
 * not a string (a number, an array, null) is reported instead of coerced.
 */
export function flattenResources(json: unknown): FlattenResult {
  const resources = new Map<string, string>();
  const invalidKeys: string[] = [];

  const visit = (value: unknown, path: string): void => {
    if (typeof value === 'string') {
      resources.set(path, value);
    } else if (isPlainObject(value)) {
      for (const [child, childValue] of Object.entries(value)) {
        visit(childValue, path === '' ? child : `${path}.${child}`);
      }
    } else {
      invalidKeys.push(path);
    }
  };

  if (isPlainObject(json)) {
    visit(json, '');
  } else {
    invalidKeys.push('');
  }
  return { resources, invalidKeys };
}

export interface NamespaceToValidate {
  readonly locale: string;
  readonly namespace: string;
  readonly source: FlatResources;
  readonly translation: FlattenResult;
  /**
   * Whether keys missing from the translation are reported. True for a full
   * locale; false for a user file that only overrides a few keys of a built-in
   * locale.
   */
  readonly reportMissingKeys: boolean;
}

export function validateNamespace(input: NamespaceToValidate): LocaleIssue[] {
  const { locale, namespace, source, translation } = input;
  const issue = (kind: LocaleIssueKind, key: string, detail: string): LocaleIssue => ({
    locale,
    namespace,
    kind,
    key,
    detail,
  });

  const issues: LocaleIssue[] = translation.invalidKeys.map((key) =>
    issue(LocaleIssueKind.invalidValue, key, 'value is not a string or an object of strings'),
  );

  const allowedCategories = pluralCategoriesOf(locale);
  const sourceBaseKeys = new Set([...source.keys()].map((key) => splitPluralKey(key).baseKey));
  const translatedBaseKeys = new Set<string>();

  for (const [key, text] of translation.resources) {
    const { baseKey, category } = splitPluralKey(key);
    translatedBaseKeys.add(baseKey);

    if (!sourceBaseKeys.has(baseKey)) {
      issues.push(issue(LocaleIssueKind.unknownKey, key, 'the source locale has no such key'));
      continue;
    }
    if (category !== undefined && !allowedCategories.has(category)) {
      issues.push(
        issue(
          LocaleIssueKind.invalidPluralForm,
          key,
          `plural form "${category}" does not exist in "${locale}"; allowed: ${[...allowedCategories].join(', ')}`,
        ),
      );
      continue;
    }

    const sourceText = sourceTextFor(source, baseKey, category);
    if (sourceText !== undefined) {
      const mismatch = describeVariableMismatch(sourceText, text);
      if (mismatch !== undefined) {
        issues.push(issue(LocaleIssueKind.variableMismatch, key, mismatch));
      }
    }
  }

  if (input.reportMissingKeys) {
    for (const baseKey of sourceBaseKeys) {
      if (!translatedBaseKeys.has(baseKey)) {
        issues.push(issue(LocaleIssueKind.missingKey, baseKey, 'falls back to the source locale'));
      }
    }
  }
  return issues;
}

/** The `{{name}}` interpolation variables used by a text. */
export function interpolationVariables(text: string): Set<string> {
  const variables = new Set<string>();
  for (const match of text.matchAll(InterpolationPattern)) {
    const name = match[1];
    if (name !== undefined) variables.add(name);
  }
  return variables;
}

// ---------------------------------------------------------------------------
// Helpers

const InterpolationPattern = /\{\{\s*([\w.]+)\s*(?:,[^}]*)?\}\}/g;

/** CLDR plural categories, the suffixes i18next appends to plural keys. */
const PluralCategories = new Set(['zero', 'one', 'two', 'few', 'many', 'other']);
const PluralSeparator = '_';

interface PluralKey {
  readonly baseKey: string;
  readonly category: string | undefined;
}

function splitPluralKey(key: string): PluralKey {
  const separatorIndex = key.lastIndexOf(PluralSeparator);
  if (separatorIndex > 0) {
    const category = key.slice(separatorIndex + PluralSeparator.length);
    if (PluralCategories.has(category)) {
      return { baseKey: key.slice(0, separatorIndex), category };
    }
  }
  return { baseKey: key, category: undefined };
}

function pluralCategoriesOf(locale: string): Set<string> {
  try {
    return new Set(new Intl.PluralRules(locale).resolvedOptions().pluralCategories);
  } catch {
    return new Set(PluralCategories);
  }
}

/**
 * The source text to compare variables with. A translated plural form is
 * compared with the source's `other` form, since languages split plurals
 * differently and `other` always exists.
 */
function sourceTextFor(
  source: FlatResources,
  baseKey: string,
  category: string | undefined,
): string | undefined {
  if (category === undefined) return source.get(baseKey);
  return source.get(`${baseKey}${PluralSeparator}other`) ?? source.get(baseKey);
}

function describeVariableMismatch(sourceText: string, translatedText: string): string | undefined {
  const expected = interpolationVariables(sourceText);
  const actual = interpolationVariables(translatedText);
  const missing = [...expected].filter((name) => !actual.has(name));
  const unknown = [...actual].filter((name) => !expected.has(name));
  if (missing.length === 0 && unknown.length === 0) return undefined;

  const parts: string[] = [];
  if (missing.length > 0) parts.push(`missing {{${missing.join('}}, {{')}}}`);
  if (unknown.length > 0) parts.push(`unknown {{${unknown.join('}}, {{')}}}`);
  return parts.join('; ');
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
