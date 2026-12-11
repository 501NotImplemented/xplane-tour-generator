/**
 * The second-screen companion in Settings (plan, section 22.1, item 2):
 * turn it on, see where the tablet opens it and the pairing code, make a
 * new code, forget the paired devices.
 */
import { CompanionQr, companionQrText } from './CompanionQr';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CommonKey, type CompanionStatus } from '@xtour/core';
import { api } from './api-client';

export function CompanionSettings() {
  const { t, i18n } = useTranslation();
  const [status, setStatus] = useState<CompanionStatus>();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.companion().then(setStatus, () => undefined);
  }, []);

  const run = async (action: () => Promise<CompanionStatus>) => {
    setBusy(true);
    try {
      setStatus(await action());
    } catch {
      // The status stays as it was; the next action reads it again.
    } finally {
      setBusy(false);
    }
  };

  if (status === undefined) return null;
  const until =
    status.code === null
      ? ''
      : new Date(status.code.expiresAt).toLocaleTimeString(i18n.language, {
          hour: '2-digit',
          minute: '2-digit',
        });
  return (
    <>
      <h3>{t(CommonKey.companionAppTitle)}</h3>
      <p className="muted small">{t(CommonKey.companionAppIntro)}</p>
      <label className="check">
        <input
          type="checkbox"
          checked={status.enabled}
          disabled={busy}
          onChange={(event) => {
            const enabled = event.target.checked;
            void run(() => api.setCompanionEnabled(enabled));
          }}
        />
        <span>{t(CommonKey.companionAppEnable)}</span>
      </label>
      {status.error !== null && <p className="error">{status.error}</p>}
      {status.running && (
        <>
          <p>{t(CommonKey.companionAppOpen, { urls: status.urls.join(', ') })}</p>
          {status.code !== null && (
            <p>
              <strong>
                {t(CommonKey.companionAppCode, { code: status.code.code, time: until })}
              </strong>
            </p>
          )}
          {status.urls.length > 0 && (
            <div className="companion-qrs">
              {status.urls.map((url) => (
                <figure key={url}>
                  <CompanionQr
                    text={companionQrText(url, status.code?.code ?? null)}
                    label={t(CommonKey.companionAppQr, { url })}
                  />
                  <figcaption className="muted small">{url}</figcaption>
                </figure>
              ))}
              <p className="muted small">{t(CommonKey.companionAppQrHint)}</p>
            </div>
          )}
          <p>{t(CommonKey.companionAppDevices, { count: status.devices })}</p>
          <p>
            <button type="button" disabled={busy} onClick={() => void run(api.newCompanionCode)}>
              {t(CommonKey.companionAppNewCode)}
            </button>{' '}
            <button
              type="button"
              disabled={busy || status.devices === 0}
              onClick={() => void run(api.forgetCompanionDevices)}
            >
              {t(CommonKey.companionAppForget)}
            </button>
          </p>
        </>
      )}
    </>
  );
}
