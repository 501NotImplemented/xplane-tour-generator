/**
 * Planning an airline tour (plan, section 22.1, slices 2 and 4): the
 * routes picked, flown as one chain or as out-and-backs from the hub, in
 * parts; a preview, then saved as a grand tour. Used for an airline's
 * ticked routes and for the pilot's own list.
 */
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AirlineTourDefaultPartLegs,
  AirlineTourStyle,
  CommonKey,
  GrandTourLimit,
  type AircraftClassId,
} from '@xtour/core';
import {
  api,
  type AirlineSourceMode,
  type AirlineSources,
  type AirlineTourBody,
  type AirlineTourPreview,
} from './api-client';
import { startAirports } from './airline-view';
import { AircraftClassKeys } from './generator-form';
import { errorText } from './error-text';

const MinutesPerHour = 60;

export function AirlineTourPlanner({
  routes,
  hubs,
  code,
  mode,
  sources,
  aircraftClass,
  onSaved,
  name,
  source,
  timetableId,
}: {
  readonly routes: readonly (readonly [string, string])[];
  /** Offered first as places to start. */
  readonly hubs: readonly string[];
  /** Absent: the pilot's own list. */
  readonly code?: string | undefined;
  readonly mode: AirlineSourceMode;
  /** The merged list: the airline's code in each source; mode is then not used. */
  readonly sources?: AirlineSources | undefined;
  /** Undefined: each route with the aircraft the airline would fly it with. */
  readonly aircraftClass: AircraftClassId | undefined;
  readonly onSaved: (grandTourId: string) => void;
  /** The tour's name and where its routes come from (a timetable). */
  readonly name?: string | undefined;
  readonly source?: string | undefined;
  /** A saved timetable, flown on its days and at its times. */
  readonly timetableId?: string | undefined;
}) {
  const { t, i18n } = useTranslation();
  const [style, setStyle] = useState<AirlineTourStyle>(AirlineTourStyle.chain);
  const [start, setStart] = useState(hubs[0] ?? '');
  const [partLegs, setPartLegs] = useState<number>(AirlineTourDefaultPartLegs);
  const [preview, setPreview] = useState<AirlineTourPreview>();
  const [saved, setSaved] = useState<{ id: string; parts: number }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  // Other routes or another class: the preview and the saved note are stale.
  useEffect(() => {
    setPreview(undefined);
    setSaved(undefined);
  }, [routes, aircraftClass]);
  useEffect(() => setStart((current) => current || (hubs[0] ?? '')), [hubs]);

  const starts = startAirports(routes, hubs);
  const body = (): AirlineTourBody => ({
    ...(code === undefined
      ? {}
      : sources !== undefined
        ? { code, sources }
        : { code, historic: mode === 'historic', schedules: mode === 'schedules' }),
    ...(aircraftClass === undefined ? {} : { aircraftClass }),
    routes,
    partLegs,
    style,
    ...(name === undefined ? {} : { name }),
    ...(source === undefined ? {} : { source }),
    ...(timetableId === undefined ? {} : { timetableId }),
    ...(start !== '' && starts.includes(start) ? { start } : {}),
  });
  const run = async (work: () => Promise<void>): Promise<void> => {
    setBusy(true);
    setError(undefined);
    try {
      await work();
    } catch (failure) {
      setError(errorText(failure, t));
    } finally {
      setBusy(false);
    }
  };
  const changed = (): void => {
    setPreview(undefined);
    setSaved(undefined);
  };
  const pairs = (list: readonly (readonly [string, string])[]): string =>
    list.map(([a, b]) => `${a}–${b}`).join(', ');

  return (
    <div className="airline-tour">
      <h4>{t(CommonKey.airlinesTourTitle)}</h4>
      <p className="muted small">
        {t(
          style === AirlineTourStyle.outAndBack
            ? CommonKey.airlinesTourIntroOutAndBack
            : CommonKey.airlinesTourIntro,
        )}
      </p>
      <label>
        {t(CommonKey.airlinesTourStyle)}{' '}
        <select
          value={style}
          onChange={(change) => {
            setStyle(change.target.value as AirlineTourStyle);
            changed();
          }}
        >
          <option value={AirlineTourStyle.chain}>{t(CommonKey.airlinesTourStyleChain)}</option>
          <option value={AirlineTourStyle.outAndBack}>
            {t(CommonKey.airlinesTourStyleOutAndBack)}
          </option>
        </select>
      </label>{' '}
      <label>
        {t(
          style === AirlineTourStyle.outAndBack
            ? CommonKey.airlinesTourHub
            : CommonKey.airlinesTourStart,
        )}{' '}
        <select
          value={starts.includes(start) ? start : ''}
          onChange={(change) => {
            setStart(change.target.value);
            changed();
          }}
        >
          <option value="">
            {t(
              style === AirlineTourStyle.outAndBack
                ? CommonKey.airlinesTourHubBusiest
                : CommonKey.airlinesTourStartAny,
            )}
          </option>
          {starts.map((ident) => (
            <option key={ident} value={ident}>
              {ident}
            </option>
          ))}
        </select>
      </label>{' '}
      <label>
        {t(CommonKey.airlinesTourPartLegs)}{' '}
        <input
          type="number"
          min={GrandTourLimit.minStageLegs}
          max={GrandTourLimit.maxStageLegs}
          value={partLegs}
          onChange={(change) => {
            setPartLegs(Number(change.target.value));
            changed();
          }}
        />
      </label>{' '}
      <button
        type="button"
        disabled={busy || routes.length === 0}
        onClick={() => void run(async () => setPreview(await api.airlineTourPreview(body())))}
      >
        {t(CommonKey.airlinesTourPreview)}
      </button>{' '}
      <button
        type="button"
        disabled={busy || routes.length === 0}
        onClick={() =>
          void run(async () => {
            const view = await api.createAirlineTour(body());
            setSaved({ id: view.grandTour.id, parts: view.grandTour.stages.length });
          })
        }
      >
        {t(CommonKey.airlinesTourSave)}
      </button>
      {error !== undefined && (
        <p className="error small" role="alert">
          {error}
        </p>
      )}
      {preview !== undefined && (
        <div className="small">
          <p>
            {t(CommonKey.airlinesTourSummary, {
              routes: preview.routes,
              positioning: preview.positioning,
              parts: preview.stages.length,
              distance: Math.round(preview.distanceNm).toLocaleString(i18n.language),
              hours: Math.round(preview.flightMinutes / MinutesPerHour),
            })}{' '}
            {t(CommonKey.airlinesTourStarts, { ident: preview.stops[0]?.ident ?? '' })}
          </p>
          {preview.fleet !== undefined && preview.fleet.length > 0 && (
            <ul className="fleet-parts">
              {preview.fleet.map((part) => (
                <li key={part.aircraftClass}>
                  {t(CommonKey.airlinesFleetPart, {
                    aircraft: t(AircraftClassKeys[part.aircraftClass]),
                    routes: part.routes,
                    parts: part.parts,
                  })}
                </li>
              ))}
            </ul>
          )}
          {preview.jumps > 0 && (
            <p className="error">{t(CommonKey.airlinesTourJumps, { count: preview.jumps })}</p>
          )}
          {preview.unknown.length > 0 && (
            <p className="muted">
              {t(CommonKey.airlinesTourUnknown, { routes: pairs(preview.unknown) })}
            </p>
          )}
          {preview.skipped.length > 0 && (
            <p className="muted">
              {t(CommonKey.airlinesTourSkipped, { routes: pairs(preview.skipped) })}
            </p>
          )}
        </div>
      )}
      {saved !== undefined && (
        <p className="small">
          {t(CommonKey.airlinesTourSaved, { count: saved.parts })}{' '}
          <button type="button" className="link" onClick={() => onSaved(saved.id)}>
            {t(CommonKey.airlinesTourOpen)}
          </button>
        </p>
      )}
    </div>
  );
}
