/**
 * Settings: language (stored in the server's settings, so the tray menu
 * follows), theme, translation files and their report, and the version.
 */
import { useTranslation } from 'react-i18next';
import { CommonKey, type HealthResponse, type LocalesResponse } from '@xtour/core';
import { api } from './api-client';
import { Theme } from './theme';

const SecondsPerMinute = 60;
const PercentScale = 100;

const ThemeKeys: Readonly<Record<Theme, CommonKey>> = {
  [Theme.system]: CommonKey.shellThemeSystem,
  [Theme.day]: CommonKey.shellThemeDay,
  [Theme.night]: CommonKey.shellThemeNight,
};

export function SettingsPanel({
  health,
  locales,
  theme,
  onTheme,
}: {
  health: HealthResponse | undefined;
  locales: LocalesResponse | undefined;
  theme: Theme;
  onTheme: (theme: Theme) => void;
}) {
  const { t, i18n } = useTranslation();
  const languageName = (locale: string): string =>
    new Intl.DisplayNames([locale], { type: 'language' }).of(locale) ?? locale;
  const changeLanguage = async (language: string): Promise<void> => {
    await api.setUiLanguage(language);
    await i18n.changeLanguage(language);
  };

  return (
    <section className="card settings">
      <h2>{t(CommonKey.shellSettings)}</h2>
      <div className="field-grid">
        <label htmlFor="setting-language">{t(CommonKey.settingsLanguage)}</label>
        <select
          id="setting-language"
          value={i18n.language}
          onChange={(event) => void changeLanguage(event.target.value)}
        >
          {locales?.locales.map((locale) => (
            <option key={locale.locale} value={locale.locale}>
              {languageName(locale.locale)} ({Math.round(locale.coverage * PercentScale)}%)
            </option>
          ))}
        </select>
        <span id="setting-theme-label">{t(CommonKey.shellTheme)}</span>
        <span className="segmented" role="radiogroup" aria-labelledby="setting-theme-label">
          {Object.values(Theme).map((value) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={theme === value}
              onClick={() => onTheme(value)}
            >
              {t(ThemeKeys[value])}
            </button>
          ))}
        </span>
      </div>

      <h3>{t(CommonKey.shellTranslations)}</h3>
      {locales && locales.issues.length === 0 && <p>{t(CommonKey.translationReportClean)}</p>}
      {locales && locales.issues.length > 0 && (
        <>
          <p>{t(CommonKey.translationReportIssues, { count: locales.issues.length })}</p>
          <ul className="issues">
            {locales.issues.map((issue, index) => (
              <li key={index}>
                <code>
                  {issue.locale}/{issue.namespace} {issue.key}
                </code>{' '}
                {issue.kind}: {issue.detail}
              </li>
            ))}
          </ul>
        </>
      )}
      <p>
        <button type="button" onClick={() => void api.reloadTranslations()}>
          {t(CommonKey.settingsReloadTranslations)}
        </button>
      </p>

      <h3>{t(CommonKey.shellAbout)}</h3>
      <p>{t(CommonKey.statusServerRunning)}</p>
      {health && (
        <p className="muted">
          {t(CommonKey.statusVersion, { version: health.version })}.{' '}
          {t(CommonKey.statusUptime, {
            count: Math.floor(health.uptimeSeconds / SecondsPerMinute),
          })}
          .
        </p>
      )}
    </section>
  );
}
