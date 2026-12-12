/**
 * The country filter of the airline list: a text field with its own list of
 * countries, each with how many airlines it has. Chrome's datalist cannot
 * take the theme (white in the night theme, the count on a line of its own),
 * so the list is drawn here.
 */
import { useId, useMemo, useState, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';

export interface CountryOption {
  readonly country: string;
  readonly name: string;
  readonly count: number;
}

const plain = (value: string): string =>
  value.normalize('NFD').replace(/\p{M}/gu, '').trim().toLocaleLowerCase();

/** The countries whose name holds the text; all when the text is a chosen country or empty. */
export function matchingCountries(
  options: readonly CountryOption[],
  text: string,
): readonly CountryOption[] {
  const typed = plain(text);
  if (typed === '' || options.some((option) => plain(option.name) === typed)) return options;
  return options.filter((option) => plain(option.name).includes(typed));
}

export function CountryCombobox({
  options,
  text,
  placeholder,
  label,
  onText,
  onChoose,
}: {
  readonly options: readonly CountryOption[];
  readonly text: string;
  readonly placeholder: string;
  readonly label: string;
  /** Typing: the text as it stands. */
  readonly onText: (text: string) => void;
  /** A country picked from the list. */
  readonly onChoose: (option: CountryOption) => void;
}) {
  const { i18n } = useTranslation();
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const shown = useMemo(() => matchingCountries(options, text), [options, text]);

  const choose = (option: CountryOption) => {
    onChoose(option);
    setOpen(false);
    setActive(-1);
  };
  const keyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      setOpen(true);
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setActive((now) => Math.max(0, Math.min(shown.length - 1, now + step)));
    } else if (event.key === 'Enter' && open && shown[active] !== undefined) {
      event.preventDefault();
      choose(shown[active]);
    } else if (event.key === 'Escape') {
      setOpen(false);
      setActive(-1);
    }
  };

  return (
    <span className="combo">
      <input
        type="search"
        className="airline-country-filter"
        role="combobox"
        aria-label={label}
        aria-expanded={open && shown.length > 0}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
        value={text}
        placeholder={placeholder}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={keyDown}
        onChange={(change) => {
          onText(change.target.value);
          setOpen(true);
          setActive(-1);
        }}
      />
      {open && shown.length > 0 && (
        <ul className="combo-list" role="listbox" id={listId}>
          {shown.map((option, index) => (
            <li
              key={option.country}
              id={`${listId}-${index}`}
              role="option"
              aria-selected={index === active}
              // Before the field's blur closes the list.
              onMouseDown={(event) => {
                event.preventDefault();
                choose(option);
              }}
              onMouseEnter={() => setActive(index)}
            >
              <span>{option.name}</span>
              <span className="combo-count">{option.count.toLocaleString(i18n.language)}</span>
            </li>
          ))}
        </ul>
      )}
    </span>
  );
}
