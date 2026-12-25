/**
 * What the map says about one airport: the popup of a selected airport and
 * the tooltip shown while the pointer rests on one. Both are built as DOM
 * nodes with `textContent`, because airport names are data, not markup.
 */
import type { TFunction } from 'i18next';
import { CommonKey, type AirportDetail, type LengthUnit } from '@xtour/core';
import { toInstallLines } from '../scenery-folders-view';
import { formatRunway } from '../length-unit';

export const AirportInfoDetail = {
  /** The popup: place, runway, scenery and status. */
  full: 'full',
  /** The hover tooltip: runway and status only. */
  brief: 'brief',
} as const;
export type AirportInfoDetail = (typeof AirportInfoDetail)[keyof typeof AirportInfoDetail];

export function airportTitle(airport: Pick<AirportDetail, 'ident' | 'name'>): string {
  return `${airport.ident} ${airport.name}`;
}

/** The lines under the title, empty ones left out. */
export function airportInfoLines(
  airport: AirportDetail,
  t: TFunction,
  detail: AirportInfoDetail,
  unit: LengthUnit,
): string[] {
  const place = [airport.city, airport.countryName].filter(Boolean).join(', ');
  const runway =
    airport.longestRunwayMeters === null
      ? ''
      : t(CommonKey.mapLongestRunway, {
          length: formatRunway(airport.longestRunwayMeters, unit, t),
        });
  const lines =
    detail === AirportInfoDetail.full
      ? [
          place,
          runway,
          airport.installedScenery ? t(CommonKey.airportsInstalled) : '',
          ...toInstallLines(airport, t),
          airport.gateway3d ? t(CommonKey.airportsGateway3d) : '',
          airport.closed ? t(CommonKey.airportsClosed) : '',
        ]
      : [
          runway,
          ...toInstallLines(airport, t).slice(-1),
          airport.closed ? t(CommonKey.airportsClosed) : '',
        ];
  return lines.filter((line) => line !== '');
}

export function airportInfoElement(
  airport: AirportDetail,
  t: TFunction,
  detail: AirportInfoDetail,
  unit: LengthUnit,
): HTMLElement {
  const root = document.createElement('div');
  root.className = 'airport-popup';
  const title = document.createElement('strong');
  title.textContent = airportTitle(airport);
  root.append(title);
  for (const line of airportInfoLines(airport, t, detail, unit)) {
    const paragraph = document.createElement('div');
    paragraph.textContent = line;
    root.append(paragraph);
  }
  return root;
}
