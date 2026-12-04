/** The airport database's status, kept current from the server's events. */
import { useEffect, useState } from 'react';
import { ServerEvent, type AirportDatabaseStatus } from '@xtour/core';
import { api } from './api-client';

export function useAirportDatabase(
  events: EventSource | undefined,
): AirportDatabaseStatus | undefined {
  const [status, setStatus] = useState<AirportDatabaseStatus>();
  useEffect(() => {
    void api.airportDatabase().then(setStatus);
    if (events === undefined) return undefined;
    const listener = (event: MessageEvent<string>) =>
      setStatus(JSON.parse(event.data) as AirportDatabaseStatus);
    // The server greets every (re)connection, e.g. after the application
    // restarted while this page stayed open: read the status again.
    const reconnected = () => void api.airportDatabase().then(setStatus);
    events.addEventListener(ServerEvent.airportDatabase, listener);
    events.addEventListener(ServerEvent.hello, reconnected);
    return () => {
      events.removeEventListener(ServerEvent.airportDatabase, listener);
      events.removeEventListener(ServerEvent.hello, reconnected);
    };
  }, [events]);
  return status;
}
