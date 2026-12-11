/**
 * Places to eat at the fields of a $100 hamburger: looked up in
 * OpenStreetMap only when the pilot presses the button, one field at a
 * time, and shown under each candidate. "Known to OpenStreetMap" is all it
 * means: opening hours are the pilot's to check.
 */
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  CommonKey,
  EateryKind,
  RouteTopology,
  type FieldFood,
  type GeneratorResult,
  type RouteCandidate,
} from '@xtour/core';
import { api } from './api-client';

/** Home, the field and home again. */
const OutAndBackAirports = 3;
const MetersPerKilometer = 1000;

const KindKey: Readonly<Record<EateryKind, CommonKey>> = {
  [EateryKind.restaurant]: CommonKey.foodKindRestaurant,
  [EateryKind.cafe]: CommonKey.foodKindCafe,
  [EateryKind.fastFood]: CommonKey.foodKindFastFood,
  [EateryKind.pub]: CommonKey.foodKindPub,
  [EateryKind.biergarten]: CommonKey.foodKindBiergarten,
  [EateryKind.foodCourt]: CommonKey.foodKindFoodCourt,
};

/** The field an out-and-back candidate goes to; undefined for any other route. */
export function turnField(candidate: RouteCandidate, topology: RouteTopology): string | undefined {
  if (topology !== RouteTopology.radialLoop) return undefined;
  if (candidate.airports.length !== OutAndBackAirports) return undefined;
  return candidate.airports[1]?.ident;
}

/** The fields of a run worth asking about: every candidate an out-and-back. */
export function turnFields(result: GeneratorResult | undefined): string[] {
  if (result === undefined || result.candidates.length === 0) return [];
  const fields = result.candidates.map((candidate) =>
    turnField(candidate, result.request.topology),
  );
  return fields.every((field) => field !== undefined) ? [...new Set(fields)] : [];
}

export interface FoodCheck {
  /** By field ident, once looked up. */
  readonly food: ReadonlyMap<string, FieldFood> | undefined;
  readonly fields: readonly string[];
  readonly busy: boolean;
  readonly failed: boolean;
  readonly check: () => Promise<void>;
}

export function useFieldFood(result: GeneratorResult | undefined): FoodCheck {
  const { i18n } = useTranslation();
  const [food, setFood] = useState<ReadonlyMap<string, FieldFood>>();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFood(undefined);
    setFailed(false);
  }, [result]);
  const fields = turnFields(result);
  const check = async (): Promise<void> => {
    setBusy(true);
    setFailed(false);
    const found = new Map<string, FieldFood>();
    try {
      // One field a request, shown as each comes: Overpass can take half a minute.
      for (const ident of fields) {
        const answer = await api.fieldFood([ident], i18n.language);
        for (const field of answer.fields) found.set(field.ident, field);
        setFood(new Map(found));
      }
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };
  return { food, fields, busy, failed, check };
}

/** The button under the candidates, only for a run of out-and-backs. */
export function FieldFoodBar({ check }: { check: FoodCheck }) {
  const { t } = useTranslation();
  if (check.fields.length === 0) return null;
  return (
    <div className="weather-check">
      <p>
        <button type="button" disabled={check.busy} onClick={() => void check.check()}>
          {t(check.busy ? CommonKey.foodLooking : CommonKey.foodLook)}
        </button>
        {check.failed && <span className="error"> {t(CommonKey.foodFailed)}</span>}
      </p>
      <p className="muted small">{t(CommonKey.foodHint)}</p>
    </div>
  );
}

/** What is known to eat at one candidate's field. */
export function FieldFoodLine({ food }: { food: FieldFood }) {
  const { t, i18n } = useTranslation();
  if (food.eateries.length === 0) return <p className="muted">{t(CommonKey.foodNone)}</p>;
  const distance = (meters: number): string =>
    meters < MetersPerKilometer
      ? t(CommonKey.foodMeters, { meters })
      : t(CommonKey.foodKilometers, {
          kilometers: (meters / MetersPerKilometer).toLocaleString(i18n.language, {
            maximumFractionDigits: 1,
          }),
        });
  return (
    <p className="field-food">
      {t(CommonKey.foodTitle)}{' '}
      {food.eateries.map((eatery, index) => (
        <span key={eatery.osm}>
          {index > 0 && ' · '}
          <a href={`https://www.openstreetmap.org/${eatery.osm}`} target="_blank" rel="noreferrer">
            {eatery.name}
          </a>{' '}
          <span className="muted">
            ({t(KindKey[eatery.kind])}, {distance(eatery.distanceMeters)})
          </span>
        </span>
      ))}
    </p>
  );
}
