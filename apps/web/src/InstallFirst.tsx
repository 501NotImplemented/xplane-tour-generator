/**
 * The scenery to install before a route is flown: airports whose pack is
 * only downloaded, each with the pack and its file. Asked of the server by
 * ident, so an old tour says it too, and stops saying it once the scenery
 * is installed.
 */
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CommonKey, type SceneryToInstall } from '@xtour/core';
import { api } from './api-client';
import { useSceneryFolders } from './scenery-folders';
import { packsText } from './scenery-folders-view';

export function InstallFirst({ idents }: { readonly idents: readonly string[] }) {
  const { t } = useTranslation();
  const { status, version } = useSceneryFolders();
  const [waiting, setWaiting] = useState<readonly SceneryToInstall[]>([]);
  const asked = [...new Set(idents)].join(',');
  const none = (status?.folders.length ?? 0) === 0 || asked === '';
  useEffect(() => {
    if (none) {
      setWaiting([]);
      return undefined;
    }
    let live = true;
    api.sceneryToInstall(asked.split(',')).then(
      (found) => live && setWaiting(found),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [none, asked, version]);

  if (waiting.length === 0) return null;
  return (
    <details className="tour-warnings install-first">
      <summary className="warning-text">
        {t(CommonKey.foldersInstallFirst, {
          idents: waiting.map((airport) => airport.ident).join(', '),
        })}
      </summary>
      <ul>
        {waiting.map((airport) => (
          <li key={airport.ident}>
            <code>{airport.ident}</code> {airport.name} · {packsText(airport.packs, t)}
            {!airport.inXPlane && (
              <span className="warning-text"> · {t(CommonKey.airportsNotInXPlane)}</span>
            )}
            {airport.packs.map((pack) => (
              <div key={`${pack.file}|${pack.packName}`} className="muted small path">
                {pack.file}
              </div>
            ))}
          </li>
        ))}
      </ul>
    </details>
  );
}
