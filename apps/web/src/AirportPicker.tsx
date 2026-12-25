/**
 * An airport field: the pilot types an ident, or a name, city, ICAO or IATA
 * code and picks one of the airports offered under the field. The field
 * holds the ident picked (or typed).
 */
import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CommonKey, type AirportSummary } from '@xtour/core';
import { api } from './api-client';
import { toInstallLines } from './scenery-folders-view';
import { AirportPickerLimit } from './airport-picker.constants';

export function AirportPicker({
  value,
  onChange,
  required = false,
  placeholder,
  ariaLabel,
  className,
}: {
  readonly value: string;
  readonly onChange: (ident: string) => void;
  readonly required?: boolean;
  readonly placeholder?: string;
  readonly ariaLabel?: string;
  readonly className?: string;
}) {
  const { t } = useTranslation();
  const listId = useId();
  const [found, setFound] = useState<readonly AirportSummary[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  // Only what the pilot types is searched, not an ident picked or set by the form.
  const typed = useRef(false);

  useEffect(() => {
    const query = value.trim();
    if (!typed.current || query.length < AirportPickerLimit.minQuery) {
      setFound([]);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => {
      api
        .searchAirports(query, {}, controller.signal, AirportPickerLimit.results)
        .then((airports) => {
          setFound(airports);
          setActive(-1);
        })
        .catch(() => undefined);
    }, AirportPickerLimit.delayMs);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [value]);

  const pick = (airport: AirportSummary) => {
    typed.current = false;
    onChange(airport.ident);
    setFound([]);
    setOpen(false);
  };

  const shown = open && found.length > 0;
  return (
    <span className={`airport-picker ${className ?? ''}`}>
      <input
        role="combobox"
        aria-expanded={shown}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-label={ariaLabel}
        aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
        className="ident"
        value={value}
        required={required}
        placeholder={placeholder ?? t(CommonKey.airportPickerHint)}
        autoComplete="off"
        spellCheck={false}
        onChange={(event) => {
          typed.current = true;
          setOpen(true);
          onChange(event.target.value);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={(event) => {
          if (!shown) return;
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            const step = event.key === 'ArrowDown' ? 1 : -1;
            setActive((index) => (index + step + found.length) % found.length);
          } else if (event.key === 'Enter' && active >= 0) {
            event.preventDefault();
            const airport = found[active];
            if (airport !== undefined) pick(airport);
          } else if (event.key === 'Escape') {
            setOpen(false);
          }
        }}
      />
      {shown && (
        <ul
          id={listId}
          role="listbox"
          className="airport-picker-list"
          aria-label={t(CommonKey.airportPickerResults)}
        >
          {found.map((airport, index) => (
            <li
              key={airport.ident}
              id={`${listId}-${index}`}
              role="option"
              aria-selected={index === active}
              // Before the field's blur closes the list.
              onMouseDown={(event) => {
                event.preventDefault();
                pick(airport);
              }}
            >
              <code>{airport.ident}</code>
              {airport.iataCode !== null && <code className="muted">{airport.iataCode}</code>}{' '}
              <span>{airport.name}</span>
              {toInstallLines(airport, t)
                .slice(-1)
                .map((line) => (
                  <span key={line} className="warning-text small">
                    {' '}
                    · {line}
                  </span>
                ))}
              {airport.countryName !== null && (
                <span className="muted small"> · {airport.countryName}</span>
              )}
            </li>
          ))}
        </ul>
      )}
    </span>
  );
}
