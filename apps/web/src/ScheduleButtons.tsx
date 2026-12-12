/**
 * The two buttons that read the pilot's schedules: a Random Flight Database
 * file and OpenSky's flight lists. Only the one clicked shows it is busy;
 * both wait while either reads.
 */
import type { ReactNode } from 'react';
import { BusyLabel } from './BusyLabel';

export type ScheduleReading = 'rfdb' | 'opensky';

export function ScheduleButtons({
  busy,
  reading,
  rfdbLabel,
  openSkyLabel,
  progress,
  onRfdb,
  onOpenSky,
}: {
  readonly busy: boolean;
  /** The button whose reading runs, if any. */
  readonly reading: ScheduleReading | undefined;
  readonly rfdbLabel: string;
  readonly openSkyLabel: string;
  /** How far the reading got, shown under the buttons. */
  readonly progress: ReactNode;
  readonly onRfdb: () => void;
  readonly onOpenSky: () => void;
}) {
  return (
    <>
      <button type="button" disabled={busy} onClick={onRfdb}>
        <BusyLabel busy={reading === 'rfdb'}>{rfdbLabel}</BusyLabel>
      </button>{' '}
      <button type="button" disabled={busy} onClick={onOpenSky}>
        <BusyLabel busy={reading === 'opensky'}>{openSkyLabel}</BusyLabel>
      </button>
      {reading !== undefined && progress !== undefined && progress !== null && (
        <p className="muted small" role="status">
          {progress}
        </p>
      )}
    </>
  );
}
