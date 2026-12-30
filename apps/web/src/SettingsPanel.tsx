/**
 * Settings: theme, translation files and their report, and the version.
 * The language is chosen in the top bar.
 */
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  CommonKey,
  ScoreParts,
  ScoreWeightLimit,
  type HealthResponse,
  type ScorePart,
  type LocalesResponse,
  type SourceSettings,
  type PathSettings,
} from '@xtour/core';
import { api } from './api-client';
import {
  anyPartOn,
  isBalanced,
  weightDraft,
  weightsToSave,
  type WeightDraft,
} from './score-weights-view';
import { Theme } from './theme';
import { SettingsView } from './shell.constants';
import { SceneryFoldersSettings } from './SceneryFoldersSettings';
import { CompanionSettings } from './CompanionSettings';

const SecondsPerMinute = 60;

const ThemeKeys: Readonly<Record<Theme, CommonKey>> = {
  [Theme.system]: CommonKey.shellThemeSystem,
  [Theme.day]: CommonKey.shellThemeDay,
  [Theme.night]: CommonKey.shellThemeNight,
};

export function SettingsPanel({
  view,
  health,
  locales,
  theme,
  onTheme,
  xplaneFolder,
}: {
  /** General settings, or where the files are (the aircraft profiles are a card of their own). */
  view: typeof SettingsView.general | typeof SettingsView.paths;
  health: HealthResponse | undefined;
  locales: LocalesResponse | undefined;
  theme: Theme;
  onTheme: (theme: Theme) => void;
  /** The X-Plane folder in use: when it changes, the paths are read again. */
  xplaneFolder?: string | null | undefined;
}) {
  const { t } = useTranslation();

  if (view === SettingsView.paths)
    return (
      <section className="card settings">
        <PathsSettings xplaneFolder={xplaneFolder} />
        <SceneryFoldersSettings />
      </section>
    );
  return (
    <section className="card settings">
      <h2>{t(CommonKey.shellSettings)}</h2>
      <div className="field-grid">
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

      <ScoringSettings />

      <SourcesSettings />

      <CompanionSettings />

      {/* For translators: the issues of the locale files, and reading them again. */}
      <details className="settings-diagnostics">
        <summary>{t(CommonKey.shellTranslations)}</summary>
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
      </details>

      <h3>{t(CommonKey.shellAbout)}</h3>
      <p>{t(health ? CommonKey.statusServerRunning : CommonKey.appServerDown)}</p>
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

const ScorePartKeys: Readonly<Record<ScorePart, CommonKey>> = {
  legFit: CommonKey.scoringLegFit,
  variety: CommonKey.scoringVariety,
  scenery: CommonKey.scoringScenery,
  gaSuitability: CommonKey.scoringGaSuitability,
  alternates: CommonKey.scoringAlternates,
  spread: CommonKey.scoringSpread,
  daylight: CommonKey.scoringDaylight,
  sights: CommonKey.scoringSights,
};

/** The weights of the route score's parts (section 4). */
function ScoringSettings() {
  const { t } = useTranslation();
  const [draft, setDraft] = useState<WeightDraft>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ key: CommonKey; error: boolean }>();

  useEffect(() => {
    api.scoreWeights().then(
      (settings) => setDraft(weightDraft(settings.weights)),
      () => undefined,
    );
  }, []);

  const save = async (next: WeightDraft) => {
    setBusy(true);
    setMessage(undefined);
    try {
      setDraft(weightDraft((await api.setScoreWeights(weightsToSave(next))).weights));
      setMessage({ key: CommonKey.scoringSaved, error: false });
    } catch {
      setMessage({ key: CommonKey.scoringFailed, error: true });
    } finally {
      setBusy(false);
    }
  };

  if (draft === undefined) return null;
  const allOff = !anyPartOn(draft);
  return (
    <>
      <h3>{t(CommonKey.scoringTitle)}</h3>
      <p className="muted small">{t(CommonKey.scoringHint)}</p>
      <form
        className="score-weights"
        onSubmit={(event) => {
          event.preventDefault();
          if (!allOff) void save(draft);
        }}
      >
        {ScoreParts.map((part) => (
          <label key={part}>
            <span>{t(ScorePartKeys[part])}</span>
            <input
              type="range"
              min={ScoreWeightLimit.min}
              max={ScoreWeightLimit.max}
              step={ScoreWeightLimit.step}
              value={draft[part]}
              onChange={(event) => {
                setMessage(undefined);
                setDraft({ ...draft, [part]: Number(event.target.value) });
              }}
            />
            <output>{draft[part]}</output>
          </label>
        ))}
        <p>
          <button type="submit" className="primary" disabled={busy || allOff}>
            {t(CommonKey.scoringSave)}
          </button>{' '}
          <button
            type="button"
            disabled={busy || isBalanced(draft)}
            onClick={() => void save(weightDraft(undefined))}
          >
            {t(CommonKey.scoringReset)}
          </button>
        </p>
      </form>
      <p className={allOff || message?.error ? 'error' : 'muted'}>
        {allOff
          ? t(CommonKey.scoringAllOff)
          : message
            ? t(message.key)
            : isBalanced(draft)
              ? t(CommonKey.scoringBalanced)
              : null}
      </p>
    </>
  );
}

/** Where the logbook and the aircraft profiles are read from. */
function PathsSettings({ xplaneFolder }: { readonly xplaneFolder: string | null | undefined }) {
  const { t } = useTranslation();
  const [paths, setPaths] = useState<PathSettings>();
  const [logbook, setLogbook] = useState('');
  const [profiles, setProfiles] = useState('');
  const [xplane, setXPlane] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<CommonKey>();

  const show = (next: PathSettings) => {
    setPaths(next);
    setLogbook(next.logbook ?? '');
    setProfiles(next.aircraftProfiles ?? '');
    setXPlane(next.xplane ?? '');
  };
  useEffect(() => {
    api.pathSettings().then(show, () => undefined);
  }, [xplaneFolder]);

  const blank = (value: string) => (value.trim() === '' ? null : value.trim());
  const save = async (next: { logbook: string; profiles: string }) => {
    setBusy(true);
    setFailed(undefined);
    try {
      show(
        await api.setPaths({
          logbook: blank(next.logbook),
          aircraftProfiles: blank(next.profiles),
        }),
      );
    } catch {
      setFailed(CommonKey.pathsFailed);
    } finally {
      setBusy(false);
    }
  };

  /** Keeps another X-Plane folder; the app starts using it at once. */
  const saveXPlane = async (folder: string) => {
    setBusy(true);
    setFailed(undefined);
    try {
      show(
        await api.setPaths({
          logbook: paths?.logbook ?? null,
          aircraftProfiles: paths?.aircraftProfiles ?? null,
          xplane: blank(folder),
        }),
      );
    } catch {
      setFailed(CommonKey.pathsNotXPlane);
    } finally {
      setBusy(false);
    }
  };

  const pickXPlane = async () => {
    setBusy(true);
    setFailed(undefined);
    let picked: string | null;
    try {
      picked = (
        await api.pickPath({
          kind: 'folder',
          title: t(CommonKey.pathsPickXPlane),
          initial: blank(xplane) ?? paths?.xplaneInUse ?? null,
        })
      ).path;
    } catch {
      setFailed(CommonKey.pathsPickFailed);
      setBusy(false);
      return;
    }
    setBusy(false);
    if (picked !== null) await saveXPlane(picked);
  };

  /** Shows the Windows dialog, then keeps what was picked. */
  const pick = async (field: 'logbook' | 'profiles', kind: 'file' | 'folder', title: CommonKey) => {
    setBusy(true);
    setFailed(undefined);
    let picked: string | null;
    try {
      const current = field === 'logbook' ? logbook : profiles;
      picked = (
        await api.pickPath({
          kind,
          title: t(title),
          initial: blank(current) ?? (field === 'logbook' ? (paths?.logbookRead ?? null) : null),
          ...(kind === 'file' ? { filter: t(CommonKey.pathsLogbookFilter) } : {}),
        })
      ).path;
    } catch {
      setFailed(CommonKey.pathsPickFailed);
      setBusy(false);
      return;
    }
    setBusy(false);
    if (picked === null) return;
    await save(field === 'logbook' ? { logbook: picked, profiles } : { logbook, profiles: picked });
  };

  if (paths === undefined) return null;
  const changed =
    logbook.trim() !== (paths.logbook ?? '') || profiles.trim() !== (paths.aircraftProfiles ?? '');
  return (
    <>
      <h2>{t(CommonKey.pathsTitle)}</h2>
      <form
        className="settings-paths"
        onSubmit={(event) => {
          event.preventDefault();
          void save({ logbook, profiles });
        }}
      >
        <label htmlFor="settings-xplane">{t(CommonKey.pathsXPlane)}</label>
        <div className="path-row">
          <input
            id="settings-xplane"
            type="text"
            spellCheck={false}
            placeholder={paths.xplane === null ? (paths.xplaneInUse ?? '') : ''}
            value={xplane}
            onChange={(event) => setXPlane(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== 'Enter') return;
              event.preventDefault();
              void saveXPlane(xplane);
            }}
          />
          <button type="button" disabled={busy} onClick={() => void pickXPlane()}>
            {t(CommonKey.pathsPickFolder)}
          </button>
          {xplane.trim() !== (paths.xplane ?? '') && (
            <button
              type="button"
              className="primary"
              disabled={busy}
              onClick={() => void saveXPlane(xplane)}
            >
              {t(CommonKey.pathsSave)}
            </button>
          )}
        </div>
        {paths.xplaneInUse === null ? (
          <p className="warning-text">{t(CommonKey.pathsXPlaneMissingHint)}</p>
        ) : (
          <p className="muted small">
            {t(paths.xplane === null ? CommonKey.pathsXPlaneHint : CommonKey.pathsXPlaneChosenHint)}
          </p>
        )}
        <label htmlFor="settings-logbook">{t(CommonKey.pathsLogbook)}</label>
        <div className="path-row">
          <input
            id="settings-logbook"
            type="text"
            spellCheck={false}
            placeholder={paths.logbook === null ? (paths.logbookRead ?? '') : ''}
            value={logbook}
            onChange={(event) => setLogbook(event.target.value)}
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => void pick('logbook', 'file', CommonKey.pathsPickLogbook)}
          >
            {t(CommonKey.pathsPickFile)}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void pick('logbook', 'folder', CommonKey.pathsPickLogbook)}
          >
            {t(CommonKey.pathsPickFolder)}
          </button>
          {paths.logbook !== null && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void save({ logbook: '', profiles })}
            >
              {t(CommonKey.pathsDefault)}
            </button>
          )}
        </div>
        <p className="muted small">{t(CommonKey.pathsLogbookHint)}</p>
        <p className="muted">
          {paths.logbookRead === null
            ? t(CommonKey.pathsLogbookNone)
            : t(CommonKey.pathsLogbookReading, {
                path: paths.logbookRead,
                count: paths.logbookFiles,
              })}
        </p>
        <label htmlFor="settings-profiles">{t(CommonKey.pathsProfiles)}</label>
        <div className="path-row">
          <input
            id="settings-profiles"
            type="text"
            spellCheck={false}
            value={profiles}
            onChange={(event) => setProfiles(event.target.value)}
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => void pick('profiles', 'folder', CommonKey.pathsPickProfiles)}
          >
            {t(CommonKey.pathsPickFolder)}
          </button>
        </div>
        <p className="muted small">{t(CommonKey.pathsProfilesHint)}</p>
        {paths.aircraftProfiles !== null && !paths.aircraftProfilesFound && (
          <p className="warning-text">{t(CommonKey.pathsProfilesMissing)}</p>
        )}
        {changed && (
          <button type="submit" className="primary" disabled={busy}>
            {t(CommonKey.pathsSave)}
          </button>
        )}
        {failed !== undefined && <p className="error">{t(failed)}</p>}
      </form>
    </>
  );
}

/** Keys of outside data sources; the page never sees a saved key again. */
function SourcesSettings() {
  const { t } = useTranslation();
  const [sources, setSources] = useState<SourceSettings>();
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    api.sourceSettings().then(setSources, () => undefined);
  }, []);

  const save = async (next: string | null) => {
    setBusy(true);
    setFailed(false);
    try {
      setSources(await api.setOpenAipKey(next));
      setKey('');
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  if (sources === undefined) return null;
  return (
    <>
      <h3>{t(CommonKey.sourcesTitle)}</h3>
      <form
        className="source-key"
        onSubmit={(event) => {
          event.preventDefault();
          if (key.trim() !== '') void save(key.trim());
        }}
      >
        <label>
          <span>{t(CommonKey.sourcesOpenAip)}</span>
          <input
            type="password"
            autoComplete="off"
            spellCheck={false}
            value={key}
            onChange={(event) => setKey(event.target.value)}
          />
        </label>
        <button type="submit" className="primary" disabled={busy || key.trim() === ''}>
          {t(CommonKey.sourcesSaveKey)}
        </button>
        {sources.openAipKey && (
          <button type="button" disabled={busy} onClick={() => void save(null)}>
            {t(CommonKey.sourcesRemoveKey)}
          </button>
        )}
      </form>
      <p className={failed ? 'error' : 'muted'}>
        {failed
          ? t(CommonKey.sourcesFailed)
          : t(sources.openAipKey ? CommonKey.sourcesOpenAipSet : CommonKey.sourcesOpenAipNone)}
      </p>
      <p className="muted small">{t(CommonKey.sourcesOpenAipHint)}</p>
    </>
  );
}
