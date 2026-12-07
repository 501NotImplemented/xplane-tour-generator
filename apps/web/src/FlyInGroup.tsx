/**
 * A fly-in group in the generator's event part (plan, section 3.9): the
 * event tour of the form from several bases, one tour each, saved with a
 * shared tag.
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CommonKey } from '@xtour/core';
import { api } from './api-client';
import { errorText } from './error-text';
import { eventOf, flyInBases, toRequestBody, type GeneratorForm } from './generator-form';

/** Fewer bases make a plain event tour. */
const MinBases = 2;

type FlyInResult = Awaited<ReturnType<typeof api.planFlyIn>>;

export function FlyInGroup({ form }: { form: GeneratorForm }) {
  const { t } = useTranslation();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<FlyInResult>();
  const [error, setError] = useState<string>();
  const bases = flyInBases(text);
  const ready =
    bases.length >= MinBases && eventOf(form).event !== undefined && form.destination.trim() !== '';

  const plan = async (): Promise<void> => {
    setBusy(true);
    setError(undefined);
    setResult(undefined);
    try {
      const first = bases[0] ?? form.departure;
      setResult(await api.planFlyIn(bases, toRequestBody({ ...form, departure: first }, null)));
    } catch (failure) {
      setError(errorText(failure, t));
    } finally {
      setBusy(false);
    }
  };

  return (
    <fieldset className="fly-in-group">
      <legend title={t(CommonKey.generatorFlyInHint)}>{t(CommonKey.generatorFlyIn)}</legend>
      <p className="muted small">{t(CommonKey.generatorFlyInHint)}</p>
      <label>
        {t(CommonKey.generatorFlyInBases)}{' '}
        <input
          value={text}
          placeholder="UKLL EPRZ LZKZ"
          onChange={(change) => setText(change.target.value)}
        />
      </label>{' '}
      <button type="button" disabled={!ready || busy} onClick={() => void plan()}>
        {t(CommonKey.generatorFlyInPlan)}
      </button>
      {result !== undefined && (
        <div className="small">
          <p>{t(CommonKey.generatorFlyInSaved, { count: result.tours.length, tag: result.tag })}</p>
          {result.tours.length > 0 && (
            <ul>
              {result.tours.map((tour) => (
                <li key={tour.tourId}>{tour.name}</li>
              ))}
            </ul>
          )}
          {result.failed.map((entry) => (
            <p key={entry.base} className="error">
              {t(CommonKey.generatorFlyInFailed, entry)}
            </p>
          ))}
        </div>
      )}
      {error !== undefined && <p className="error small">{error}</p>}
    </fieldset>
  );
}
