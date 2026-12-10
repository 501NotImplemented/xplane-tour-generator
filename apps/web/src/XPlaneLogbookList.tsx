/**
 * X-Plane's own logbook in the Logbook section: every line as X-Plane
 * wrote it, newest first, a page at a time. Read-only: X-Plane owns it.
 */
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CommonKey, type LogbookEntry } from '@xtour/core';
import { api } from './api-client';

/** Lines shown at first, and added by each "Show more". */
const PageSize = 50;
const HoursDigits = 1;

export function XPlaneLogbookList({ revision }: { readonly revision?: string | undefined }) {
  const { t } = useTranslation();
  const [entries, setEntries] = useState<readonly LogbookEntry[]>();
  const [shown, setShown] = useState(PageSize);

  useEffect(() => {
    api.pilotLogbook().then(
      (answer) => setEntries(answer.entries),
      () => setEntries([]),
    );
  }, [revision]);

  if (entries === undefined) return null;
  return (
    <section className="card xplane-logbook">
      <h2>{t(CommonKey.logbookXplaneTitle)}</h2>
      {entries.length === 0 ? (
        <p className="muted">{t(CommonKey.logbookXplaneNone)}</p>
      ) : (
        <p className="muted small">{t(CommonKey.logbookXplaneCount, { count: entries.length })}</p>
      )}
      <table className="logbook-table">
        <tbody>
          {entries.slice(0, shown).map((entry) => (
            <tr key={`${entry.line}-${entry.date}-${entry.from}`}>
              <td className="muted">{entry.date}</td>
              <td>
                <code>
                  {entry.from} → {entry.to}
                </code>
              </td>
              <td>
                {t(CommonKey.logbookXplaneHours, { hours: entry.hours.toFixed(HoursDigits) })}
              </td>
              <td className="muted">
                {t(CommonKey.logbookXplaneLandings, { count: entry.landings })}
              </td>
              <td className="muted">
                {[entry.aircraftType, entry.tailNumber].filter((part) => part !== '').join(' ')}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {entries.length > shown && (
        <p>
          <button type="button" onClick={() => setShown((count) => count + PageSize)}>
            {t(CommonKey.logbookXplaneMore, {
              count: Math.min(PageSize, entries.length - shown),
            })}
          </button>
        </p>
      )}
    </section>
  );
}
