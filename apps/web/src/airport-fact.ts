/**
 * An airport fact of a briefing ({{UKLL runways}}, briefing-facts.ts in the
 * core) as text, from the reader's own airport database, in the words the
 * leg view uses for the same facts.
 */
import { BriefingFactField, CommonKey, type AirportDetail } from '@xtour/core';
import type { TFunction } from 'i18next';
import { api } from './api-client';
import { frequencyLabel, runwaySurfaceKey } from './leg-view';

/** Radio frequencies are read to kilohertz: 118.105. */
const FrequencyDecimals = 3;

export function airportFactText(
  airport: AirportDetail,
  field: BriefingFactField,
  t: TFunction,
): string {
  switch (field) {
    case BriefingFactField.name:
      return `${airport.name} (${airport.ident})`;
    case BriefingFactField.elevation:
      return t(CommonKey.unitLength, {
        length: Math.round(airport.elevationFeet),
        symbol: t(CommonKey.unitFeet),
      });
    case BriefingFactField.runways:
      return airport.runways
        .filter((runway) => runway.kind !== 'helipad')
        .map((runway) =>
          t(CommonKey.legsRunway, {
            name: runway.name,
            length: Math.round(runway.lengthMeters),
            width: Math.round(runway.widthMeters),
            surface: t(runwaySurfaceKey(runway.surface)),
          }),
        )
        .join('; ');
    case BriefingFactField.frequencies:
      return airport.frequencies
        .map(
          (frequency) =>
            `${frequencyLabel(frequency)} ${frequency.megahertz.toFixed(FrequencyDecimals)}`,
        )
        .join(', ');
  }
}

/** One request per airport while the page is open: a briefing may name it often. */
const known = new Map<string, Promise<AirportDetail | undefined>>();

/** The airport database changed: what was asked before may be out of date. */
export function forgetAirportFacts(): void {
  known.clear();
}

export function airportForFact(ident: string): Promise<AirportDetail | undefined> {
  let found = known.get(ident);
  if (found === undefined) {
    found = api.airport(ident).catch(() => {
      known.delete(ident);
      return undefined;
    });
    known.set(ident, found);
  }
  return found;
}
