/**
 * Confirmations in the page's own dialog instead of the browser's: the
 * question, the action named on its button, and Cancel. `useConfirm()`
 * returns a function that resolves to true when the user confirms.
 */
import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { CommonKey } from '@xtour/core';

export interface ConfirmRequest {
  readonly message: string;
  /** The action, as the button says it: "Delete", "Install". */
  readonly action: string;
  /** Destructive actions are drawn in the warning colour. */
  readonly danger?: boolean | undefined;
}

type Confirm = (request: ConfirmRequest) => Promise<boolean>;

const ConfirmContext = createContext<Confirm>(() => Promise.resolve(false));

export function useConfirm(): Confirm {
  return useContext(ConfirmContext);
}

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const dialog = useRef<HTMLDialogElement>(null);
  const [request, setRequest] = useState<ConfirmRequest>();
  const cancelButton = useRef<HTMLButtonElement>(null);
  const actionButton = useRef<HTMLButtonElement>(null);
  const resolver = useRef<((confirmed: boolean) => void) | undefined>(undefined);

  const confirm = useCallback<Confirm>((next) => {
    resolver.current?.(false);
    setRequest(next);
    dialog.current?.showModal();
    // The safe choice keeps the focus for destructive actions.
    (next.danger === true ? cancelButton : actionButton).current?.focus();
    return new Promise<boolean>((resolve) => {
      resolver.current = resolve;
    });
  }, []);

  const finish = (confirmed: boolean): void => {
    resolver.current?.(confirmed);
    resolver.current = undefined;
    dialog.current?.close();
  };

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      <dialog
        ref={dialog}
        className="confirm"
        aria-labelledby="confirm-message"
        // Escape closes the dialog: that is a Cancel.
        onClose={() => finish(false)}
      >
        <p id="confirm-message">{request?.message}</p>
        <div className="confirm-buttons">
          <button type="button" ref={cancelButton} onClick={() => finish(false)}>
            {t(CommonKey.dialogCancel)}
          </button>
          <button
            type="button"
            ref={actionButton}
            className={request?.danger === true ? 'danger' : 'primary'}
            onClick={() => finish(true)}
          >
            {request?.action}
          </button>
        </div>
      </dialog>
    </ConfirmContext.Provider>
  );
}
