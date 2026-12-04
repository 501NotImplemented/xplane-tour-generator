/**
 * The bar across the top: the application's name, the sections, and what
 * the simulator and the recorder are doing (a click opens the Fly section).
 */
import { useRef, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Application,
  CommonKey,
  RecorderState,
  type RecorderStatus,
  type XPlaneLinkStatus,
} from '@xtour/core';
import { Section, SectionLabels } from './shell.constants';
import { formatXPlaneVersion } from './simulator-view';

const RecorderKeys: Readonly<Record<RecorderState, CommonKey>> = {
  [RecorderState.idle]: CommonKey.shellRecIdle,
  [RecorderState.taxiOut]: CommonKey.shellRecTaxiOut,
  [RecorderState.airborne]: CommonKey.shellRecAirborne,
  [RecorderState.landingRoll]: CommonKey.shellRecLandingRoll,
};

export function TopBar({
  section,
  onSection,
  xplane,
  recorder,
}: {
  section: Section;
  onSection: (section: Section) => void;
  xplane: XPlaneLinkStatus | undefined;
  recorder: RecorderStatus | undefined;
}) {
  const { t } = useTranslation();
  const tabs = useRef<HTMLDivElement>(null);
  const sections = Object.values(Section);

  // Arrow keys move along the sections, as in any tab list.
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (step === 0) return;
    event.preventDefault();
    const next = sections[(sections.indexOf(section) + step + sections.length) % sections.length];
    if (next === undefined) return;
    onSection(next);
    tabs.current?.querySelector<HTMLButtonElement>(`[data-section="${next}"]`)?.focus();
  };

  const connected = xplane?.connected === true;
  const recording = recorder !== undefined && recorder.enabled;
  const flying = recording && recorder.state !== RecorderState.idle;
  return (
    <header className="top-bar">
      <span className="brand">{Application.displayName}</span>
      <div
        className="sections"
        role="tablist"
        aria-label={t(CommonKey.shellSections)}
        ref={tabs}
        onKeyDown={onKeyDown}
      >
        {sections.map((id) => (
          <button
            key={id}
            type="button"
            role="tab"
            id={`tab-${id}`}
            data-section={id}
            aria-selected={id === section}
            aria-controls={`panel-${id}`}
            tabIndex={id === section ? 0 : -1}
            onClick={() => onSection(id)}
          >
            {t(SectionLabels[id])}
          </button>
        ))}
      </div>
      <button
        type="button"
        className={`sim-status${connected ? ' connected' : ''}${flying ? ' flying' : ''}`}
        onClick={() => onSection(Section.fly)}
      >
        <span className="lamp" aria-hidden="true" />
        <span>
          {connected
            ? t(CommonKey.shellSimOnline, {
                version: formatXPlaneVersion(xplane.xplaneVersion ?? 0),
              })
            : t(CommonKey.shellSimOffline)}
        </span>
        {recorder !== undefined && (
          <span className="recorder-state">
            {recording ? t(RecorderKeys[recorder.state]) : t(CommonKey.shellRecOff)}
          </span>
        )}
      </button>
    </header>
  );
}
