/**
 * "Check the airspaces" under the generator's candidates: each candidate's
 * restricted areas and controlled airspaces on its legs, looked up on
 * request (airspace-check.ts), so generating stays fast and offline.
 */
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CommonKey, type GeneratorResult, type LegAirspaces } from '@xtour/core';
import { api } from './api-client';
import {
  candidateAirspaces,
  legKey,
  legsToLookUp,
  needsKey,
  type AirspacesByLeg,
  type CandidateAirspaces,
} from './airspace-check';
import { airspaceLimits } from './sight-view';

export interface AirspaceCheck {
  readonly airspaces: readonly CandidateAirspaces[] | undefined;
  readonly noKey: boolean;
  readonly busy: boolean;
  readonly failed: boolean;
  readonly check: () => Promise<void>;
}

export function useAirspaceCheck(result: GeneratorResult | undefined): AirspaceCheck {
  const [byLeg, setByLeg] = useState<AirspacesByLeg>();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setByLeg(undefined);
    setFailed(false);
  }, [result]);
  const check = async (): Promise<void> => {
    if (result === undefined) return;
    setBusy(true);
    setFailed(false);
    try {
      const found = new Map<string, LegAirspaces | null>();
      // One at a time: the server fetches each country once and keeps it.
      for (const { from, to } of legsToLookUp(result.candidates)) {
        found.set(legKey(from, to), await api.legAirspaces(from, to).catch(() => null));
      }
      setByLeg(found);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };
  const noKey = byLeg !== undefined && needsKey(byLeg);
  const airspaces =
    byLeg === undefined || noKey
      ? undefined
      : result?.candidates.map((candidate) => candidateAirspaces(candidate.legs, byLeg));
  return { airspaces, noKey, busy, failed, check };
}

export function AirspaceCheckBar({ check }: { check: AirspaceCheck }) {
  const { t } = useTranslation();
  return (
    <p className="weather-check">
      <button type="button" disabled={check.busy} onClick={() => void check.check()}>
        {t(check.busy ? CommonKey.airspaceChecking : CommonKey.airspaceCheck)}
      </button>
      {check.failed && <span className="error"> {t(CommonKey.airspaceCheckFailed)}</span>}
      {check.noKey && <span className="muted"> {t(CommonKey.airspaceCheckNoKey)}</span>}
    </p>
  );
}

/** One candidate's restricted areas by leg, and how many controlled airspaces. */
export function AirspaceSummary({ found }: { found: CandidateAirspaces }) {
  const { t } = useTranslation();
  return (
    <>
      <p className={found.restricted.length > 0 ? 'warning-text' : 'installed'}>
        {found.restricted.length > 0
          ? t(CommonKey.airspaceCheckRestricted, { count: found.restricted.length })
          : t(CommonKey.airspaceCheckClear)}
        {found.controlled > 0 &&
          ` · ${t(CommonKey.airspaceCheckControlled, { count: found.controlled })}`}
        {found.unknownLegs > 0 &&
          ` · ${t(CommonKey.airspaceCheckUnknown, { count: found.unknownLegs })}`}
      </p>
      {found.restricted.length > 0 && (
        <ul className="weather-legs">
          {found.restricted.map(({ leg, airspace }) => (
            <li key={`${leg}-${airspace.name}`} className="warning-text">
              {t(CommonKey.airspaceCheckLeg, {
                leg: leg + 1,
                name: airspace.name,
                limits: airspaceLimits(airspace),
              })}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
