import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  AllI18nNamespaces,
  BuiltInLocales,
  I18nKeysByNamespace,
  LocaleIssueKind,
  SourceLocale,
  flattenResources,
  interpolationVariables,
  validateNamespace,
} from '../..';

const source = flattenResources({
  greeting: 'Hello {{name}}',
  files_one: '{{count}} file',
  files_other: '{{count}} files',
}).resources;

function validate(locale: string, translation: unknown, reportMissingKeys = true) {
  return validateNamespace({
    locale,
    namespace: 'common',
    source,
    translation: flattenResources(translation),
    reportMissingKeys,
  });
}

describe('validateNamespace', () => {
  it('accepts a complete Ukrainian translation with its own plural forms', () => {
    const issues = validate('uk', {
      greeting: 'Привіт, {{name}}',
      files_one: '{{count}} файл',
      files_few: '{{count}} файли',
      files_many: '{{count}} файлів',
      files_other: '{{count}} файлу',
    });
    expect(issues).toEqual([]);
  });

  it('rejects plural forms the language does not have', () => {
    const issues = validate('en', { greeting: 'Hi {{name}}', files_few: '{{count}} files' });
    expect(issues.map((issue) => issue.kind)).toContain(LocaleIssueKind.invalidPluralForm);
  });

  it('reports unknown keys and mismatched variables', () => {
    const issues = validate('uk', {
      greeting: 'Привіт, {{user}}',
      files_other: '{{count}} файлів',
      farewell: 'Бувай',
    });
    expect(issues).toContainEqual(
      expect.objectContaining({ kind: LocaleIssueKind.variableMismatch, key: 'greeting' }),
    );
    expect(issues).toContainEqual(
      expect.objectContaining({ kind: LocaleIssueKind.unknownKey, key: 'farewell' }),
    );
  });

  it('reports missing keys only for full locales, not for overrides', () => {
    expect(validate('de', { greeting: 'Hallo {{name}}' })).toContainEqual(
      expect.objectContaining({ kind: LocaleIssueKind.missingKey, key: 'files' }),
    );
    expect(validate('uk', { greeting: 'Вітаю, {{name}}' }, false)).toEqual([]);
  });

  it('reports values that are not strings', () => {
    const issues = validate('uk', { greeting: 42 });
    expect(issues).toContainEqual(
      expect.objectContaining({ kind: LocaleIssueKind.invalidValue, key: 'greeting' }),
    );
  });
});

describe('interpolationVariables', () => {
  it('finds variables with formats and spaces', () => {
    expect([...interpolationVariables('{{ count }} of {{total, number}}')]).toEqual([
      'count',
      'total',
    ]);
  });
});

describe('built-in locale files', () => {
  const localesRoot = fileURLToPath(new URL('../../../../../locales/', import.meta.url));
  const load = (locale: string, namespace: string): unknown =>
    JSON.parse(readFileSync(`${localesRoot}${locale}/${namespace}.json`, 'utf8'));

  it.each(AllI18nNamespaces)('the source locale defines exactly the registered keys (%s)', (ns) => {
    const keys = [...flattenResources(load(SourceLocale, ns)).resources.keys()].map((key) =>
      key.replace(/_(zero|one|two|few|many|other)$/, ''),
    );
    expect(new Set(keys)).toEqual(new Set(I18nKeysByNamespace[ns]));
  });

  it.each(BuiltInLocales.flatMap((locale) => AllI18nNamespaces.map((ns) => [locale, ns])))(
    'built-in locale %s/%s is complete and valid',
    (locale, ns) => {
      const issues = validateNamespace({
        locale,
        namespace: ns,
        source: flattenResources(load(SourceLocale, ns)).resources,
        translation: flattenResources(load(locale, ns)),
        reportMissingKeys: true,
      });
      expect(issues).toEqual([]);
    },
  );
});
