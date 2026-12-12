/**
 * A look at a catalog tour before it is downloaded (Phase 4: "see
 * screenshots, briefing preview, and required scenery"): the server fetches
 * the package, checks it against the index and reads it without importing
 * it. Shown: the author's cover image, the briefing in the UI language, the
 * legs, the scenery the tour asks for (and whether the reader has it) and
 * the rules.
 */
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CommonKey, shownDescription } from '@xtour/core';
import { api, type CatalogPreview as Preview } from './api-client';
import { briefingTextIn } from './briefing-view';
import { errorText } from './error-text';
import { Markdown } from './MarkdownText';
import { RuleList } from './RuleList';
import { tourRuleLines } from './rule-text';
import { SceneryList } from './TourScenery';

export function CatalogPreview({ url, id }: { url: string; id: string }) {
  const { t, i18n } = useTranslation();
  const [preview, setPreview] = useState<Preview | { error: string }>();

  useEffect(() => {
    let live = true;
    api.catalogPreview(url, id).then(
      (found) => live && setPreview(found),
      (failure: unknown) => live && setPreview({ error: errorText(failure, t) }),
    );
    return () => {
      live = false;
    };
  }, [url, id, t]);

  if (preview === undefined) return <p className="muted">{t(CommonKey.catalogPreviewLoading)}</p>;
  if ('error' in preview) return <p className="error">{preview.error}</p>;
  const { tour, cover } = preview;
  const briefing = briefingTextIn(tour.briefings, i18n.language);
  return (
    <div className="catalog-preview">
      {cover !== null && (
        <figure className="tour-picture">
          <img src={cover.url} alt="" />
          <figcaption className="muted">
            {cover.credit === '' ? t(CommonKey.coverByAuthor) : cover.credit}
          </figcaption>
        </figure>
      )}
      {briefing !== undefined ? (
        <Markdown text={briefing} />
      ) : (
        tour.description !== '' && (
          <p className="tour-description">{shownDescription(tour.description)}</p>
        )
      )}
      <h4>{t(CommonKey.catalogPreviewLegs)}</h4>
      <ol className="catalog-preview-legs">
        {tour.legs.map((leg, index) => (
          <li key={index}>
            <code>{leg.from}</code> → <code>{leg.to}</code>{' '}
            <span className="muted small">
              {t(CommonKey.catalogPreviewLeg, { distance: Math.round(leg.distanceNm) })}
            </span>
          </li>
        ))}
      </ol>
      <SceneryList scenery={tour.scenery} />
      <RuleList
        lines={tourRuleLines(tour.rules, i18n.language)}
        heading={<h4>{t(CommonKey.rulesTitle)}</h4>}
      />
    </div>
  );
}
