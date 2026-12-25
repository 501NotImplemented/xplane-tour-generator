/**
 * The scenery folders (downloaded packs, not installed) for every page that
 * shows an airport or plans a route: their status, kept current from the
 * server's events, and `version`, which changes when a scan changed what
 * the airport database says.
 */
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { ServerEvent, type SceneryFoldersStatus } from '@xtour/core';
import { api } from './api-client';
import { foldersVersion } from './scenery-folders-view';

export interface SceneryFolders {
  readonly status: SceneryFoldersStatus | undefined;
  readonly setStatus: (status: SceneryFoldersStatus) => void;
  readonly version: string;
}

const SceneryFoldersContext = createContext<SceneryFolders>({
  status: undefined,
  setStatus: () => undefined,
  version: '',
});

export const SceneryFoldersProvider = ({
  value,
  children,
}: {
  readonly value: SceneryFolders;
  readonly children: ReactNode;
}) => <SceneryFoldersContext.Provider value={value}>{children}</SceneryFoldersContext.Provider>;

export function useSceneryFolders(): SceneryFolders {
  return useContext(SceneryFoldersContext);
}

/** For the application window, which hands the result to the provider. */
export function useSceneryFoldersStatus(events: EventSource | undefined): SceneryFolders {
  const [status, setStatus] = useState<SceneryFoldersStatus>();
  useEffect(() => {
    const read = () =>
      void api.sceneryFolders().then(setStatus, () => undefined /* the page's banner says it */);
    read();
    if (events === undefined) return undefined;
    const listener = (event: MessageEvent<string>) => {
      const { scanning } = JSON.parse(event.data) as Pick<SceneryFoldersStatus, 'scanning'>;
      setStatus((current) => (current === undefined ? current : { ...current, scanning }));
      // A folder was read or forgotten, or the next one begins: the lists changed.
      if (scanning === null || scanning.total === 0) read();
    };
    events.addEventListener(ServerEvent.sceneryFolders, listener);
    events.addEventListener(ServerEvent.hello, read);
    return () => {
      events.removeEventListener(ServerEvent.sceneryFolders, listener);
      events.removeEventListener(ServerEvent.hello, read);
    };
  }, [events]);
  const version = foldersVersion(status);
  return useMemo(() => ({ status, setStatus, version }), [status, version]);
}
