/**
 * The scenery a tour recommends or requires: the list a pilot reads (in the
 * tour and in a catalog tour's preview), with whether their own X-Plane has
 * a custom scenery for each airport, and the author's editor.
 */
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CommonKey, TourLimit, type AirportDetail, type TourScenery } from '@xtour/core';
import { airportForFact } from './airport-fact';
import { useSceneryFolders } from './scenery-folders';
import { toInstallLines } from './scenery-folders-view';
import {
  EmptySceneryDraft,
  hasCustomScenery,
  sceneryDrafts,
  sceneryFromDrafts,
  type SceneryDraft,
} from './scenery-view';

/** Whether the reader has a custom scenery with the airport; nothing while it is looked up. */
function InstalledScenery({ ident }: { ident: string }) {
  const { t } = useTranslation();
  const [airport, setAirport] = useState<AirportDetail | null>();
  const { version } = useSceneryFolders();
  useEffect(() => {
    let live = true;
    void airportForFact(ident).then((found) => live && setAirport(found ?? null));
    return () => {
      live = false;
    };
  }, [ident, version]);
  if (airport === undefined) return null;
  const installed = hasCustomScenery(airport ?? undefined);
  const waiting = airport === null || installed ? [] : toInstallLines(airport, t);
  return (
    <span className={installed ? 'scenery-installed' : 'scenery-missing'}>
      {waiting[0] ??
        t(installed ? CommonKey.sceneryInstalled : CommonKey.sceneryNotInstalled, { ident })}
    </span>
  );
}

export function SceneryList({ scenery }: { scenery: readonly TourScenery[] | undefined }) {
  const { t } = useTranslation();
  if (scenery === undefined || scenery.length === 0) return null;
  return (
    <>
      <h4>{t(CommonKey.sceneryTitle)}</h4>
      <ul className="scenery-list">
        {scenery.map((item, index) => (
          <li key={index}>
            <a href={item.url} target="_blank" rel="noreferrer">
              {item.name}
            </a>
            {item.ident !== null && <> {t(CommonKey.sceneryFor, { ident: item.ident })}</>}{' '}
            <span className="muted small">
              {t(item.required ? CommonKey.sceneryRequired : CommonKey.sceneryRecommended)},{' '}
              {t(item.payware ? CommonKey.sceneryPayware : CommonKey.sceneryFreeware)}
            </span>
            {item.ident !== null && (
              <>
                <br />
                <InstalledScenery ident={item.ident} />
              </>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}

export function SceneryEditor({
  scenery,
  busy,
  onSave,
}: {
  scenery: readonly TourScenery[] | undefined;
  busy: boolean;
  onSave: (scenery: TourScenery[]) => Promise<void>;
}) {
  const { t } = useTranslation();
  const [drafts, setDrafts] = useState<SceneryDraft[]>(() => sceneryDrafts(scenery));
  const [invalid, setInvalid] = useState(false);
  const set = (index: number, change: Partial<SceneryDraft>) =>
    setDrafts((current) =>
      current.map((draft, at) => (at === index ? { ...draft, ...change } : draft)),
    );

  return (
    <details className="briefing-editor">
      <summary>{t(CommonKey.sceneryEdit)}</summary>
      <form
        className="rules-form"
        onSubmit={(event) => {
          event.preventDefault();
          const saved = sceneryFromDrafts(drafts);
          setInvalid(saved === undefined);
          if (saved !== undefined) void onSave(saved);
        }}
      >
        <p className="wide muted small">{t(CommonKey.sceneryHint)}</p>
        {drafts.map((draft, index) => (
          <fieldset key={index} className="wide scenery-row">
            <label className="wide">
              <span>{t(CommonKey.sceneryName)}</span>
              <input
                value={draft.name}
                maxLength={TourLimit.maxNameLength}
                onChange={(event) => set(index, { name: event.target.value })}
              />
            </label>
            <label className="wide">
              <span>{t(CommonKey.sceneryUrl)}</span>
              <input
                type="url"
                value={draft.url}
                placeholder="https://"
                onChange={(event) => set(index, { url: event.target.value })}
              />
            </label>
            <label>
              <span>{t(CommonKey.sceneryAirport)}</span>
              <input
                value={draft.ident}
                size={8}
                onChange={(event) => set(index, { ident: event.target.value })}
              />
            </label>
            <p>
              <button
                type="button"
                onClick={() => setDrafts((current) => current.filter((_, at) => at !== index))}
              >
                {t(CommonKey.sceneryRemove)}
              </button>
            </p>
            <label className="checkbox">
              <input
                type="checkbox"
                checked={draft.required}
                onChange={(event) => set(index, { required: event.target.checked })}
              />{' '}
              {t(CommonKey.sceneryRequiredField)}
            </label>
            <label className="checkbox">
              <input
                type="checkbox"
                checked={draft.payware}
                onChange={(event) => set(index, { payware: event.target.checked })}
              />{' '}
              {t(CommonKey.sceneryPaywareField)}
            </label>
          </fieldset>
        ))}
        {invalid && <p className="wide error">{t(CommonKey.sceneryBadUrl)}</p>}
        <p className="wide">
          <button
            type="button"
            disabled={drafts.length >= TourLimit.maxScenery}
            onClick={() => setDrafts((current) => [...current, EmptySceneryDraft])}
          >
            {t(CommonKey.sceneryAdd)}
          </button>{' '}
          <button type="submit" disabled={busy}>
            {t(CommonKey.scenerySave)}
          </button>
        </p>
      </form>
    </details>
  );
}
