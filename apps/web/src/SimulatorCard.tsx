/**
 * The state of the X-Plane link: whether X-Plane was found, whether the
 * companion plugin is installed, whether it is connected, and the latest
 * position it reported. Updates arrive over the server's event stream.
 */
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ApiPath,
  CommonKey,
  ServerEvent,
  metersPerSecondToKnots,
  metersToFeet,
  type XPlaneLinkStatus,
} from '@xtour/core';

const CoordinateDecimals = 4;
const XPlaneVersionMajorDivisor = 1000;
const XPlaneVersionMinorDivisor = 100;
const XPlaneVersionPatchDivisor = 10;

/**
 * XPLMGetVersions packs major·1000 + minor·100 + patch·10 + release:
 * 12441 is 12.4.4 release 1 (seen in X-Plane 12.4.4), 11550 is 11.55.
 */
function formatXPlaneVersion(version: number): string {
  const major = Math.floor(version / XPlaneVersionMajorDivisor);
  const minor = Math.floor((version % XPlaneVersionMajorDivisor) / XPlaneVersionMinorDivisor);
  const patch = Math.floor((version % XPlaneVersionMinorDivisor) / XPlaneVersionPatchDivisor);
  return `${major}.${minor}.${patch}`;
}

export function SimulatorCard({ events }: { events: EventSource | undefined }) {
  const { t } = useTranslation();
  const [status, setStatus] = useState<XPlaneLinkStatus>();

  useEffect(() => {
    void fetch(ApiPath.xplaneStatus)
      .then(async (response) => (await response.json()) as XPlaneLinkStatus)
      .then(setStatus);
    if (events === undefined) return undefined;
    const listener = (event: MessageEvent<string>) =>
      setStatus(JSON.parse(event.data) as XPlaneLinkStatus);
    events.addEventListener(ServerEvent.xplaneStatus, listener);
    return () => events.removeEventListener(ServerEvent.xplaneStatus, listener);
  }, [events]);

  if (status === undefined) return null;
  const telemetry = status.lastTelemetry;

  return (
    <section className="card">
      <h2>{t(CommonKey.xplaneTitle)}</h2>
      {status.installationPath === null && <p>{t(CommonKey.xplaneNotFound)}</p>}
      {status.installationPath !== null && !status.pluginInstalled && (
        <p>{t(CommonKey.xplanePluginNotInstalled, { path: status.installationPath })}</p>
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
    </section>
  );
}
