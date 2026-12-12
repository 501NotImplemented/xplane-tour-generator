import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ScheduleButtons, type ScheduleReading } from '../ScheduleButtons';

/** The two buttons' markup, the RFD one first. */
function buttons(reading: ScheduleReading | undefined, progress?: string): string[] {
  const html = renderToStaticMarkup(
    createElement(ScheduleButtons, {
      busy: reading !== undefined,
      reading,
      rfdbLabel: 'Random Flight Database',
      openSkyLabel: 'OpenSky',
      progress,
      onRfdb: () => undefined,
      onOpenSky: () => undefined,
    }),
  );
  return html.split('</button>');
}

describe('ScheduleButtons', () => {
  // Reported: clicking Random Flight Database spun OpenSky's button too, and back.
  it('spins only the button whose reading runs', () => {
    const [rfdb, openSky] = buttons('rfdb');
    expect(rfdb).toContain('busy-ring');
    expect(openSky).not.toContain('busy-ring');
    const [rfdb2, openSky2] = buttons('opensky');
    expect(rfdb2).not.toContain('busy-ring');
    expect(openSky2).toContain('busy-ring');
  });

  it('keeps both waiting while either reads, and spins none when idle', () => {
    const [rfdb, openSky] = buttons('opensky');
    expect(rfdb).toContain('disabled');
    expect(openSky).toContain('disabled');
    expect(buttons(undefined).join('')).not.toContain('busy-ring');
  });

  it('shows how far the reading got only while it runs', () => {
    expect(buttons('rfdb', 'Reading 2 of 48').join('')).toContain('Reading 2 of 48');
    expect(buttons(undefined, 'Reading 2 of 48').join('')).not.toContain('Reading 2 of 48');
  });
});
