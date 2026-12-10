/**
 * The author's cover image (Tour Editor, Phase 3): shown at the top of the
 * tour view in place of the Wikimedia photo, and on the booklet cover;
 * chosen, credited and removed in a folded editor.
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CommonKey, CoverFormat, CoverMediaType, type Tour, type TourCover } from '@xtour/core';
import { coverUrl } from './api-client';
import { PosterMaker } from './poster/TourPoster';

export function CoverView({ tourId, cover }: { tourId: string; cover: TourCover }) {
  const { t } = useTranslation();
  return (
    <figure className="tour-picture">
      <img src={coverUrl(tourId, cover.version)} alt="" />
      <figcaption className="muted">
        {cover.credit === '' ? t(CommonKey.coverByAuthor) : cover.credit}
      </figcaption>
    </figure>
  );
}

export function CoverEditor({
  tour,
  busy,
  onChoose,
  onCredit,
  onRemove,
}: {
  tour: Tour;
  busy: boolean;
  onChoose: (file: File) => Promise<void>;
  onCredit: (credit: string) => Promise<void>;
  onRemove: () => Promise<void>;
}) {
  const { t } = useTranslation();
  const [credit, setCredit] = useState(tour.cover?.credit ?? '');
  const [error, setError] = useState<string>();
  // The poster loads outlines and flags: only once the editor is opened.
  const [opened, setOpened] = useState(false);

  return (
    <details className="briefing-editor" onToggle={(event) => setOpened(event.currentTarget.open)}>
      <summary>{t(CommonKey.coverEdit)}</summary>
      <div className="rules-form">
        <label className="wide">
          <span>{t(CommonKey.coverChoose)}</span>
          <input
            type="file"
            accept={Object.values(CoverMediaType).join(',')}
            disabled={busy}
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file === undefined) return;
              if (file.size > CoverFormat.maxBytes) {
                setError(
                  t(CommonKey.coverTooLarge, {
                    megabytes: CoverFormat.maxMegabytes,
                  }),
                );
                return;
              }
              setError(undefined);
              void onChoose(file);
            }}
          />
          <small className="muted">{t(CommonKey.coverHint)}</small>
        </label>
        {error !== undefined && <p className="wide error">{error}</p>}
        {opened && <PosterMaker tour={tour} busy={busy} onChoose={onChoose} />}
        {tour.cover && (
          <>
            <label className="wide">
              <span>{t(CommonKey.coverCredit)}</span>
              <input
                value={credit}
                maxLength={CoverFormat.maxCreditLength}
                placeholder={t(CommonKey.coverCreditHint)}
                onChange={(event) => setCredit(event.target.value)}
              />
            </label>
            <p className="wide">
              <button type="button" disabled={busy} onClick={() => void onCredit(credit)}>
                {t(CommonKey.coverSaveCredit)}
              </button>{' '}
              <button type="button" disabled={busy} onClick={() => void onRemove()}>
                {t(CommonKey.coverRemove)}
              </button>
            </p>
          </>
        )}
      </div>
    </details>
  );
}
