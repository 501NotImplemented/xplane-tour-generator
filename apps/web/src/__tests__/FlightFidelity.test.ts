import { describe, expect, it } from 'vitest';
import type { TFunction } from 'i18next';
import { FidelityLeftOut, FidelityPart } from '@xtour/core';
import { fidelityLeftOutText, fidelityPartText } from '../FlightFidelity';

// Shows the key and its values, so the test sees what goes into each line.
const t = ((key: string, values?: Record<string, unknown>) =>
  values === undefined ? key : `${key} ${JSON.stringify(values)}`) as unknown as TFunction;

describe('route fidelity lines', () => {
  it('writes a part with its numbers, and the waypoints missed', () => {
    expect(
      fidelityPartText({ part: FidelityPart.lateral, score: 44, meanNm: 6.04, maxNm: 7 }, t),
    ).toBe('flights.fidelityLateral {"mean":"6.0","max":"7.0","score":44}');
    expect(
      fidelityPartText(
        { part: FidelityPart.waypoints, score: 50, passed: 1, total: 2, missed: ['ROMIS'] },
        t,
      ),
    ).toContain('flights.fidelityMissed {"idents":"ROMIS"}');
  });

  it('says why a part was left out', () => {
    expect(
      fidelityLeftOutText(
        { part: FidelityPart.speed, score: null, leftOut: FidelityLeftOut.noSpeedReference },
        t,
      ),
    ).toBe('flights.fidelityNoSpeed {"part":"flights.fidelityPartSpeed"}');
  });
});
