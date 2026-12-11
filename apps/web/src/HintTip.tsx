/**
 * A field's longer explanation behind a small "i" beside its label: shown
 * while the pointer is over it or it has the keyboard focus (Tab), hidden
 * with Escape. The bubble is placed under the icon and kept inside the
 * window, so a narrow side panel does not cut it.
 */
import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { CommonKey } from '@xtour/core';

const BubbleMaxWidth = 320;
const WindowMargin = 8;
/** A margin on both sides of the bubble. */
const BothSides = 2;
const BelowIcon = 6;

export function HintTip({ children }: { readonly children: ReactNode }) {
  const { t } = useTranslation();
  const id = useId();
  const icon = useRef<HTMLButtonElement>(null);
  const bubble = useRef<HTMLSpanElement>(null);
  const [open, setOpen] = useState(false);
  const [place, setPlace] = useState<{ left: number; top: number }>();

  useLayoutEffect(() => {
    if (!open || icon.current === null) return;
    const at = icon.current.getBoundingClientRect();
    const width = Math.min(BubbleMaxWidth, window.innerWidth - BothSides * WindowMargin);
    const left = Math.max(
      WindowMargin,
      Math.min(at.left, window.innerWidth - width - WindowMargin),
    );
    const height = bubble.current?.offsetHeight ?? 0;
    const below = at.bottom + BelowIcon;
    // Above the icon when there is no room under it.
    const top =
      below + height > window.innerHeight - WindowMargin && at.top - BelowIcon - height > 0
        ? at.top - BelowIcon - height
        : below;
    setPlace({ left, top });
  }, [open]);

  return (
    <span
      className="hint-tip"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        ref={icon}
        type="button"
        className="hint-icon"
        aria-label={t(CommonKey.hintMore)}
        aria-describedby={id}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') setOpen(false);
        }}
        // Inside a label: a click must not tick the checkbox or focus the field.
        onClick={(event) => {
          event.preventDefault();
          setOpen((shown) => !shown);
        }}
      >
        i
      </button>
      <span
        ref={bubble}
        id={id}
        role="tooltip"
        className="hint-bubble"
        hidden={!open}
        style={place === undefined ? undefined : { left: place.left, top: place.top }}
      >
        {children}
      </span>
    </span>
  );
}

/** A label's text with its explanation behind an "i", kept on one line. */
export function LabelText({ text, hint }: { readonly text: ReactNode; readonly hint?: ReactNode }) {
  return (
    <span className="label-line">
      {text}
      {hint !== undefined && <HintTip>{hint}</HintTip>}
    </span>
  );
}
