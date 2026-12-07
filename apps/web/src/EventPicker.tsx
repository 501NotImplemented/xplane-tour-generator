/**
 * "From the calendar" in the generator's event part (plan, section 3.9):
 * the built-in catalog and the pilot's own events. Choosing one fills the
 * destination, the event's name, website and dates; the pilot keeps the
 * event in the form in their own list, or removes one of their own.
 */
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CommonKey, type CatalogEvent } from '@xtour/core';
import { api } from './api-client';
import { errorText } from './error-text';
import { isOwnEvent, ownEventOf, type GeneratorForm } from './generator-form';

export function EventPicker({
  form,
  onPick,
}: {
  form: GeneratorForm;
  onPick: (event: CatalogEvent) => void;
}) {
  const { t } = useTranslation();
  const [events, setEvents] = useState<CatalogEvent[]>([]);
  const [chosenId, setChosenId] = useState('');
  const [error, setError] = useState<string>();
  const load = (): void => {
    api.eventCatalog().then(
      (list) => setEvents(list.events),
      (failure: unknown) => setError(errorText(failure, t)),
    );
  };
  useEffect(load, []);

  const chosen = events.find((event) => event.id === chosenId);
  const own = events.filter(isOwnEvent);
  const catalog = events.filter((event) => !isOwnEvent(event));
  const dated = catalog.filter((event) => event.startDate !== undefined);
  const undated = catalog.filter((event) => event.startDate === undefined);
  const keepable = ownEventOf(form);

  const option = (event: CatalogEvent) => (
    <option key={event.id} value={event.id}>
      {event.name} — {event.ident}
      {event.startDate === undefined ? '' : ` (${event.startDate} – ${event.endDate ?? ''})`}
    </option>
  );

  const keep = async (): Promise<void> => {
    if (keepable === undefined) return;
    setError(undefined);
    try {
      const added = await api.addEvent(keepable);
      setChosenId(added.id);
      load();
    } catch (failure) {
      setError(errorText(failure, t));
    }
  };

  const remove = async (): Promise<void> => {
    if (chosen === undefined) return;
    setError(undefined);
    try {
      await api.removeEvent(chosen.id);
      setChosenId('');
      load();
    } catch (failure) {
      setError(errorText(failure, t));
    }
  };

  return (
    <div className="event-picker">
      <label>
        {t(CommonKey.generatorEventCalendar)}{' '}
        <select
          value={chosenId}
          onChange={(change) => {
            setChosenId(change.target.value);
            const event = events.find((entry) => entry.id === change.target.value);
            if (event !== undefined) onPick(event);
          }}
        >
          <option value="">{t(CommonKey.generatorEventCalendarNone)}</option>
          {own.length > 0 && (
            <optgroup label={t(CommonKey.generatorEventOwn)}>{own.map(option)}</optgroup>
          )}
          {dated.length > 0 && (
            <optgroup label={t(CommonKey.generatorEventDated)}>{dated.map(option)}</optgroup>
          )}
          {undated.length > 0 && (
            <optgroup label={t(CommonKey.generatorEventUndated)}>{undated.map(option)}</optgroup>
          )}
        </select>
      </label>{' '}
      <button type="button" disabled={keepable === undefined} onClick={() => void keep()}>
        {t(CommonKey.generatorEventKeep)}
      </button>
      {chosen !== undefined && isOwnEvent(chosen) && (
        <>
          {' '}
          <button type="button" onClick={() => void remove()}>
            {t(CommonKey.generatorEventRemove)}
          </button>
        </>
      )}
      {chosen !== undefined && (
        <p className="muted small">
          {chosen.recurrence !== '' &&
            t(CommonKey.generatorEventUsually, { when: chosen.recurrence })}
          {chosen.startDate === undefined && <> {t(CommonKey.generatorEventDatesNeeded)}</>}
          {chosen.note !== undefined && <> {chosen.note}</>}
          {chosen.arrivalCheckedOn !== undefined && (
            <> {t(CommonKey.generatorEventArrivalChecked, { date: chosen.arrivalCheckedOn })}</>
          )}
          {chosen.source !== null && (
            <>
              {' '}
              <a href={chosen.source.url} target="_blank" rel="noreferrer">
                {chosen.source.name}
              </a>
            </>
          )}
        </p>
      )}
      {error !== undefined && <p className="error small">{error}</p>}
    </div>
  );
}
