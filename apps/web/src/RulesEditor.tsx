/**
 * Rule editing in the Tour Editor (Phase 3): the tour's rules under the
 * rules list, a leg's rules in its opened row. Folded until opened, so the
 * tour view stays a view for a pilot who only flies.
 */
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  CommonKey,
  FlightRules,
  LegOrder,
  type LegRules,
  type TourLeg,
  type TourRules,
  type TourWaypoint,
} from '@xtour/core';
import { api } from './api-client';
import {
  DiversionChoice,
  legRulesForm,
  legRulesFromForm,
  tourRulesForm,
  tourRulesFromForm,
  waypointLines,
  type FormError,
  type LegRulesForm,
  type TourRulesForm,
} from './rule-form';

/** The leg form's number fields. */
type NumberKey =
  'minFeet' | 'maxFeet' | 'speedKts' | 'speedBelowFeet' | 'timeLimitMinutes' | 'maxTouchdownFpm';

const DiversionKeys: Record<DiversionChoice, CommonKey> = {
  [DiversionChoice.tour]: CommonKey.rulesFormDiversionTour,
  [DiversionChoice.completed]: CommonKey.rulesFormDiversionCompleted,
  [DiversionChoice.partial]: CommonKey.rulesFormDiversionPartial,
  [DiversionChoice.refly]: CommonKey.rulesFormDiversionRefly,
  [DiversionChoice.none]: CommonKey.rulesFormDiversionNone,
};

const FlightRulesKeys: Record<FlightRules, string | CommonKey> = {
  [FlightRules.vfr]: 'VFR',
  [FlightRules.ifr]: 'IFR',
  [FlightRules.any]: CommonKey.rulesFormFlightRulesAny,
};

function useErrorText(): (error: FormError) => string {
  const { t } = useTranslation();
  return (error) =>
    t(error.key, {
      field: error.field === undefined ? '' : t(error.field),
      line: error.line ?? '',
    });
}

function Field({ label, children }: { label: CommonKey; children: ReactNode }) {
  const { t } = useTranslation();
  return (
    <label>
      <span>{t(label)}</span>
      {children}
    </label>
  );
}

function DiversionSelect({
  value,
  withTour,
  onChange,
}: {
  value: DiversionChoice;
  withTour: boolean;
  onChange: (value: DiversionChoice) => void;
}) {
  const { t } = useTranslation();
  const choices = Object.values(DiversionChoice).filter(
    (choice) => withTour || choice !== DiversionChoice.tour,
  );
  return (
    <select value={value} onChange={(event) => onChange(event.target.value as DiversionChoice)}>
      {choices.map((choice) => (
        <option key={choice} value={choice}>
          {t(DiversionKeys[choice])}
        </option>
      ))}
    </select>
  );
}

export function TourRulesEditor({
  rules,
  busy,
  onSave,
}: {
  rules: TourRules;
  busy: boolean;
  onSave: (rules: TourRules) => Promise<void>;
}) {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const [form, setForm] = useState<TourRulesForm>(() => tourRulesForm(rules));
  const [error, setError] = useState<string>();
  const set = <K extends keyof TourRulesForm>(key: K, value: TourRulesForm[K]) =>
    setForm((current) => ({ ...current, [key]: value }));

  return (
    <details className="rules-editor">
      <summary>{t(CommonKey.rulesFormEditTour)}</summary>
      <form
        className="rules-form"
        onSubmit={(event) => {
          event.preventDefault();
          const result = tourRulesFromForm(form, rules);
          if (!result.ok) {
            setError(errorText(result.error));
            return;
          }
          setError(undefined);
          void onSave(result.value);
        }}
      >
        <Field label={CommonKey.rulesFormLegOrder}>
          <select
            value={form.legOrder}
            onChange={(event) => set('legOrder', event.target.value as LegOrder)}
          >
            <option value={LegOrder.inOrder}>{t(CommonKey.rulesFormInOrder)}</option>
            <option value={LegOrder.anyOrder}>{t(CommonKey.rulesFormAnyOrder)}</option>
          </select>
        </Field>
        <Field label={CommonKey.rulesFormDiversion}>
          <DiversionSelect
            value={form.diversion}
            withTour={false}
            onChange={(value) => set('diversion', value)}
          />
        </Field>
        <Field label={CommonKey.rulesFormFlightRules}>
          <select
            value={form.flightRules}
            onChange={(event) => set('flightRules', event.target.value as FlightRules)}
          >
            {Object.values(FlightRules).map((value) => (
              <option key={value} value={value}>
                {t(FlightRulesKeys[value])}
              </option>
            ))}
          </select>
        </Field>
        <label className="wide checkbox">
          <input
            type="checkbox"
            checked={form.teleportDetection}
            onChange={(event) => set('teleportDetection', event.target.checked)}
          />{' '}
          {t(CommonKey.rulesFormTeleport)}
        </label>
        <label className="wide checkbox" title={t(CommonKey.rulesFormCustomsHint)}>
          <input
            type="checkbox"
            checked={form.customs}
            onChange={(event) => set('customs', event.target.checked)}
          />{' '}
          {t(CommonKey.rulesFormCustoms)}
        </label>
        <Field label={CommonKey.rulesFormValidFrom}>
          <input
            type="date"
            value={form.validFrom}
            onChange={(event) => set('validFrom', event.target.value)}
          />
        </Field>
        <Field label={CommonKey.rulesFormValidTo}>
          <input
            type="date"
            value={form.validTo}
            onChange={(event) => set('validTo', event.target.value)}
          />
        </Field>
        <Field label={CommonKey.rulesFormIcaoTypes}>
          <input
            value={form.icaoTypes}
            placeholder="C172, PA28"
            onChange={(event) => set('icaoTypes', event.target.value)}
          />
        </Field>
        <Field label={CommonKey.rulesFormMaxMtow}>
          <input
            inputMode="numeric"
            value={form.maxMtowKg}
            onChange={(event) => set('maxMtowKg', event.target.value)}
          />
        </Field>
        <span className="wide">
          <Field label={CommonKey.rulesFormCategories}>
            <input
              value={form.categories}
              onChange={(event) => set('categories', event.target.value)}
            />
          </Field>
        </span>
        {error !== undefined && <p className="wide error">{error}</p>}
        <p className="wide">
          <button type="submit" disabled={busy}>
            {t(CommonKey.rulesFormSave)}
          </button>
        </p>
      </form>
    </details>
  );
}

/** Waypoint lines as points: idents looked up (kept ones keep their place). */
async function resolveWaypoints(
  text: string,
  kept: readonly TourWaypoint[],
): Promise<{ waypoints: TourWaypoint[] } | { error: FormError }> {
  const parsed = waypointLines(text);
  if (!parsed.ok) return { error: parsed.error };
  const waypoints: TourWaypoint[] = [];
  for (const line of parsed.value) {
    if (!('ident' in line)) {
      waypoints.push({
        ident: null,
        name: null,
        latitude: line.latitude,
        longitude: line.longitude,
        radiusNm: line.radiusNm,
      });
      continue;
    }
    const known = kept.find((waypoint) => waypoint.ident?.toUpperCase() === line.ident);
    if (known !== undefined && line.action === undefined) {
      waypoints.push({
        ident: known.ident,
        name: known.name,
        latitude: known.latitude,
        longitude: known.longitude,
        radiusNm: line.radiusNm,
      });
      continue;
    }
    const airport = await api.airport(line.ident);
    if (airport === undefined) {
      return {
        error: {
          key:
            line.action !== undefined
              ? CommonKey.rulesFormActionAirport
              : CommonKey.rulesFormUnknownWaypoint,
          line: line.line,
        },
      };
    }
    waypoints.push({
      ident: airport.ident,
      name: airport.name,
      latitude: airport.latitude,
      longitude: airport.longitude,
      radiusNm: line.radiusNm,
      ...(line.action === undefined ? {} : { action: line.action }),
    });
  }
  return { waypoints };
}

export function LegRulesEditor({
  leg,
  busy,
  onSave,
}: {
  leg: TourLeg;
  busy: boolean;
  onSave: (rules: LegRules | null, waypoints: TourWaypoint[]) => Promise<void>;
}) {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const [form, setForm] = useState<LegRulesForm>(() => legRulesForm(leg));
  const [error, setError] = useState<string>();
  const set = <K extends keyof LegRulesForm>(key: K, value: LegRulesForm[K]) =>
    setForm((current) => ({ ...current, [key]: value }));
  const number = (key: NumberKey, label: CommonKey) => (
    <Field label={label}>
      <input
        inputMode="numeric"
        value={form[key]}
        onChange={(event) => set(key, event.target.value)}
      />
    </Field>
  );

  return (
    <details className="rules-editor">
      <summary>{t(CommonKey.rulesFormEditLeg)}</summary>
      <form
        className="rules-form"
        onSubmit={(event) => {
          event.preventDefault();
          const rules = legRulesFromForm(form);
          if (!rules.ok) {
            setError(errorText(rules.error));
            return;
          }
          void (async () => {
            const resolved = await resolveWaypoints(form.waypoints, leg.waypoints);
            if ('error' in resolved) {
              setError(errorText(resolved.error));
              return;
            }
            setError(undefined);
            await onSave(rules.value, resolved.waypoints);
          })();
        }}
      >
        {number('minFeet', CommonKey.rulesFormAltitudeMin)}
        {number('maxFeet', CommonKey.rulesFormAltitudeMax)}
        {number('speedKts', CommonKey.rulesFormSpeed)}
        {number('speedBelowFeet', CommonKey.rulesFormSpeedBelow)}
        <Field label={CommonKey.rulesFormWindowFrom}>
          <input
            type="time"
            value={form.windowFrom}
            onChange={(event) => set('windowFrom', event.target.value)}
          />
        </Field>
        <Field label={CommonKey.rulesFormWindowTo}>
          <input
            type="time"
            value={form.windowTo}
            onChange={(event) => set('windowTo', event.target.value)}
          />
        </Field>
        {number('timeLimitMinutes', CommonKey.rulesFormTimeLimit)}
        {number('maxTouchdownFpm', CommonKey.rulesFormTouchdown)}
        <Field label={CommonKey.rulesFormDiversion}>
          <DiversionSelect
            value={form.diversion}
            withTour
            onChange={(value) => set('diversion', value)}
          />
        </Field>
        <Field label={CommonKey.rulesFormRoute}>
          <input
            value={form.routeString}
            placeholder="DCT"
            onChange={(event) => set('routeString', event.target.value)}
          />
        </Field>
        <span className="wide">
          <Field label={CommonKey.rulesFormWaypoints}>
            <textarea
              rows={3}
              value={form.waypoints}
              onChange={(event) => set('waypoints', event.target.value)}
            />
          </Field>
          <small className="muted">{t(CommonKey.rulesFormWaypointsHint)}</small>
        </span>
        {error !== undefined && <p className="wide error">{error}</p>}
        <p className="wide">
          <button type="submit" disabled={busy}>
            {t(CommonKey.rulesFormSave)}
          </button>
        </p>
      </form>
    </details>
  );
}
