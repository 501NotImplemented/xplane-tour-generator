/**
 * "Fly this leg" (M8): X-Plane ends the current flight and starts a new one
 * at the leg's departure, parked or on a runway, at the planned time or now,
 * with real weather; the leg's flight plan then goes into the FMS/GPS. When
 * X-Plane refuses, the dialog stays open and says how to fix it.
 */
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  CommonKey,
  FlightStartKind,
  FlightTimeKind,
  InitFlightOutcome,
  type FlightStart,
  type LegStartsResponse,
  type TourLeg,
} from '@xtour/core';
import { ApiRequestError, api } from './api-client';
import { errorText } from './error-text';

export interface FlyLegTarget {
  readonly tourId: string;
  readonly index: number;
  readonly leg: TourLeg;
}

/** What the dialog says about a flight under way, by the recorder's state. */
const ActiveKey: Readonly<Record<string, string>> = {
  'taxi-out': CommonKey.flyLegActiveTaxiOut,
  airborne: CommonKey.flyLegActiveAirborne,
  'landing-roll': CommonKey.flyLegActiveLandingRoll,
};

/** The server's refusal to end a flight the pilot has not agreed to end. */
const ActiveFlightCode = 'active-flight';

const OutcomeKey: Readonly<Record<string, string>> = {
  [InitFlightOutcome.invalid]: CommonKey.flyLegOutcomeInvalid,
  [InitFlightOutcome.missingAircraft]: CommonKey.flyLegOutcomeMissingAircraft,
  [InitFlightOutcome.missingLivery]: CommonKey.flyLegOutcomeMissingLivery,
  [InitFlightOutcome.missingAirport]: CommonKey.flyLegOutcomeMissingAirport,
  [InitFlightOutcome.missingRamp]: CommonKey.flyLegOutcomeMissingRamp,
  [InitFlightOutcome.missingRunway]: CommonKey.flyLegOutcomeMissingRunway,
};

/** A start as the select stores it. */
export function startValue(start: FlightStart): string {
  return `${start.kind}:${start.name}`;
}

export function startFromValue(value: string): FlightStart | undefined {
  const colon = value.indexOf(':');
  const kind = value.slice(0, colon);
  const name = value.slice(colon + 1);
  if (colon < 0 || name === '') return undefined;
  if (kind !== FlightStartKind.ramp && kind !== FlightStartKind.runway) return undefined;
  return { kind, name };
}

/**
 * The start chosen when the dialog opens: the server's suggestion, else
 * the first parking spot, else the first runway. A select always shows an
 * option as chosen; an empty choice would show the first one while the
 * button stayed off, and picking the option already shown changes nothing.
 */
export function initialStart(answer: Pick<LegStartsResponse, 'starts' | 'suggested'>): string {
  if (answer.suggested !== null) return startValue(answer.suggested);
  const ramp = answer.starts.ramps[0];
  if (ramp !== undefined) return startValue({ kind: FlightStartKind.ramp, name: ramp.name });
  const runway = answer.starts.runways[0];
  if (runway !== undefined) return startValue({ kind: FlightStartKind.runway, name: runway });
  return '';
}

function aircraftFile(path: string): string {
  return (path.split(/[\\/]/).pop() ?? path).replace(/\.acf$/i, '');
}

const TimeOfDayLength = 5;

export function FlyLegDialog({
  target,
  onClose,
  onStarted,
}: {
  target: FlyLegTarget;
  onClose: () => void;
  /** The flight started: the message for the page. */
  onStarted: (text: string) => void;
}) {
  const { t } = useTranslation();
  const dialog = useRef<HTMLDialogElement>(null);
  const [options, setOptions] = useState<LegStartsResponse>();
  const [start, setStart] = useState('');
  const [time, setTime] = useState<FlightTimeKind>(FlightTimeKind.planned);
  const [problem, setProblem] = useState<string>();
  const [waiting, setWaiting] = useState(false);
  /** The pilot agreed to end the flight under way. */
  const [replace, setReplace] = useState(false);
  const { leg } = target;

  useEffect(() => {
    dialog.current?.showModal();
    let current = true;
    api.legStarts(target.tourId, target.index).then(
      (answer) => {
        if (!current) return;
        setOptions(answer);
        setStart(initialStart(answer));
      },
      (error: unknown) => {
        if (current) setProblem(errorText(error, t));
      },
    );
    return () => {
      current = false;
    };
  }, [target.tourId, target.index]);

  const startLabel = (value: string): string => {
    const chosen = startFromValue(value);
    if (chosen === undefined) return '';
    return chosen.kind === FlightStartKind.runway
      ? t(CommonKey.flyLegRunway, { name: chosen.name })
      : chosen.name;
  };
  const suggested = options?.suggested ?? null;
  const label = (value: string): string =>
    suggested !== null && value === startValue(suggested)
      ? t(CommonKey.flyLegSuggested, { name: startLabel(value) })
      : startLabel(value);

  const fly = async (): Promise<void> => {
    const chosen = startFromValue(start);
    setProblem(undefined);
    setWaiting(true);
    try {
      const answer = await api.flyLeg({
        tourId: target.tourId,
        leg: target.index,
        start: chosen,
        time,
        replaceFlight: replace,
      });
      const values = {
        from: answer.from,
        to: answer.to,
        start: startLabel(startValue(answer.start)),
        aircraft: aircraftFile(answer.aircraftPath),
      };
      if (answer.outcome === InitFlightOutcome.success) {
        onStarted(t(CommonKey.flyLegStarted, values));
        dialog.current?.close();
      } else {
        setProblem(t(OutcomeKey[answer.outcome] ?? CommonKey.flyLegOutcomeUnknown, values));
      }
    } catch (error) {
      setProblem(errorText(error, t));
      // A flight began since the dialog opened: show it, so the pilot can
      // choose to end it.
      if (error instanceof ApiRequestError && error.code === ActiveFlightCode) {
        api.legStarts(target.tourId, target.index).then(setOptions, () => undefined);
      }
    } finally {
      setWaiting(false);
    }
  };

  const plannedTime = leg.departAt.slice(
    leg.departAt.indexOf('T') + 1,
    leg.departAt.indexOf('T') + 1 + TimeOfDayLength,
  );
  const active = options?.activeFlight ?? null;
  const ramps = options?.starts.ramps ?? [];
  const runways = options?.starts.runways ?? [];

  return (
    <dialog ref={dialog} className="fly-leg" aria-labelledby="fly-leg-title" onClose={onClose}>
      <form
        method="dialog"
        onSubmit={(event) => {
          event.preventDefault();
          void fly();
        }}
      >
        <h3 id="fly-leg-title">{t(CommonKey.flyLegTitle, { from: leg.from, to: leg.to })}</h3>
        <p className="muted">{t(CommonKey.flyLegIntro, { from: leg.from })}</p>
        {options === undefined && problem === undefined && <p>{t(CommonKey.flyLegLoading)}</p>}
        {options !== undefined && (
          <>
            <p>
              <span className="label">{t(CommonKey.flyLegAircraft)}</span>{' '}
              {options.aircraftPath === null
                ? t(CommonKey.flyLegNoAircraft)
                : aircraftFile(options.aircraftPath)}
            </p>
            <label>
              {t(CommonKey.flyLegStart)}
              <select value={start} onChange={(event) => setStart(event.target.value)}>
                {ramps.length > 0 && (
                  <optgroup label={t(CommonKey.flyLegParking)}>
                    {ramps.map((ramp) => {
                      const value = startValue({ kind: FlightStartKind.ramp, name: ramp.name });
                      return (
                        <option key={value} value={value}>
                          {label(value)}
                        </option>
                      );
                    })}
                  </optgroup>
                )}
                {runways.length > 0 && (
                  <optgroup label={t(CommonKey.flyLegRunways)}>
                    {runways.map((runway) => {
                      const value = startValue({ kind: FlightStartKind.runway, name: runway });
                      return (
                        <option key={value} value={value}>
                          {label(value)}
                        </option>
                      );
                    })}
                  </optgroup>
                )}
              </select>
            </label>
            <fieldset>
              <legend>{t(CommonKey.flyLegTime)}</legend>
              <label className="choice">
                <input
                  type="radio"
                  name="fly-leg-time"
                  checked={time === FlightTimeKind.planned}
                  onChange={() => setTime(FlightTimeKind.planned)}
                />{' '}
                {t(CommonKey.flyLegTimePlanned, { time: plannedTime })}
              </label>
              <label className="choice">
                <input
                  type="radio"
                  name="fly-leg-time"
                  checked={time === FlightTimeKind.now}
                  onChange={() => setTime(FlightTimeKind.now)}
                />{' '}
                {t(CommonKey.flyLegTimeNow)}
              </label>
            </fieldset>
          </>
        )}
        {(options?.notInXPlane?.length ?? 0) > 0 && (
          <p className="warning-text">
            {t(CommonKey.foldersArrivalMissing, { idents: options?.notInXPlane?.join(', ') })}
          </p>
        )}
        {active !== null && (
          <div className="fly-leg-active" role="alert">
            <p>{t(ActiveKey[active.state] ?? CommonKey.flyLegActiveAirborne)}</p>
            <label className="choice">
              <input
                type="checkbox"
                checked={replace}
                onChange={(event) => setReplace(event.target.checked)}
              />{' '}
              {t(CommonKey.flyLegActiveConfirm)}
            </label>
          </div>
        )}
        {waiting && <p role="status">{t(CommonKey.flyLegWaiting)}</p>}
        {problem !== undefined && (
          <p className="error" role="alert">
            {problem}
          </p>
        )}
        <div className="confirm-buttons">
          <button type="button" onClick={() => dialog.current?.close()}>
            {t(CommonKey.dialogCancel)}
          </button>
          <button
            type="submit"
            className="primary"
            disabled={
              waiting ||
              options === undefined ||
              options.aircraftPath === null ||
              start === '' ||
              (active !== null && !replace)
            }
          >
            {t(CommonKey.flyLegFly)}
          </button>
        </div>
      </form>
    </dialog>
  );
}
