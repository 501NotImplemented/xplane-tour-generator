/**
 * The state of the X-Plane link: whether X-Plane was found, whether the
 * companion plugin is installed (and installing or updating it, after the
 * user confirms), whether it is connected, the aircraft, and the latest
 * position it reported. Updates arrive over the server's event stream.
 */
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  CommonKey,
  ServerEvent,
  metersPerSecondToKnots,
  metersToFeet,
  type RecorderStatus,
  type XPlaneLinkStatus,
} from '@xtour/core';
import { api } from './api-client';
import { useConfirm } from './ConfirmDialog';
import { currentFlightText, recorderText } from './flight-view';
import { aircraftLabel, formatXPlaneVersion } from './simulator-view';

const CoordinateDecimals = 4;

interface Message {
  readonly text: string;
  readonly error?: boolean;
}

export function SimulatorCard({
  events,
  onStatus,
  recorder,
  onRecorder,
}: {
  events: EventSource | undefined;
  /** Tells the rest of the page whether X-Plane is connected. */
  onStatus?: (status: XPlaneLinkStatus) => void;
  /** The flight recorder (M7). */
  recorder?: RecorderStatus | undefined;
  onRecorder?: (status: RecorderStatus) => void;
}) {
  const { t } = useTranslation();
  const [status, setStatus] = useState<XPlaneLinkStatus>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message>();
  const confirm = useConfirm();

  useEffect(() => {
    void api.xplaneStatus().then(setStatus);
    if (events === undefined) return undefined;
    const listener = (event: MessageEvent<string>) =>
      setStatus(JSON.parse(event.data) as XPlaneLinkStatus);
    events.addEventListener(ServerEvent.xplaneStatus, listener);
    return () => events.removeEventListener(ServerEvent.xplaneStatus, listener);
  }, [events]);

  useEffect(() => {
    if (status !== undefined) onStatus?.(status);
  }, [status, onStatus]);

  if (status === undefined) return null;
  const telemetry = status.lastTelemetry;
  const { plugin } = status;

  const install = async (): Promise<void> => {
    if (status.installationPath === null) return;
    const confirmed = await confirm({
      message: t(CommonKey.xplaneInstallConfirm, { path: status.installationPath }),
      action: plugin.updateAvailable ? t(CommonKey.xplaneUpdate) : t(CommonKey.xplaneInstall),
    });
    if (!confirmed) return;
    setBusy(true);
    setMessage(undefined);
    api
      .installPlugin()
      .then((next) => {
        setStatus(next);
        setMessage({
          text: t(CommonKey.xplaneInstalled, { version: next.plugin.installedVersion ?? '' }),
        });
      })
      .catch((failure: unknown) =>
        setMessage({
          text: failure instanceof Error ? failure.message : String(failure),
          error: true,
        }),
      )
      .finally(() => setBusy(false));
  };

  const canInstall = status.installationPath !== null && plugin.bundledVersion !== null;
  return (
    <section className="card">
      <h2>{t(CommonKey.xplaneTitle)}</h2>
      {status.installationPath === null && <p>{t(CommonKey.xplaneNotFound)}</p>}
      {status.installationPath !== null && !status.pluginInstalled && (
        <p>
          {t(CommonKey.xplanePluginNotInstalled, { path: status.installationPath })}{' '}
          {canInstall ? (
            <button type="button" disabled={busy} onClick={() => void install()}>
              {t(CommonKey.xplaneInstall)}
            </button>
          ) : (
            <span className="muted">{t(CommonKey.xplaneNoBundle)}</span>
          )}
        </p>
      )}
      {status.pluginInstalled && plugin.updateAvailable && (
        <p>
          {t(CommonKey.xplaneUpdateAvailable, {
            installed: plugin.installedVersion ?? t(CommonKey.xplaneVersionUnknown),
            bundled: plugin.bundledVersion,
          })}{' '}
          <button type="button" disabled={busy || !canInstall} onClick={() => void install()}>
            {t(CommonKey.xplaneUpdate)}
          </button>
        </p>
      )}
      {status.refusal !== null && !status.connected && (
        <p className="error">{t(CommonKey.xplaneRefused, { reason: status.refusal })}</p>
      )}
      {status.pluginInstalled && !status.connected && <p>{t(CommonKey.xplaneWaiting)}</p>}
      {status.connected && (
        <p>
          {t(CommonKey.xplaneConnected, {
            version: formatXPlaneVersion(status.xplaneVersion ?? 0),
            pluginVersion: status.pluginVersion,
          })}
        </p>
      )}
      {status.aircraft !== null && (
        <p>{t(CommonKey.xplaneAircraft, { aircraft: aircraftLabel(status.aircraft) })}</p>
      )}
      {telemetry && (
        <p className="muted">
          {t(CommonKey.xplanePosition, {
            latitude: (telemetry['latitude'] ?? 0).toFixed(CoordinateDecimals),
            longitude: (telemetry['longitude'] ?? 0).toFixed(CoordinateDecimals),
            altitudeFeet: Math.round(metersToFeet(telemetry['elevationMeters'] ?? 0)),
            groundSpeedKnots: Math.round(
              metersPerSecondToKnots(telemetry['groundSpeedMetersPerSecond'] ?? 0),
            ),
          })}
        </p>
      )}
      {recorder !== undefined && (
        <p>
          {recorderText(recorder, t)}{' '}
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setBusy(true);
              api
                .setRecording(!recorder.enabled)
                .then((next) => onRecorder?.(next))
                .catch((failure: unknown) =>
                  setMessage({
                    text: failure instanceof Error ? failure.message : String(failure),
                    error: true,
                  }),
                )
                .finally(() => setBusy(false));
            }}
          >
            {recorder.enabled ? t(CommonKey.recorderSwitchOff) : t(CommonKey.recorderSwitchOn)}
          </button>
        </p>
      )}
      {recorder !== undefined && currentFlightText(recorder, t) !== undefined && (
        <p className="muted">{currentFlightText(recorder, t)}</p>
      )}
      {message && <p className={message.error === true ? 'error' : 'muted'}>{message.text}</p>}
    </section>
  );
}
