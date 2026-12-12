/**
 * The grand tour booklet (plan, section 3.10): a printable cover for a
 * whole grand tour, shown at `/?grand-booklet=<id>`. A cover with the
 * counts, a map of every part over all the target airports coloured by
 * status, the progress checklist by part, and the regions. Each part's
 * own booklet is linked: it is a tour, printed on its own.
 *
 * When everything is loaded, `data-booklet-ready` is set on the page.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  BookletKey,
  GrandTargetStatus,
  I18nNamespace,
  TourStatus,
  type GrandTourView,
} from '@xtour/core';
import { api } from '../api-client';
import { AircraftClassKeys } from '../generator-form';
import { regionLabel } from '../region-label';
import { RouteMapSvg, type MapStop } from './RouteMapSvg';
import './booklet.css';

const Percent = 100;
const Half = 2;

/** The map's legs: each part from target to target (connecting stops are not targets). */
export function grandMapLegs(view: GrandTourView): {
  legs: { from: string; to: string; done?: boolean }[];
  numbers: (number | null)[];
} {
  if (view.airline !== undefined) {
    // An airline tour: its network, flown routes apart, no part numbers.
    return {
      legs: view.airline.routes.map((route) => ({
        from: route.from,
        to: route.to,
        done: route.flown,
      })),
      numbers: view.airline.routes.map(() => null),
    };
  }
  const known = new Set(view.targets.map((target) => target.ident));
  if (view.start !== null) known.add(view.start.ident);
  const legs: { from: string; to: string }[] = [];
  const numbers: (number | null)[] = [];
  for (const stage of view.stages) {
    const idents = stage.idents.filter((ident) => known.has(ident));
    const count = idents.length - 1;
    const middle = Math.floor((count - 1) / Half);
    idents.slice(1).forEach((to, index) => {
      legs.push({ from: idents[index] ?? to, to });
      numbers.push(index === middle ? stage.number : null);
    });
  }
  return { legs, numbers };
}

export function GrandBooklet({ grandTourId }: { grandTourId: string }) {
  const { t } = useTranslation(I18nNamespace.booklet);
  const [view, setView] = useState<GrandTourView | 'missing'>();
  const [mapReady, setMapReady] = useState(false);

  useEffect(() => {
    let live = true;
    api.grandTour(grandTourId).then(
      (result) => live && setView(result),
      () => live && setView('missing'),
    );
    return () => {
      live = false;
    };
  }, [grandTourId]);

  useEffect(() => {
    if (typeof view === 'object') {
      document.title = `${view.grandTour.name} — ${t(BookletKey.grandTitle)}`;
    }
    if (view === 'missing' || (typeof view === 'object' && mapReady))
      document.body.dataset['bookletReady'] = 'true';
  }, [view, mapReady, t]);

  const onMapReady = useCallback(() => setMapReady(true), []);

  if (view === undefined) return <p className="booklet-message">{t(BookletKey.loading)}</p>;
  if (view === 'missing') return <p className="booklet-message">{t(BookletKey.grandNotFound)}</p>;
  return <GrandPages view={view} onMapReady={onMapReady} />;
}

function GrandPages({ view, onMapReady }: { view: GrandTourView; onMapReady: () => void }) {
  const { t, i18n } = useTranslation(I18nNamespace.booklet);
  const { t: tc } = useTranslation();
  const language = i18n.language;
  const number = (value: number) => value.toLocaleString(language);
  const { grandTour, counts } = view;
  const stops: MapStop[] = useMemo(
    () => [
      ...view.targets.map((target) => ({
        ident: target.ident,
        latitude: target.latitude,
        longitude: target.longitude,
        status: target.status,
      })),
      ...(view.start === null ? [] : [{ ...view.start, status: 'home' } satisfies MapStop]),
    ],
    [view],
  );
  const { legs, numbers } = useMemo(() => grandMapLegs(view), [view]);
  const names = useMemo(
    () => new Map(view.targets.map((target) => [target.ident, target.name])),
    [view],
  );

  return (
    <div className="booklet" lang={language}>
      <div className="booklet-toolbar">
        <button type="button" onClick={() => window.print()}>
          {t(BookletKey.print)}
        </button>
      </div>

      <section className="sheet cover">
        <p className="cover-kicker">{t(BookletKey.grandTitle)}</p>
        <h1>{grandTour.name}</h1>
        <p className="cover-subtitle">
          {t(BookletKey.grandSubtitle, {
            aircraft: tc(AircraftClassKeys[grandTour.request.aircraftClass]),
            start: grandTour.request.start,
          })}
        </p>
        <dl className="metrics">
          <div>
            <dt>{t(BookletKey.grandAirports)}</dt>
            <dd>{number(counts.total)}</dd>
          </div>
          <div>
            <dt>{t(BookletKey.grandVisited)}</dt>
            <dd>
              {number(counts.visited)} ({counts.percent}%)
            </dd>
          </div>
          {view.airline !== undefined && (
            <div>
              <dt>{t(BookletKey.grandRoutesFlown)}</dt>
              <dd>
                {number(view.airline.flown)} / {number(view.airline.total)} ({view.airline.percent}
                %)
              </dd>
            </div>
          )}
          <div>
            <dt>{t(BookletKey.grandParts)}</dt>
            <dd>{number(view.stages.length)}</dd>
          </div>
          <div>
            <dt>{t(BookletKey.coverLegs)}</dt>
            <dd>{number(view.stages.reduce((sum, stage) => sum + stage.legs, 0))}</dd>
          </div>
        </dl>
        <RouteMapSvg stops={stops} legs={legs} legNumbers={numbers} compact onReady={onMapReady} />
        <p className="muted grand-map-legend">
          <span className={`dot ${GrandTargetStatus.visited}`} /> {t(BookletKey.grandLegendVisited)}{' '}
          <span className={`dot ${GrandTargetStatus.planned}`} /> {t(BookletKey.grandLegendPlanned)}{' '}
          <span className={`dot ${GrandTargetStatus.remaining}`} />{' '}
          {t(BookletKey.grandLegendRemaining)} <span className="dot home" />{' '}
          {t(BookletKey.grandLegendHome)}
          {view.airline !== undefined && (
            <>
              {' · '}
              {t(BookletKey.grandLegendRoutes)}
            </>
          )}
        </p>
        <p className="muted">{t(BookletKey.grandMapCaption)}</p>
      </section>

      <section className="sheet">
        <h2>{t(BookletKey.grandChecklistTitle)}</h2>
        <p className="muted">{t(BookletKey.grandChecklistIntro)}</p>
        <ul className="checklist">
          {view.stages.map((stage) => {
            const first = stage.idents[0] ?? '';
            const last = stage.idents.at(-1) ?? '';
            const done = stage.status === TourStatus.completed;
            return (
              <li key={stage.number}>
                <span className="box" aria-hidden="true">
                  {done ? '☑' : '☐'}
                </span>{' '}
                {t(BookletKey.grandPart, { number: stage.number })}: <code>{first}</code>{' '}
                {names.get(first) ?? ''} → <code>{last}</code> {names.get(last) ?? ''}
                <span className="muted">
                  {' — '}
                  {stage.name === null
                    ? t(BookletKey.grandPartGone)
                    : t(BookletKey.grandPartLegs, {
                        done: stage.completedLegs,
                        count: stage.legs,
                      })}
                </span>
                {stage.name !== null && (
                  <>
                    {' '}
                    <a
                      className="no-print"
                      href={api.bookletUrl(stage.tourId, language)}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {t(BookletKey.grandPartBooklet)}
                    </a>
                  </>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      {view.regions.length > 1 && (
        <section className="sheet">
          <h2>{t(BookletKey.grandRegionsTitle)}</h2>
          <table>
            <thead>
              <tr>
                <th scope="col">{t(BookletKey.grandRegion)}</th>
                <th scope="col">{t(BookletKey.grandVisited)}</th>
                <th scope="col">{t(BookletKey.grandAirports)}</th>
                <th scope="col">%</th>
              </tr>
            </thead>
            <tbody>
              {view.regions.map((region) => (
                <tr key={region.code}>
                  <td>{regionLabel(region, tc)}</td>
                  <td>{number(region.visited)}</td>
                  <td>{number(region.total)}</td>
                  <td>
                    {region.total === 0
                      ? '—'
                      : Math.round((region.visited / region.total) * Percent)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      <section className="sheet sources">
        <h2>{t(BookletKey.sourcesTitle)}</h2>
        <ul>
          <li>{t(BookletKey.grandSourcesVisits)}</li>
          <li>{t(BookletKey.sourcesMap)}</li>
        </ul>
      </section>
    </div>
  );
}
