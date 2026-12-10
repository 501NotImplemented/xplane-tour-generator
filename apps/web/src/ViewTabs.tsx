/**
 * The pages of one section as tabs under the top bar's section: Planning's
 * modes, the pages of Tours, Logbook and Settings. Arrow keys move along
 * them, as in any tab list.
 */
import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import type { CommonKey } from '@xtour/core';

export function ViewTabs<View extends string>({
  views,
  labels,
  view,
  onView,
  label,
  panelId,
}: {
  readonly views: readonly View[];
  readonly labels: Readonly<Record<View, CommonKey>>;
  readonly view: View;
  readonly onView: (view: View) => void;
  /** The tab list's name, for screen readers. */
  readonly label: string;
  /** The page the tabs control. */
  readonly panelId: string;
}) {
  const { t } = useTranslation();
  const tabs = useRef<HTMLDivElement>(null);
  return (
    <div
      className="segmented view-tabs"
      role="tablist"
      aria-label={label}
      ref={tabs}
      onKeyDown={(event) => {
        const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
        if (step === 0) return;
        event.preventDefault();
        const next = views[(views.indexOf(view) + step + views.length) % views.length];
        if (next === undefined) return;
        onView(next);
        tabs.current?.querySelector<HTMLButtonElement>(`[data-view="${next}"]`)?.focus();
      }}
    >
      {views.map((id) => (
        <button
          key={id}
          type="button"
          role="tab"
          data-view={id}
          aria-selected={id === view}
          aria-controls={panelId}
          tabIndex={id === view ? 0 : -1}
          onClick={() => onView(id)}
        >
          {t(labels[id] as CommonKey)}
        </button>
      ))}
    </div>
  );
}
