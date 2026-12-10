/**
 * A button's text, with a turning ring while its action runs, so the
 * pilot sees which press is being worked on.
 */
import type { ReactNode } from 'react';
import { LoaderCircle } from 'lucide-react';

export function BusyLabel({
  busy,
  children,
}: {
  readonly busy: boolean;
  readonly children: ReactNode;
}) {
  return (
    <>
      {busy && <LoaderCircle aria-hidden="true" className="spin busy-ring" />}
      {children}
    </>
  );
}
