/**
 * What an action reports at the foot of the panel: a result that goes
 * away by itself, or an error that waits to be read.
 */
import { ToastHideMs } from './toast.constants';

export interface Note {
  readonly text: string;
  readonly error?: boolean;
  /** Lines under the text: one per file or problem. */
  readonly details?: readonly string[];
}

/** How long the note stays, or undefined while it waits to be closed. */
export function noteLifetime(note: Note): number | undefined {
  return note.error === true || (note.details?.length ?? 0) > 0 ? undefined : ToastHideMs;
}
