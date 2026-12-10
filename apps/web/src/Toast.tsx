/**
 * The note at the foot of the panel: what the pressed button did. It is
 * seen wherever the page is scrolled, unlike a line at the top of a card.
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';
import { CommonKey } from '@xtour/core';
import { noteLifetime, type Note } from './toast-note';

interface Toasts {
  readonly note: Note | undefined;
  /** Shows the note, or with undefined takes the last one away. */
  readonly show: (note: Note | undefined) => void;
}

const ToastContext = createContext<Toasts>({ note: undefined, show: () => undefined });

export function ToastProvider({ children }: { readonly children: ReactNode }) {
  const [note, setNote] = useState<Note>();
  const show = useCallback((next: Note | undefined) => setNote(next), []);
  const value = useMemo(() => ({ note, show }), [note, show]);
  return <ToastContext.Provider value={value}>{children}</ToastContext.Provider>;
}

/** Shows a note at the foot of the panel. */
export function useToast(): (note: Note | undefined) => void {
  return useContext(ToastContext).show;
}

/** Placed last in the panel: it keeps to the panel's foot. */
export function ToastHost() {
  const { t } = useTranslation();
  const { note, show } = useContext(ToastContext);
  useEffect(() => {
    if (note === undefined) return;
    const lifetime = noteLifetime(note);
    if (lifetime === undefined) return;
    const timer = setTimeout(() => show(undefined), lifetime);
    return () => clearTimeout(timer);
  }, [note, show]);
  return (
    <div className="toast-host" role={note?.error === true ? 'alert' : 'status'}>
      {note !== undefined && (
        <div className={note.error === true ? 'toast error' : 'toast'}>
          <div className="toast-text">
            {note.text}
            {note.details !== undefined && note.details.length > 0 && (
              <ul>
                {note.details.map((detail, index) => (
                  <li key={index}>{detail}</li>
                ))}
              </ul>
            )}
          </div>
          <button
            type="button"
            className="icon-button toast-close"
            aria-label={t(CommonKey.toastClose)}
            title={t(CommonKey.toastClose)}
            onClick={() => show(undefined)}
          >
            <X aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}
