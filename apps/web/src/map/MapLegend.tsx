/**
 * The key to the map's colours, in a corner of the map. It reads the same
 * constants the layers are drawn with, so the two cannot drift apart.
 */
import { useState } from 'react';

const WideScreen = '(width >= 860px)';
import { useTranslation } from 'react-i18next';
import { CommonKey } from '@xtour/core';
import { MapColor } from './map.constants';
import type { LegMarks } from './leg-marks';
import { FrameRateCheck, type FrameRateResult } from './frame-rate';

export interface LegendEntry {
  readonly label: CommonKey;
  readonly fill: string;
  /** A coloured ring instead of the white one. */
  readonly ring?: string;
  /** Drawn as a tinted area, not a dot. */
  readonly area?: boolean;
  /** Drawn as a stretch of line. */
  readonly line?: boolean;
}

export const LegendEntries: readonly LegendEntry[] = [
  { label: CommonKey.mapLegendAirport, fill: MapColor.land_airport },
  { label: CommonKey.mapLegendSeaplane, fill: MapColor.seaplane },
  { label: CommonKey.mapLegendHeliport, fill: MapColor.heliport },
  { label: CommonKey.mapLegendClosed, fill: MapColor.closed },
  { label: CommonKey.mapLegendInstalled, fill: MapColor.land_airport, ring: MapColor.installed },
  { label: CommonKey.mapLegendToInstall, fill: MapColor.land_airport, ring: MapColor.toInstall },
  { label: CommonKey.mapLegendCluster, fill: MapColor.cluster },
];

/** Shown while an opened leg puts its marks on the map. */
export const LegMarkLegendEntries: readonly LegendEntry[] = [
  { label: CommonKey.mapLegendSight, fill: MapColor.sight },
  { label: CommonKey.mapLegendReportingPoint, fill: MapColor.reportingPoint },
  { label: CommonKey.mapLegendControlled, fill: MapColor.controlledAirspace, area: true },
  { label: CommonKey.mapLegendRestricted, fill: MapColor.restrictedAirspace, area: true },
  { label: CommonKey.mapLegendOtherAirspace, fill: MapColor.otherAirspace, area: true },
];

/** Shown while a grand tour is drawn whole: the part to fly now, the others, those flown. */
export const GrandTourLegendEntries: readonly LegendEntry[] = [
  { label: CommonKey.mapLegendCurrentPart, fill: MapColor.currentPart, line: true },
  { label: CommonKey.mapLegendOtherParts, fill: MapColor.route, line: true },
  { label: CommonKey.mapLegendFlownParts, fill: MapColor.targetVisited, line: true },
];

/** Shown while the route keeps to a country or region. */
export const AreaLegendEntry: LegendEntry = {
  label: CommonKey.mapLegendArea,
  fill: MapColor.areaLimit,
  area: true,
};

export function MapLegend({
  legMarks,
  area = false,
  grandTour = false,
  onCheckFrameRate,
}: {
  legMarks?: LegMarks;
  /** A grand tour is drawn whole, its current part apart. */
  grandTour?: boolean;
  /** An area limit is outlined on the map. */
  area?: boolean;
  /** Moves the map and times its frames (frame-rate.ts). */
  onCheckFrameRate?: () => Promise<FrameRateResult>;
}) {
  const { t } = useTranslation();
  const [frameRate, setFrameRate] = useState<FrameRateResult | 'running'>();
  // On a narrow screen the legend would cover the map: it starts folded there.
  const [open, setOpen] = useState(() => window.matchMedia(WideScreen).matches);
  return (
    <div className="map-legend">
      <button type="button" className="link" onClick={() => setOpen(!open)} aria-expanded={open}>
        {t(CommonKey.mapLegendTitle)} {open ? '▾' : '▸'}
      </button>
      {open && (
        <ul>
          {[
            ...LegendEntries,
            ...(grandTour ? GrandTourLegendEntries : []),
            ...(area ? [AreaLegendEntry] : []),
            ...(marked(legMarks) ? LegMarkLegendEntries : []),
          ].map((entry) => (
            <li key={entry.label}>
              <span
                className={
                  entry.area === true
                    ? 'swatch area'
                    : entry.line === true
                      ? 'swatch line'
                      : 'swatch'
                }
                style={
                  entry.area === true
                    ? { borderColor: entry.fill, color: entry.fill }
                    : entry.line === true
                      ? { background: entry.fill }
                      : { background: entry.fill, borderColor: entry.ring ?? MapColor.stroke }
                }
              />
              {t(entry.label)}
            </li>
          ))}
        </ul>
      )}
      {open && onCheckFrameRate !== undefined && (
        <p className="frame-rate">
          <button
            type="button"
            className="link"
            disabled={frameRate === 'running'}
            onClick={() => {
              setFrameRate('running');
              onCheckFrameRate().then(setFrameRate, () => setFrameRate(undefined));
            }}
          >
            {t(CommonKey.mapFrameRateCheck)}
          </button>
          {frameRate !== undefined && (
            <span className={frameRate !== 'running' && !frameRate.passed ? 'error' : undefined}>
              {' '}
              {frameRate === 'running'
                ? t(CommonKey.mapFrameRateRunning)
                : t(frameRate.passed ? CommonKey.mapFrameRatePassed : CommonKey.mapFrameRateSlow, {
                    average: frameRate.averageFps,
                    slow: frameRate.slowFps,
                    airports: frameRate.airports,
                    target: FrameRateCheck.targetFps,
                  })}
            </span>
          )}
        </p>
      )}
    </div>
  );
}

function marked(marks: LegMarks | undefined): boolean {
  return (
    marks !== undefined && marks.sights.length + marks.points.length + marks.airspaces.length > 0
  );
}
