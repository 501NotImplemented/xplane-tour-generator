/**
 * Notices when this page's session token no longer works: the application
 * restarted after the page opened (each start makes a new token), so the
 * server refuses changes with 403. The page cannot get the new token by
 * itself; the user reopens the window from the tray.
 */
import { useEffect, useState } from 'react';

const listeners = new Set<() => void>();
let expired = false;
let firstStartedAt: number | undefined;

export function isSessionExpired(): boolean {
  return expired;
}

export function markSessionExpired(): void {
  if (expired) return;
  expired = true;
  for (const listener of listeners) listener();
}

/** Called with the server start time of every `hello` event. */
export function noteServerStart(startedAt: number): void {
  firstStartedAt ??= startedAt;
  if (startedAt !== firstStartedAt) markSessionExpired();
}

export function useSessionExpired(): boolean {
  const [value, setValue] = useState(isSessionExpired);
  useEffect(() => {
    const listener = () => setValue(true);
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);
  return value;
}
