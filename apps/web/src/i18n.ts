/**
 * i18next set up to read translations from the local server, which merges the
 * built-in and user locale folders and validates them (plan, section 19). A
 * key missing in the chosen language falls back to English and is reported in
 * the console; the UI never shows a raw key.
 */
import i18next, { type BackendModule } from 'i18next';
import { initReactI18next } from 'react-i18next';
import { AllI18nNamespaces, I18nNamespace, SourceLocale, i18nResourcesPath } from '@xtour/core';

const serverBackend: BackendModule = {
  type: 'backend',
  init: () => undefined,
  read: (language, namespace, callback) => {
    fetch(i18nResourcesPath(language, namespace))
      .then(async (response) => (response.ok ? response.json() : {}))
      .then(
        (resources) => callback(null, resources),
        (error: unknown) => callback(String(error), false),
      );
  },
};

export async function initializeI18n(language: string): Promise<void> {
  await i18next
    .use(serverBackend)
    .use(initReactI18next)
    .init({
      lng: language,
      fallbackLng: SourceLocale,
      ns: [...AllI18nNamespaces],
      defaultNS: I18nNamespace.common,
      interpolation: { escapeValue: false },
      saveMissing: true,
      missingKeyHandler: (languages, namespace, key) =>
        console.warn(`Missing translation ${namespace}:${key} for ${languages.join(', ')}`),
    });
  document.documentElement.lang = language;
  i18next.on('languageChanged', (next) => {
    document.documentElement.lang = next;
  });
}

export { i18next };
