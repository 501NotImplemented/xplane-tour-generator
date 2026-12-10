/**
 * The logbook: the flights flown, and the statistics worked out from them,
 * as two pages of one section.
 */
import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { CommonKey } from '@xtour/core';
import { LogbookView } from './shell.constants';

const Views: readonly LogbookView[] = [LogbookView.flights, LogbookView.statistics];
const ViewKeys: Readonly<Record<LogbookView, CommonKey>> = {
  [LogbookView.flights]: CommonKey.logbookFlights,
  [LogbookView.statistics]: CommonKey.shellStatistics,
};
export const LogbookPanelId = 'logbook-page';

export function LogbookTabs({
  view,
  onView,
}: {
  readonly view: LogbookView;
  readonly onView: (view: LogbookView) => void;
}) {
  const { t } = useTranslation();
  const tabs = useRef<HTMLDivElement>(null);
  return (
    <div
      className="segmented logbook-views"
      role="tablist"
      aria-label={t(CommonKey.logbookViews)}
      ref={tabs}
      onKeyDown={(event) => {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
        event.preventDefault();
        const next = view === LogbookView.flights ? LogbookView.statistics : LogbookView.flights;
        onView(next);
        tabs.current?.querySelector<HTMLButtonElement>(`[data-view="${next}"]`)?.focus();
      }}
    >
      {Views.map((id) => (
        <button
          key={id}
          type="button"
          role="tab"
          data-view={id}
          aria-selected={id === view}
          aria-controls={LogbookPanelId}
          tabIndex={id === view ? 0 : -1}
          onClick={() => onView(id)}
        >
          {t(ViewKeys[id])}
        </button>
      ))}
    </div>
  );
}
