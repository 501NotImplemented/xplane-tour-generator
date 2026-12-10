/** The Overview / Edit tabs at the top of an open tour. */
import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { CommonKey } from '@xtour/core';
import { TourPage, TourPages, tourPageAfterKey } from './tour-page';

const PageKeys: Readonly<Record<TourPage, CommonKey>> = {
  [TourPage.info]: CommonKey.toursPageInfo,
  [TourPage.edit]: CommonKey.toursPageEdit,
};

export function tourPagePanelId(tourId: string): string {
  return `tour-page-${tourId}`;
}

export function TourPageTabs({
  tourId,
  page,
  onPage,
}: {
  readonly tourId: string;
  readonly page: TourPage;
  readonly onPage: (page: TourPage) => void;
}) {
  const { t } = useTranslation();
  const tabs = useRef<HTMLDivElement>(null);
  return (
    <div
      className="segmented tour-pages"
      role="tablist"
      aria-label={t(CommonKey.toursPages)}
      ref={tabs}
      onKeyDown={(event) => {
        const next = tourPageAfterKey(page, event.key);
        if (next === undefined) return;
        event.preventDefault();
        onPage(next);
        tabs.current?.querySelector<HTMLButtonElement>(`[data-page="${next}"]`)?.focus();
      }}
    >
      {TourPages.map((id) => (
        <button
          key={id}
          type="button"
          role="tab"
          data-page={id}
          aria-selected={id === page}
          aria-controls={tourPagePanelId(tourId)}
          tabIndex={id === page ? 0 : -1}
          onClick={() => onPage(id)}
        >
          {t(PageKeys[id])}
        </button>
      ))}
    </div>
  );
}
