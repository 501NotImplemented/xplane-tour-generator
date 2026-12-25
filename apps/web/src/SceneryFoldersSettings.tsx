/**
 * Settings: the folders of scenery that is downloaded, not installed. The
 * pilot chooses a folder, sees which airports were found and in which packs,
 * and which files could not be read; reading again and taking a folder off
 * the list never touch its files.
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  CommonKey,
  SceneryFolderState,
  type SceneryFolderReport,
  type SceneryFoldersStatus,
} from '@xtour/core';
import { api } from './api-client';
import { errorText } from './error-text';
import { useSceneryFolders } from './scenery-folders';
import { FileProblemKeys, fileInFolder, packsText } from './scenery-folders-view';

export function SceneryFoldersSettings() {
  const { t } = useTranslation();
  const { status, setStatus } = useSceneryFolders();
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string>();

  const run = async (work: () => Promise<SceneryFoldersStatus | undefined>): Promise<boolean> => {
    setBusy(true);
    setFailed(undefined);
    try {
      const next = await work();
      if (next !== undefined) setStatus(next);
      return next !== undefined;
    } catch (failure) {
      setFailed(errorText(failure, t));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const add = async (): Promise<void> => {
    if (await run(() => api.addSceneryFolder(typed.trim()))) setTyped('');
  };

  const pick = (): Promise<boolean> =>
    run(async () => {
      let picked: string | null;
      try {
        picked = (
          await api.pickPath({
            kind: 'folder',
            title: t(CommonKey.foldersPath),
            initial: typed.trim() || (status?.folders[0]?.path ?? null),
          })
        ).path;
      } catch {
        setFailed(t(CommonKey.pathsPickFailed));
        return undefined;
      }
      return picked === null ? undefined : api.addSceneryFolder(picked);
    });

  if (status === undefined) return null;
  return (
    <section className="scenery-folders settings-paths">
      <h2>{t(CommonKey.foldersTitle)}</h2>
      <p className="muted small">{t(CommonKey.foldersHint)}</p>
      <form
        className="path-row"
        onSubmit={(event) => {
          event.preventDefault();
          if (typed.trim() !== '') void add();
        }}
      >
        <input
          type="text"
          spellCheck={false}
          aria-label={t(CommonKey.foldersPath)}
          placeholder={t(CommonKey.foldersPath)}
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
        />
        <button type="button" disabled={busy} onClick={() => void pick()}>
          {t(CommonKey.pathsPickFolder)}
        </button>
        {typed.trim() !== '' && (
          <button type="submit" className="primary" disabled={busy}>
            {t(CommonKey.foldersAdd)}
          </button>
        )}
      </form>
      {failed !== undefined && (
        <p className="error" role="alert">
          {failed}
        </p>
      )}
      {status.folders.map((folder) => (
        <Folder
          key={folder.path}
          folder={folder}
          scanning={status.scanning?.path === folder.path ? status.scanning : null}
          busy={busy}
          onScan={() => void run(() => api.scanSceneryFolder(folder.path))}
          onRemove={() => void run(() => api.removeSceneryFolder(folder.path))}
        />
      ))}
    </section>
  );
}

function Folder({
  folder,
  scanning,
  busy,
  onScan,
  onRemove,
}: {
  folder: SceneryFolderReport;
  scanning: SceneryFoldersStatus['scanning'];
  busy: boolean;
  onScan: () => void;
  onRemove: () => void;
}) {
  const { t, i18n } = useTranslation();
  return (
    <div className="scenery-folder">
      <h3 className="path">{folder.path}</h3>
      {folder.state === SceneryFolderState.missing && (
        <p className="warning-text">{t(CommonKey.foldersMissing)}</p>
      )}
      {scanning !== null ? (
        <p role="status">
          {scanning.total === 0
            ? t(CommonKey.foldersStarting)
            : t(CommonKey.foldersReading, { done: scanning.done, total: scanning.total })}
        </p>
      ) : (
        folder.scannedAt === null &&
        folder.state !== SceneryFolderState.missing && (
          <p className="muted">{t(CommonKey.foldersNotScanned)}</p>
        )
      )}
      {folder.scannedAt !== null && (
        <p className="muted">
          {t(CommonKey.foldersFound, {
            airports: folder.airports.length,
            files: folder.files,
            date: new Date(folder.scannedAt).toLocaleString(i18n.language, {
              dateStyle: 'medium',
              timeStyle: 'short',
            }),
          })}
        </p>
      )}
      {folder.airports.length > 0 && (
        <details>
          <summary>{t(CommonKey.foldersAirports, { total: folder.airports.length })}</summary>
          <ul className="folder-files">
            {folder.airports.map((airport) => (
              <li key={airport.ident}>
                <code>{airport.ident}</code> {airport.name}
                <span
                  className="muted small"
                  title={airport.packs
                    .map((pack) => fileInFolder(folder.path, pack.file))
                    .join('\n')}
                >
                  {' · '}
                  {packsText(airport.packs, t)}
                </span>
                {airport.installed ? (
                  <span className="installed small"> · {t(CommonKey.foldersInstalled)}</span>
                ) : (
                  !airport.inXPlane && (
                    <span className="warning-text small">
                      {' '}
                      · {t(CommonKey.airportsNotInXPlane)}
                    </span>
                  )
                )}
              </li>
            ))}
          </ul>
        </details>
      )}
      {folder.problems.length > 0 && (
        <details>
          <summary className="warning-text">
            {t(CommonKey.foldersProblems, { total: folder.problems.length })}
          </summary>
          <ul className="folder-files">
            {folder.problems.map(({ file, problem }) => (
              <li key={file}>
                {fileInFolder(folder.path, file)}
                <span className="muted small"> · {t(FileProblemKeys[problem])}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
      {folder.withoutAirports.length > 0 && (
        <details>
          <summary>
            {t(CommonKey.foldersWithoutAirports, { total: folder.withoutAirports.length })}
          </summary>
          <ul className="folder-files">
            {folder.withoutAirports.map((file) => (
              <li key={file}>{fileInFolder(folder.path, file)}</li>
            ))}
          </ul>
        </details>
      )}
      <p>
        <button
          type="button"
          disabled={busy || scanning !== null || folder.state === SceneryFolderState.missing}
          onClick={onScan}
        >
          {t(CommonKey.foldersScan)}
        </button>{' '}
        <button type="button" disabled={busy} onClick={onRemove}>
          {t(CommonKey.foldersRemove)}
        </button>
      </p>
    </div>
  );
}
