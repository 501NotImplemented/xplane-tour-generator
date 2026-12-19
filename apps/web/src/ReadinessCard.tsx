/**
 * What the app needs before the first tour, at the top of Settings: X-Plane
 * found, the plugin installed, the airport database read; then the
 * optional openAIP key and tour catalog. The card is gone when the needed
 * steps are done and the optional ones are done or hidden.
 */
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, Circle, LoaderCircle } from 'lucide-react';
import {
  AirportDatabaseState,
  CommonKey,
  type AirportDatabaseStatus,
  type XPlaneLinkStatus,
} from '@xtour/core';
import { api } from './api-client';
import { useConfirm } from './ConfirmDialog';
import { errorText } from './error-text';
import { useXPlaneFolder } from './useXPlaneFolder';

const HiddenKey = 'xtour.ready.optionalHidden';

/** Where a step's action takes the pilot. */
export const ReadyPlace = {
  general: 'general',
  catalog: 'catalog',
  airports: 'airports',
} as const;
export type ReadyPlace = (typeof ReadyPlace)[keyof typeof ReadyPlace];

const StepState = { done: 'done', working: 'working', todo: 'todo' } as const;
type StepState = (typeof StepState)[keyof typeof StepState];

function StepIcon({ state }: { readonly state: StepState }) {
  if (state === StepState.done) return <Check aria-hidden="true" className="ready-done" />;
  if (state === StepState.working)
    return <LoaderCircle aria-hidden="true" className="spin ready-working" />;
  return <Circle aria-hidden="true" className="ready-todo" />;
}

export function ReadinessCard({
  xplane,
  airports,
  onXPlane,
  onGo,
  revision,
  settingsBackup = null,
}: {
  readonly xplane: XPlaneLinkStatus | undefined;
  readonly airports: AirportDatabaseStatus | undefined;
  readonly onXPlane: (status: XPlaneLinkStatus) => void;
  readonly onGo: (place: ReadyPlace) => void;
  /** Changes when settings may have changed elsewhere: they are read again. */
  readonly revision?: unknown;
  /** The copy of a settings file that could not be read: the settings started over. */
  readonly settingsBackup?: string | null;
}) {
  const { t, i18n } = useTranslation();
  const confirm = useConfirm();
  const [openAip, setOpenAip] = useState<boolean>();
  const [catalogs, setCatalogs] = useState<number>();
  const [hidden, setHidden] = useState(() => globalThis.localStorage?.getItem(HiddenKey) === '1');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const folderPicker = useXPlaneFolder();

  useEffect(() => {
    void api
      .sourceSettings()
      .then((settings) => setOpenAip(settings.openAipKey))
      .catch(() => undefined);
    void api
      .catalogSettings()
      .then((settings) => setCatalogs(settings.urls.length))
      .catch(() => undefined);
  }, [revision]);

  if (xplane === undefined || airports === undefined) return null;

  const folder = xplane.installationPath !== null;
  const plugin = xplane.pluginInstalled;
  const database = airports.state === AirportDatabaseState.ready;
  const optionalDone = openAip === true && (catalogs ?? 0) > 0;
  const needed = folder && plugin && database;
  if (needed && (optionalDone || hidden) && settingsBackup === null) return null;

  const install = async (): Promise<void> => {
    if (xplane.installationPath === null) return;
    const confirmed = await confirm({
      message: t(CommonKey.xplaneInstallConfirm, { path: xplane.installationPath }),
      action: t(CommonKey.xplaneInstall),
    });
    if (!confirmed) return;
    setBusy(true);
    setError(undefined);
    try {
      onXPlane(await api.installPlugin());
    } catch (failure) {
      setError(errorText(failure, t));
    } finally {
      setBusy(false);
    }
  };

  const airportsText = (): string => {
    if (database)
      return t(CommonKey.readyAirports, {
        count: airports.airportCount.toLocaleString(i18n.language),
      });
    if (airports.state === AirportDatabaseState.importing)
      return airports.progress === null
        ? t(CommonKey.readyAirportsReading, { done: 0, total: '…' })
        : t(CommonKey.readyAirportsReading, airports.progress);
    if (airports.state === AirportDatabaseState.failed) return t(CommonKey.readyAirportsFailed);
    return t(CommonKey.readyAirportsWaiting);
  };

  return (
    <section className="card readiness" aria-labelledby="readiness-title">
      <h2 id="readiness-title">{t(CommonKey.readyTitle)}</h2>
      {settingsBackup !== null && (
        <p className="error" role="alert">
          {t(CommonKey.readySettingsReset, { file: settingsBackup })}
        </p>
      )}
      {!needed && <p className="muted">{t(CommonKey.readyIntro)}</p>}
      <ol className="ready-steps">
        <li>
          <StepIcon state={folder ? StepState.done : StepState.todo} />
          <span>{t(folder ? CommonKey.readyXPlane : CommonKey.readyXPlaneMissing)}</span>
          {!folder && (
            <button
              type="button"
              className="primary"
              disabled={folderPicker.busy}
              onClick={() => void folderPicker.pick()}
            >
              {t(CommonKey.readyXPlaneAction)}
            </button>
          )}
        </li>
        <li>
          <StepIcon state={plugin ? StepState.done : busy ? StepState.working : StepState.todo} />
          <span>{t(plugin ? CommonKey.readyPlugin : CommonKey.readyPluginMissing)}</span>
          {folder && !plugin && xplane.plugin.bundledVersion !== null && (
            <button
              type="button"
              className="primary"
              disabled={busy}
              onClick={() => void install()}
            >
              {t(CommonKey.xplaneInstall)}
            </button>
          )}
        </li>
        <li>
          <StepIcon
            state={
              database
                ? StepState.done
                : airports.state === AirportDatabaseState.importing
                  ? StepState.working
                  : StepState.todo
            }
          />
          <span>{airportsText()}</span>
          {airports.state === AirportDatabaseState.failed && (
            <button type="button" onClick={() => onGo(ReadyPlace.airports)}>
              {t(CommonKey.readyAirportsAction)}
            </button>
          )}
        </li>
      </ol>
      {(error ?? folderPicker.error) !== undefined && (
        <p className="error">{error ?? folderPicker.error}</p>
      )}
      {!optionalDone && (
        <>
          <h3 className="ready-optional">{t(CommonKey.readyOptional)}</h3>
          <ol className="ready-steps">
            {openAip === false && (
              <li>
                <StepIcon state={StepState.todo} />
                <span>{t(CommonKey.readyOpenAip)}</span>
                <button type="button" onClick={() => onGo(ReadyPlace.general)}>
                  {t(CommonKey.readyOpenAipAction)}
                </button>
              </li>
            )}
            {catalogs === 0 && (
              <li>
                <StepIcon state={StepState.todo} />
                <span>{t(CommonKey.readyCatalog)}</span>
                <button type="button" onClick={() => onGo(ReadyPlace.catalog)}>
                  {t(CommonKey.readyCatalogAction)}
                </button>
              </li>
            )}
          </ol>
          {needed && (
            <p className="card-actions">
              <button
                type="button"
                className="link"
                onClick={() => {
                  localStorage.setItem(HiddenKey, '1');
                  setHidden(true);
                }}
              >
                {t(CommonKey.readyHide)}
              </button>
            </p>
          )}
        </>
      )}
    </section>
  );
}
