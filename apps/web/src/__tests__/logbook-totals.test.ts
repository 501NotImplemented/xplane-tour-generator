import { describe, expect, it } from 'vitest';
import { parseXPlaneLogbook } from '@xtour/core';
import { logbookTotals } from '../logbook-totals';

describe('logbookTotals', () => {
  it('sums hours, landings, airports and aircraft types of the logbook', () => {
    const entries = parseXPlaneLogbook(
      [
        '2 270614  EDFE  EDFM   1   0.5   0.5   0.0   0.0   D-EABC  C172',
        '2 270615  EDFM  EDFE   2   1.25  1.25  0.0   0.0   D-EABC  C172',
        '2 270616  EDFE  EDDF   0   0.3   0.3   0.0   0.0   N123AB  PA28',
      ].join('\n'),
    );
    expect(logbookTotals(entries)).toEqual({
      flights: 3,
      hours: 2.1,
      landings: 3,
      airports: 2,
      aircraft: 2,
      since: entries[0]?.date,
      latest: entries[2]?.date,
    });
  });

  it('gives zeros for an empty logbook', () => {
    expect(logbookTotals([])).toMatchObject({ flights: 0, hours: 0, airports: 0 });
  });
});
