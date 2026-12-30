/**
 * The Fly section's head: the tour being flown, how far it is, and its next
 * leg in large type, readable on a second screen at a glance. The simulator
 * and recorder details follow below it.
 */
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CommonKey, legResults, openLegs, type RecorderStatus, type Tour } from '@xtour/core';
import { api } from './api-client';
import { currentFlightText, flyingLeg } from './flight-view';
import { FlyLegDialog, type FlyLegTarget } from './FlyLegDialog';
import type { DrawnRoute } from './map/route-layers';
import { alternatesText, formatCourse, formatDuration } from './route-description';
import { drawnTour } from './tour-view';

export function FlyingPanel({
  recorder,
  revision,
  visible,
  onShow,
  onOpenTours,
  canStartFlights = false,
}: {
  recorder: RecorderStatus | undefined;
  /** Changes when a tour may have changed (a finished flight, an edit). */
  revision: number;
  /** The Fly section is the one shown: the tour goes on the map. */
  visible: boolean;
  onShow: (route: DrawnRoute | undefined) => void;
  onOpenTours: () => void;
  /** X-Plane 12.4+ is connected: "Fly this leg" is offered (M8). */
  canStartFlights?: boolean;
}) {
  const { t } = useTranslation();
  const activeTourId = recorder?.activeTourId ?? null;
  const [tour, setTour] = useState<Tour>();
  const [flyTarget, setFlyTarget] = useState<FlyLegTarget>();
  const [started, setStarted] = useState<string>();

  useEffect(() => {
    if (activeTourId === null) {
      setTour(undefined);
      return;
    }
    void api.tour(activeTourId).then(setTour, () => setTour(undefined));
  }, [activeTourId, revision]);

  useEffect(() => {
    if (visible && tour !== undefined) onShow(drawnTour(tour));
  }, [visible, tour, onShow]);

  const current = recorder === undefined ? undefined : currentFlightText(recorder, t);
  if (tour === undefined) {
    return (
      <div className="card flying-panel empty">
        <p>{t(CommonKey.flyingNoTour)}</p>
        <button type="button" className="primary" onClick={onOpenTours}>
          {t(CommonKey.flyingOpenTours)}
        </button>
        {current !== undefined && <p className="current-flight">{current}</p>}
      </div>
    );
  }

  const open = openLegs(tour);
  const results = new Map(legResults(tour).map((entry) => [entry.index, entry]));
  const flown = tour.legs.length - open.length;
  const nextIndex = open[0];
  const next = nextIndex === undefined ? undefined : tour.legs[nextIndex];
  const name = (ident: string): string =>
    tour.stops.find((stop) => stop.ident === ident)?.name ?? '';

  return (
    <div className="card flying-panel">
      <p className="flying-tour">
        <span className="label">{t(CommonKey.flyingTour)}</span> {tour.name}
        {recorder?.testFly === true && (
          <span className="muted"> ({t(CommonKey.testFlyBadge)})</span>
        )}
      </p>
      <ol
        className="leg-track"
        aria-label={t(CommonKey.flyingProgress, { done: flown, count: tour.legs.length })}
      >
        {tour.legs.map((leg, index) => (
          <li
            key={index}
            className={[
              results.get(index)?.outcome ?? 'open',
              index === nextIndex ? 'next' : '',
            ].join(' ')}
            title={`${leg.from} → ${leg.to}`}
          />
        ))}
      </ol>
      <p className="muted">
        {t(CommonKey.flyingProgress, { done: flown, count: tour.legs.length })}
      </p>

      {next === undefined || nextIndex === undefined ? (
        <p className="flying-done">{t(CommonKey.flyingDone)}</p>
      ) : (
        <section className="next-leg" aria-labelledby="next-leg-title">
          <h3 id="next-leg-title">
            {t(CommonKey.flyingNextLeg, { leg: nextIndex + 1, count: tour.legs.length })}
          </h3>
          <p className="leg-idents">
            <span className="ident">{next.from}</span>
            <span className="leg-arrow" aria-hidden="true" />
            <span className="ident">{next.to}</span>
          </p>
          <p className="leg-names">
            {name(next.from)} – {name(next.to)}
          </p>
          <dl className="leg-facts">
            <div>
              <dt>{t(CommonKey.flyingDistance)}</dt>
              <dd className="figure">{Math.round(next.distanceNm)} NM</dd>
            </div>
            <div>
              <dt>{t(CommonKey.flyingCourse)}</dt>
              <dd className="figure">{formatCourse(next.courseMagnetic)}° M</dd>
            </div>
            <div>
              <dt>{t(CommonKey.flyingTime)}</dt>
              <dd>{formatDuration(next.minutes, t)}</dd>
            </div>
          </dl>
          <p className="muted">{alternatesText(next, t)}</p>
          {canStartFlights && !flyingLeg(recorder, next) && (
            <button
              type="button"
              className="primary"
              onClick={() => setFlyTarget({ tourId: tour.id, index: nextIndex, leg: next })}
            >
              {t(CommonKey.flyLegButton)}
            </button>
          )}
          {started !== undefined && <p role="status">{started}</p>}
        </section>
      )}
      {flyTarget !== undefined && (
        <FlyLegDialog
          target={flyTarget}
          onClose={() => setFlyTarget(undefined)}
          onStarted={setStarted}
        />
      )}
      {current !== undefined && <p className="current-flight">{current}</p>}

      {open.length > 1 && (
        <>
          <h4>{t(CommonKey.flyingLater)}</h4>
          <ol className="later-legs">
            {open.slice(1).map((index) => {
              const leg = tour.legs[index];
              if (leg === undefined) return null;
              return (
                <li key={index} value={index + 1}>
                  <span className="ident">{leg.from}</span> →{' '}
                  <span className="ident">{leg.to}</span>
                  <span className="muted"> {Math.round(leg.distanceNm)} NM</span>
                </li>
              );
            })}
          </ol>
        </>
      )}
    </div>
  );
}
