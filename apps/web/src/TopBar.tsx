/**
 * The bar across the top: the application's name, the sections, what the
 * simulator and the recorder are doing (a click opens the Fly section), and
 * the language.
 */
import { useLayoutEffect, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import {
  BookOpen,
  Languages,
  Map as MapIcon,
  Plane,
  Route,
  Settings,
  TowerControl,
  type LucideIcon,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  Application,
  CommonKey,
  RecorderState,
  type LocalesResponse,
  type RecorderStatus,
  type XPlaneLinkStatus,
} from '@xtour/core';
import { Section, SectionLabels } from './shell.constants';
import { formatXPlaneVersion } from './simulator-view';

const IconSize = 18;
const PercentScale = 100;

const SectionIcons: Readonly<Record<Section, LucideIcon>> = {
  [Section.plan]: Route,
  [Section.tours]: MapIcon,
  [Section.fly]: Plane,
  [Section.flights]: BookOpen,
  [Section.airports]: TowerControl,
  [Section.settings]: Settings,
};

/** "українська", "English": each language in its own words. */
function languageName(locale: string): string {
  const name = new Intl.DisplayNames([locale], { type: 'language' }).of(locale) ?? locale;
  return name.charAt(0).toLocaleUpperCase(locale) + name.slice(1);
}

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
  locales,
  onLanguage,
  attention = [],
}: {
  section: Section;
  onSection: (section: Section) => void;
  xplane: XPlaneLinkStatus | undefined;
  recorder: RecorderStatus | undefined;
  locales: LocalesResponse | undefined;
  onLanguage: (language: string) => void;
  /** Sections with a step still to do: a dot marks them. */
  attention?: readonly Section[];
}) {
  const { t, i18n } = useTranslation();
  const tabs = useRef<HTMLDivElement>(null);
  const sections = Object.values(Section);
  const compact = useCompactSections(tabs, i18n.language);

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
  const simText = connected
    ? t(CommonKey.shellSimOnline, { version: formatXPlaneVersion(xplane.xplaneVersion ?? 0) })
    : t(CommonKey.shellSimOffline);
  const recorderText =
    recorder === undefined
      ? undefined
      : !recording
        ? t(CommonKey.shellRecOff)
        : xplane !== undefined && !xplane.pluginInstalled && !connected
          ? t(CommonKey.shellRecNoPlugin)
          : !connected && recorder.state === RecorderState.idle
            ? t(CommonKey.shellRecWaiting)
            : t(RecorderKeys[recorder.state]);
  return (
    <header className="top-bar">
      <span className="brand">{Application.displayName}</span>
      <div
        className="sections"
        role="tablist"
        aria-label={t(CommonKey.shellSections)}
        data-compact={compact}
        ref={tabs}
        onKeyDown={onKeyDown}
      >
        {sections.map((id) => {
          const Icon = SectionIcons[id];
          const marked = attention.includes(id);
          const label = marked
            ? `${t(SectionLabels[id])} — ${t(CommonKey.shellAttention)}`
            : t(SectionLabels[id]);
          return (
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
              aria-label={label}
              title={label}
            >
              <Icon size={IconSize} strokeWidth={1.75} aria-hidden="true" />
              <span className="section-label">{t(SectionLabels[id])}</span>
              {marked && <span className="attention-dot" aria-hidden="true" />}
            </button>
          );
        })}
      </div>
      <button
        type="button"
        className={`sim-status${connected ? ' connected' : ''}${flying ? ' flying' : ''}`}
        onClick={() => onSection(Section.fly)}
        // In a narrow window only the lamp shows: the words come as a tooltip.
        title={recorderText === undefined ? simText : `${simText} · ${recorderText}`}
      >
        <span className="lamp" aria-hidden="true" />
        <span className="sim-text">{simText}</span>
        <span className="sim-short" aria-hidden="true">
          {t(connected ? CommonKey.shellSimShortOnline : CommonKey.shellSimShortOffline)}
        </span>
        {recorderText !== undefined && (
          <span className="recorder-state sim-text">{recorderText}</span>
        )}
      </button>
      <label className="language-select">
        <Languages size={IconSize} strokeWidth={1.75} aria-hidden="true" />
        <span className="visually-hidden">{t(CommonKey.settingsLanguage)}</span>
        <select value={i18n.language} onChange={(event) => onLanguage(event.target.value)}>
          {(locales?.locales ?? [{ locale: i18n.language, coverage: 1 }]).map((locale) => (
            <option key={locale.locale} value={locale.locale}>
              {languageName(locale.locale)}
              {locale.coverage < 1 ? ` (${Math.round(locale.coverage * PercentScale)}%)` : ''}
            </option>
          ))}
        </select>
      </label>
    </header>
  );
}

/**
 * Whether the sections show only their icons (the open one keeps its
 * name): true while their names do not fit the bar. The width they need
 * with names is remembered, so the names come back once the window is
 * wide enough; a new language measures again.
 */
function useCompactSections(tabs: RefObject<HTMLDivElement | null>, language: string): boolean {
  const [compact, setCompact] = useState(false);
  const fullWidth = useRef(0);
  useLayoutEffect(() => {
    setCompact(false);
    fullWidth.current = 0;
  }, [language]);
  useLayoutEffect(() => {
    const element = tabs.current;
    if (element === null) return undefined;
    const measure = () => {
      if (!compact) {
        if (element.scrollWidth > element.clientWidth) {
          fullWidth.current = element.scrollWidth;
          setCompact(true);
        }
      } else if (fullWidth.current <= element.clientWidth) {
        setCompact(false);
      }
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [tabs, compact]);
  return compact;
}
