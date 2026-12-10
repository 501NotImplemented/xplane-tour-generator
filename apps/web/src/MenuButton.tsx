/**
 * A button that opens a short list of actions under it ("Export ▾",
 * "More ▾"). Picking one, a click outside or Escape closes it.
 */
import { useEffect, useRef, type ReactNode } from 'react';
import { ChevronDown, LoaderCircle } from 'lucide-react';

export function MenuButton({
  label,
  disabled = false,
  busy = false,
  children,
}: {
  readonly label: string;
  readonly disabled?: boolean;
  /** One of its actions runs: a turning ring in place of the arrow. */
  readonly busy?: boolean;
  /** The actions: buttons and links. */
  readonly children: ReactNode;
}) {
  const menu = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = (event: Event) => {
      const element = menu.current;
      if (element === null || !element.open) return;
      if (event instanceof KeyboardEvent) {
        if (event.key !== 'Escape') return;
        element.open = false;
        element.querySelector('summary')?.focus();
        return;
      }
      if (!element.contains(event.target as Node)) element.open = false;
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', close);
    };
  }, []);
  return (
    <details className="menu-button" ref={menu} data-disabled={disabled || undefined}>
      <summary
        className="button"
        aria-disabled={disabled || undefined}
        onClick={(event) => {
          if (disabled) event.preventDefault();
        }}
      >
        {label}{' '}
        {busy ? (
          <LoaderCircle aria-hidden="true" className="spin menu-chevron" />
        ) : (
          <ChevronDown aria-hidden="true" className="menu-chevron" />
        )}
      </summary>
      <div
        className="menu-list"
        role="group"
        onClick={(event) => {
          // An action was picked: the list closes.
          if ((event.target as HTMLElement).closest('button, a') !== null && menu.current)
            menu.current.open = false;
        }}
      >
        {children}
      </div>
    </details>
  );
}
