/**
 * The translations the application currently uses.
 *
 * Locales come from two places (plan, section 19):
 *
 * - **built-in** folders that ship with the application (`en`, `uk`);
 * - **user** folders in `<data>/locales/<locale>/`, which add a language or
 *   override single keys of a built-in one.
 *
 * Each folder holds one JSON file per namespace. Loading never fails as a
 * whole: every file is validated against the English source, problems are
 * collected into a report, and a file that cannot be read is skipped. The UI
 * and the tray then read merged resources (user over built-in), with English
 * as the fallback for every missing key.
 *
 * `reload()` re-reads all folders, so translators see their edits without a
 * restart ("Reload translations" in Settings).
 */
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import {
  AllI18nNamespaces,
  LocaleIssueKind,
  SourceLocale,
  flattenResources,
  validateNamespace,
  type FlatResources,
  type I18nNamespace,
  type LocaleIssue,
  type LocaleSummary,
} from '@xtour/core';
import type { Logger } from '../logging';
import { isFileNotFound } from '../settings';

const NamespaceFileExtension = '.json';

/** Locale folder names: a BCP 47 tag such as `de` or `pt-BR`, nothing that could escape the folder. */
const LocaleFolderPattern = /^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/;

export interface LocaleDirectories {
  readonly builtIn: string;
  readonly user: string;
}

interface LoadedLocale {
  readonly builtIn: boolean;
  readonly userOverrides: boolean;
  readonly namespaces: ReadonlyMap<I18nNamespace, FlatResources>;
}

export class LocaleStore {
  private locales = new Map<string, LoadedLocale>();
  private issues: LocaleIssue[] = [];

  constructor(
    private readonly directories: LocaleDirectories,
    private readonly logger: Logger,
  ) {}

  async reload(): Promise<void> {
    const issues: LocaleIssue[] = [];
    const builtInNames = await listLocaleFolders(this.directories.builtIn);
    const userNames = await listLocaleFolders(this.directories.user);

    const source = new Map<I18nNamespace, FlatResources>();
    for (const namespace of AllI18nNamespaces) {
      const file = await readNamespaceFile(this.directories.builtIn, SourceLocale, namespace);
      if (file.kind !== 'loaded') {
        throw new Error(`The built-in source locale is unreadable: ${SourceLocale}/${namespace}`);
      }
      source.set(namespace, flattenResources(file.json).resources);
    }

    const locales = new Map<string, LoadedLocale>();
    for (const locale of new Set([...builtInNames, ...userNames])) {
      const builtIn = builtInNames.includes(locale);
      const userOverrides = userNames.includes(locale);
      const namespaces = new Map<I18nNamespace, FlatResources>();

      for (const namespace of AllI18nNamespaces) {
        const merged = new Map<string, string>();
        const layers = [
          { directory: this.directories.builtIn, present: builtIn, isOverride: false },
          { directory: this.directories.user, present: userOverrides, isOverride: builtIn },
        ];
        for (const layer of layers) {
          if (!layer.present) continue;
          const file = await readNamespaceFile(layer.directory, locale, namespace);
          if (file.kind === 'missing') continue;
          if (file.kind === 'invalid') {
            issues.push({
              locale,
              namespace,
              kind: LocaleIssueKind.invalidJson,
              key: '',
              detail: `${file.filePath}: ${file.problem}`,
            });
            continue;
          }
          const translation = flattenResources(file.json);
          issues.push(
            ...validateNamespace({
              locale,
              namespace,
              source: source.get(namespace) ?? new Map(),
              translation,
              reportMissingKeys: !layer.isOverride,
            }),
          );
          for (const [key, text] of translation.resources) merged.set(key, text);
        }
        namespaces.set(namespace, merged);
      }
      locales.set(locale, { builtIn, userOverrides, namespaces });
    }

    this.locales = locales;
    this.issues = issues;
    this.logger.info(
      { locales: [...locales.keys()], issues: issues.length },
      'translations loaded',
    );
    for (const issue of issues) this.logger.warn({ issue }, 'translation issue');
  }

  summaries(): LocaleSummary[] {
    const sourceKeys = this.sourceBaseKeys();
    return [...this.locales.entries()].map(([locale, loaded]) => {
      let translated = 0;
      for (const [namespace, resources] of loaded.namespaces) {
        const keys = new Set([...resources.keys()].map(stripPluralSuffix));
        for (const key of sourceKeys.get(namespace) ?? []) if (keys.has(key)) translated += 1;
      }
      const total = [...sourceKeys.values()].reduce((sum, keys) => sum + keys.size, 0);
      return {
        locale,
        builtIn: loaded.builtIn,
        userOverrides: loaded.userOverrides,
        coverage: total === 0 ? 1 : translated / total,
      };
    });
  }

  report(): readonly LocaleIssue[] {
    return this.issues;
  }

  has(locale: string): boolean {
    return this.locales.has(locale);
  }

  /** Merged resources of one namespace as the nested object i18next expects. */
  resources(locale: string, namespace: I18nNamespace): Record<string, unknown> | undefined {
    const flat = this.locales.get(locale)?.namespaces.get(namespace);
    return flat === undefined ? undefined : unflatten(flat);
  }

  /**
   * Text for server-side strings (the tray menu). Plurals and interpolation are
   * not needed there; the UI uses i18next for those.
   */
  translate(locale: string, namespace: I18nNamespace, key: string): string {
    const text =
      this.locales.get(locale)?.namespaces.get(namespace)?.get(key) ??
      this.locales.get(SourceLocale)?.namespaces.get(namespace)?.get(key);
    if (text === undefined) {
      this.logger.error({ locale, namespace, key }, 'translation key missing in every locale');
      return '';
    }
    return text;
  }

  private sourceBaseKeys(): Map<I18nNamespace, Set<string>> {
    const result = new Map<I18nNamespace, Set<string>>();
    const source = this.locales.get(SourceLocale);
    for (const [namespace, resources] of source?.namespaces ?? []) {
      result.set(namespace, new Set([...resources.keys()].map(stripPluralSuffix)));
    }
    return result;
  }
}

// ---------------------------------------------------------------------------
// Helpers

type NamespaceFile =
  | { readonly kind: 'loaded'; readonly json: unknown }
  | { readonly kind: 'missing' }
  | { readonly kind: 'invalid'; readonly filePath: string; readonly problem: string };

async function readNamespaceFile(
  root: string,
  locale: string,
  namespace: string,
): Promise<NamespaceFile> {
  const filePath = path.join(root, locale, `${namespace}${NamespaceFileExtension}`);
  let text: string;
  try {
    text = await readFile(filePath, 'utf8');
  } catch (error) {
    if (isFileNotFound(error)) return { kind: 'missing' };
    return { kind: 'invalid', filePath, problem: String(error) };
  }
  try {
    return { kind: 'loaded', json: JSON.parse(text) };
  } catch (error) {
    return { kind: 'invalid', filePath, problem: String(error) };
  }
}

async function listLocaleFolders(root: string): Promise<string[]> {
  try {
    const entries = await readdir(root, { withFileTypes: true });
    return entries
      .filter((entry) => entry.isDirectory() && LocaleFolderPattern.test(entry.name))
      .map((entry) => entry.name);
  } catch (error) {
    if (isFileNotFound(error)) return [];
    throw error;
  }
}

const PluralSuffixPattern = /_(?:zero|one|two|few|many|other)$/;

function stripPluralSuffix(key: string): string {
  return key.replace(PluralSuffixPattern, '');
}

function unflatten(flat: FlatResources): Record<string, unknown> {
  const root: Record<string, unknown> = {};
  for (const [key, text] of flat) {
    const parts = key.split('.');
    const leaf = parts.pop();
    if (leaf === undefined) continue;
    let node = root;
    for (const part of parts) {
      const child = node[part];
      if (typeof child === 'object' && child !== null) {
        node = child as Record<string, unknown>;
      } else {
        const created: Record<string, unknown> = {};
        node[part] = created;
        node = created;
      }
    }
    node[leaf] = text;
  }
  return root;
}
