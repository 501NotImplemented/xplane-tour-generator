/**
 * The community catalog (Phase 4): tours other pilots share, from the
 * catalogs the user follows. A catalog is the address of its `index.json`;
 * the list is kept, so it still shows offline. A download is checked
 * against the index before it reaches the library; a newer version
 * replaces the tour there and keeps the progress of unchanged legs.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  CatalogSettingsLimit,
  SharedCatalogUrl,
  CommonKey,
  type AircraftClassId,
  type CatalogView,
} from '@xtour/core';
import { api } from './api-client';
import { CatalogPreview } from './CatalogPreview';
import { titleIn } from './briefing-view';
import {
  CatalogAction,
  NoCatalogFilter,
  catalogAction,
  catalogFacets,
  catalogUrlFrom,
  filterCatalog,
  type CatalogFilter,
  type ListedTour,
} from './catalog-view';
import { useConfirm } from './ConfirmDialog';
import { errorText } from './error-text';
import { AircraftClassKeys } from './generator-form';
import { countryNamer } from './tour-list-view';
import { formatUtc } from './route-description';
import { LengthSteps } from './catalog.constants';

type Message = { readonly text: string; readonly error?: boolean } | undefined;

export function CatalogCard({ onInstalled }: { onInstalled: (id: string) => void }) {
  const { t, i18n } = useTranslation();
  const confirm = useConfirm();
  const language = i18n.language;
  const [urls, setUrls] = useState<readonly string[] | undefined>();
  const [views, setViews] = useState<readonly CatalogView[] | 'loading'>('loading');
  const [filter, setFilter] = useState<CatalogFilter>(NoCatalogFilter);
  const [newUrl, setNewUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message>();
  const countryName = useMemo(() => countryNamer(language), [language]);
  const languageName = useMemo(() => {
    const names = new Intl.DisplayNames([language], { type: 'language' });
    return (code: string) => names.of(code) ?? code;
  }, [language]);

  const load = useCallback(async (refresh: boolean) => {
    setViews('loading');
    try {
      setViews(await api.catalog(refresh));
    } catch {
      setViews([]);
    }
  }, []);

  useEffect(() => {
    void api.catalogSettings().then(
      (settings) => setUrls(settings.urls),
      () => setUrls([]),
    );
    void load(false);
  }, [load]);

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setMessage(undefined);
    try {
      await work();
    } catch (failure) {
      setMessage({ text: errorText(failure, t), error: true });
    } finally {
      setBusy(false);
    }
  };

  const saveUrls = (next: readonly string[]) =>
    run(async () => {
      const saved = await api.setCatalogUrls(next);
      setUrls(saved.urls);
      await load(true);
    });

  const install = (listed: ListedTour) =>
    run(async () => {
      const name = titleIn(listed.tour.titles, listed.tour.name, language);
      const update = listed.tour.update;
      await api.installFromCatalog(listed.url, listed.tour.id);
      setMessage({
        text: update
          ? t(CommonKey.catalogUpdated, { name, version: listed.tour.version })
          : t(CommonKey.catalogDownloaded, { name }),
      });
      await load(false);
      onInstalled(listed.tour.id);
    });

  const shown = views === 'loading' ? [] : filterCatalog(views, filter, language);
  const facets = catalogFacets(views === 'loading' ? [] : views);
  const select = (
    key: 'country' | 'aircraftClass' | 'language',
    label: CommonKey,
    values: readonly string[],
    name: (value: string) => string,
  ) =>
    values.length > 1 && (
      <label>
        {t(label)}
        <select
          value={filter[key]}
          onChange={(event) => setFilter({ ...filter, [key]: event.target.value })}
        >
          <option value="">{t(CommonKey.toursFilterAny)}</option>
          {values.map((value) => (
            <option key={value} value={value}>
              {name(value)}
            </option>
          ))}
        </select>
      </label>
    );

  return (
    <section className="card catalog">
      <h2>{t(CommonKey.catalogTitle)}</h2>
      <p className="muted">{t(CommonKey.catalogIntro)}</p>

      <details className="catalog-sources" open={urls !== undefined && urls.length === 0}>
        <summary>{t(CommonKey.catalogSources, { count: urls?.length ?? 0 })}</summary>
        {urls !== undefined && urls.length > 0 && (
          <ul className="catalog-urls">
            {urls.map((url) => (
              <li key={url}>
                <code>{url}</code>{' '}
                <button
                  type="button"
                  className="link"
                  disabled={busy}
                  onClick={() =>
                    void confirm({
                      message: t(CommonKey.catalogRemoveSourceConfirm, { url }),
                      action: t(CommonKey.catalogRemoveSource),
                      danger: true,
                    }).then((ok) => {
                      if (ok) void saveUrls(urls.filter((other) => other !== url));
                    })
                  }
                >
                  {t(CommonKey.catalogRemoveSource)}
                </button>
              </li>
            ))}
          </ul>
        )}
        {urls !== undefined && !urls.includes(SharedCatalogUrl) && (
          <p>
            <button
              type="button"
              disabled={busy || urls.length >= CatalogSettingsLimit.maxCatalogs}
              onClick={() => void saveUrls([SharedCatalogUrl, ...urls])}
            >
              {t(CommonKey.catalogAddShared)}
            </button>
          </p>
        )}
        <form
          className="catalog-add"
          onSubmit={(event) => {
            event.preventDefault();
            const url = catalogUrlFrom(newUrl);
            if (newUrl.trim() === '' || urls === undefined) return;
            void saveUrls([...urls, url]).then(() => setNewUrl(''));
          }}
        >
          <label>
            {t(CommonKey.catalogUrl)}
            <input
              type="url"
              inputMode="url"
              value={newUrl}
              placeholder="https://…/index.json"
              maxLength={CatalogSettingsLimit.maxUrlLength}
              onChange={(event) => setNewUrl(event.target.value)}
            />
          </label>
          <button
            type="submit"
            className="primary"
            disabled={
              busy ||
              newUrl.trim() === '' ||
              (urls?.length ?? 0) >= CatalogSettingsLimit.maxCatalogs
            }
          >
            {t(CommonKey.catalogAddSource)}
          </button>
        </form>
        <p className="muted small">{t(CommonKey.catalogUrlHint)}</p>
      </details>

      {message !== undefined && (
        <p className={message.error === true ? 'error' : 'success'} role="status">
          {message.text}
        </p>
      )}

      {urls !== undefined && urls.length > 0 && (
        <>
          <div className="catalog-toolbar">
            <input
              type="search"
              value={filter.text}
              placeholder={t(CommonKey.catalogSearch)}
              aria-label={t(CommonKey.catalogSearch)}
              onChange={(event) => setFilter({ ...filter, text: event.target.value })}
            />{' '}
            <button type="button" disabled={busy} onClick={() => void load(true)}>
              {t(CommonKey.catalogRefresh)}
            </button>
          </div>
          <div className="tours-filters">
            {select('country', CommonKey.toursFilterCountry, facets.countries, countryName)}
            {select('aircraftClass', CommonKey.toursFilterAircraft, facets.aircraftClasses, (id) =>
              t(AircraftClassKeys[id as AircraftClassId] ?? id),
            )}
            {select('language', CommonKey.catalogFilterLanguage, facets.languages, languageName)}
            <label>
              {t(CommonKey.catalogFilterLength)}
              <select
                value={filter.maxNm}
                onChange={(event) => setFilter({ ...filter, maxNm: Number(event.target.value) })}
              >
                <option value={0}>{t(CommonKey.toursFilterAny)}</option>
                {LengthSteps.map((nm) => (
                  <option key={nm} value={nm}>
                    {t(CommonKey.catalogUpTo, { distance: nm })}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </>
      )}

      {views === 'loading' ? (
        <p className="muted">{t(CommonKey.catalogLoading)}</p>
      ) : (
        <>
          {views.map((view) => (
            <p key={view.url} className={view.error === null ? 'muted small' : 'error small'}>
              <strong>{view.name ?? new URL(view.url).hostname}</strong>
              {': '}
              {view.error === null
                ? view.tours.length === 0
                  ? t(CommonKey.catalogEmpty)
                  : t(CommonKey.catalogTourCount, { count: view.tours.length })
                : view.fetchedAt === null
                  ? t(CommonKey.catalogFailed, { error: view.error })
                  : t(CommonKey.catalogOffline, {
                      date: formatUtc(view.fetchedAt, language),
                      error: view.error,
                    })}
            </p>
          ))}
          {views.some((view) => view.tours.length > 0) && shown.length === 0 && (
            <p className="muted">{t(CommonKey.catalogNoMatch)}</p>
          )}
          <ul className="catalog-tours">
            {shown.map((listed) => (
              <CatalogTourRow
                key={`${listed.url}|${listed.tour.id}`}
                listed={listed}
                busy={busy}
                onInstall={() => void install(listed)}
                onOpen={() => onInstalled(listed.tour.id)}
                countryName={countryName}
                languageName={languageName}
              />
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

function CatalogTourRow({
  listed,
  busy,
  onInstall,
  onOpen,
  countryName,
  languageName,
}: {
  listed: ListedTour;
  busy: boolean;
  onInstall: () => void;
  onOpen: () => void;
  countryName: (code: string) => string;
  languageName: (code: string) => string;
}) {
  const { t, i18n } = useTranslation();
  const { tour } = listed;
  const action = catalogAction(tour);
  const [previewing, setPreviewing] = useState(false);
  return (
    <li className="catalog-tour">
      <strong>{titleIn(tour.titles, tour.name, i18n.language)}</strong>{' '}
      <span className="muted small">v{tour.version}</span>
      <div>
        <code className="tour-route-idents">{tour.route.join(' ')}</code>
      </div>
      <div className="muted small">
        {[
          t(CommonKey.generatorSummary, { count: tour.legs, distance: tour.totalNm }),
          t(AircraftClassKeys[tour.aircraftClass as AircraftClassId] ?? tour.aircraftClass),
          tour.countries.map(countryName).join(', '),
          tour.authors.length > 0
            ? t(CommonKey.catalogAuthors, { authors: tour.authors.join(', ') })
            : '',
          tour.languages.length > 0
            ? t(CommonKey.catalogLanguages, {
                languages: tour.languages.map(languageName).join(', '),
              })
            : '',
        ]
          .filter(Boolean)
          .join(' · ')}
      </div>
      {tour.description !== '' && <p className="catalog-description">{tour.description}</p>}
      <div className="catalog-actions">
        <button type="button" aria-expanded={previewing} onClick={() => setPreviewing(!previewing)}>
          {t(previewing ? CommonKey.catalogPreviewHide : CommonKey.catalogPreview)}
        </button>{' '}
        {action === CatalogAction.inLibrary ? (
          <>
            <span className="muted small">
              {t(CommonKey.catalogInLibrary, { version: tour.installedVersion })}
            </span>{' '}
            <button type="button" onClick={onOpen}>
              {t(CommonKey.catalogOpen)}
            </button>
          </>
        ) : (
          <button type="button" className="primary" disabled={busy} onClick={onInstall}>
            {action === CatalogAction.update
              ? t(CommonKey.catalogUpdate, {
                  from: tour.installedVersion,
                  version: tour.version,
                })
              : t(CommonKey.catalogDownload)}
          </button>
        )}
      </div>
      {previewing && <CatalogPreview url={listed.url} id={tour.id} />}
    </li>
  );
}
