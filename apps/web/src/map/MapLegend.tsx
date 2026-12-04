/**
 * The key to the map's colours, in a corner of the map. It reads the same
 * constants the layers are drawn with, so the two cannot drift apart.
 */
import { useState } from 'react';

const WideScreen = '(width >= 860px)';
import { useTranslation } from 'react-i18next';
import { CommonKey } from '@xtour/core';
import { MapColor } from './map.constants';

export interface LegendEntry {
  readonly label: CommonKey;
  readonly fill: string;
  /** A coloured ring instead of the white one. */
  readonly ring?: string;
}

export const LegendEntries: readonly LegendEntry[] = [
  { label: CommonKey.mapLegendAirport, fill: MapColor.land_airport },
  { label: CommonKey.mapLegendSeaplane, fill: MapColor.seaplane },
  { label: CommonKey.mapLegendHeliport, fill: MapColor.heliport },
  { label: CommonKey.mapLegendClosed, fill: MapColor.closed },
  { label: CommonKey.mapLegendInstalled, fill: MapColor.land_airport, ring: MapColor.installed },
  { label: CommonKey.mapLegendCluster, fill: MapColor.cluster },
];

export function MapLegend() {
  const { t } = useTranslation();
  // On a narrow screen the legend would cover the map: it starts folded there.
  const [open, setOpen] = useState(() => window.matchMedia(WideScreen).matches);
  return (
    <div className="map-legend">
      <button type="button" className="link" onClick={() => setOpen(!open)} aria-expanded={open}>
        {t(CommonKey.mapLegendTitle)} {open ? '▾' : '▸'}
      </button>
      {open && (
        <ul>
          {LegendEntries.map((entry) => (
            <li key={entry.label}>
              <span
                className="swatch"
                style={{
                  background: entry.fill,
                  borderColor: entry.ring ?? MapColor.stroke,
                }}
              />
              {t(entry.label)}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
