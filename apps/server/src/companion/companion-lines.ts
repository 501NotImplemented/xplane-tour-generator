/**
 * The companion window inside X-Plane (plan, section 22.1, item 2, slice
 * 2): the same state as the tablet page, as lines of text in the UI
 * language. The plugin only draws them; all wording is decided here.
 */
import {
  LiveRuleState,
  type CompanionBadge,
  type CompanionLeg,
  type SightAround,
  type CompanionStrip,
  type CompanionState,
  type LiveRule,
} from '@xtour/core';
import {
  CompanionLineStyle,
  MaxCompanionLineLength,
  MaxCompanionLines,
  type CompanionMessage,
} from '@xtour/xplane';
import { GroundAhead, type CompanionKey } from './companion.constants';

type Line = CompanionMessage['lines'][number];
const Degrees = '°';
const FrequencyDecimals = 3;
const TimeDigits = 2;
const IsoTimeStart = 11;

function zulu(iso: string): string {
  return `${iso.slice(IsoTimeStart, IsoTimeStart + TimeDigits + 1 + TimeDigits)}Z`;
}

/** "altitude-band" → the rule's name key, "flights.ruleAltitudeBand". */
export function ruleNameKey(rule: LiveRule['rule']): CompanionKey {
  const camel = rule.replace(/(^|-)(\w)/gu, (_, __, letter: string) => letter.toUpperCase());
  return `flights.rule${camel}` as CompanionKey;
}

const RuleStates: Readonly<Record<LiveRuleState, { key: CompanionKey; style: Line['style'] }>> = {
  [LiveRuleState.passing]: { key: 'companion.rulePassing', style: 'ok' },
  [LiveRuleState.broken]: { key: 'companion.ruleBroken', style: 'warn' },
  [LiveRuleState.afterLanding]: { key: 'companion.ruleAfterLanding', style: 'muted' },
  [LiveRuleState.shown]: { key: 'companion.ruleShown', style: 'muted' },
};

function ruleLines(t: (key: CompanionKey) => string, rules: readonly LiveRule[]): Line[] {
  if (rules.length === 0) return [];
  return [
    { text: t('companion.rules'), style: CompanionLineStyle.heading },
    ...rules.map((rule): Line => {
      const state = RuleStates[rule.state];
      const detail = rule.detail === null ? '' : ` (${rule.detail})`;
      return { text: `${t(ruleNameKey(rule.rule))}: ${t(state.key)}${detail}`, style: state.style };
    }),
  ];
}

function legLines(t: (key: CompanionKey) => string, title: string, leg: CompanionLeg): Line[] {
  const lines: Line[] = [
    {
      text: `${title} · ${t('companion.leg')} ${leg.index + 1}: ${leg.from.ident} -> ${leg.to.ident}`,
      style: CompanionLineStyle.heading,
    },
  ];
  if (leg.positioning) lines.push({ text: t('companion.positioning'), style: 'warn' });
  if (leg.timetable !== null) {
    lines.push({ text: `${t('companion.timetable')}: ${leg.timetable}`, style: 'text' });
  }
  lines.push({
    text: `${Math.round(leg.distanceNm)} NM · ${Math.round(leg.courseMagnetic)}${Degrees} · ${leg.minutes} min · ${zulu(leg.departAt)} -> ${zulu(leg.arriveAt)}`,
    style: 'text',
  });
  const to = leg.to;
  const elevation =
    to.elevationFeet === null ? '' : ` · ${t('companion.elevation')} ${to.elevationFeet} ft`;
  lines.push({ text: `${t('companion.to')}: ${to.ident} ${to.name}${elevation}`, style: 'text' });
  if (to.runways.length > 0) {
    const runways = to.runways
      .map((runway) => `${runway.name} (${runway.lengthMeters} m, ${runway.surface})`)
      .join(', ');
    lines.push({ text: `${t('companion.runways')}: ${runways}`, style: 'text' });
  }
  for (const frequency of to.frequencies) {
    lines.push({
      text: `${frequency.kind} ${frequency.megahertz.toFixed(FrequencyDecimals)} ${frequency.name}`,
      style: 'muted',
    });
  }
  if (leg.alternates.length > 0) {
    const alternates = leg.alternates
      .map(
        (alternate) =>
          `${alternate.ident} (${Math.round(alternate.distanceNm)} NM, ${Math.round(alternate.bearingMagnetic)}${Degrees})`,
      )
      .join(' · ');
    lines.push({ text: `${t('companion.alternates')}: ${alternates}`, style: 'text' });
  }
  return lines;
}

const StarText = '*';

/** "** Wawel Castle · 2 o'clock · 4.2 NM · 3 min": a sight near the aircraft. */
export function sightLine(t: (key: CompanionKey) => string, sight: SightAround): string {
  const stars = sight.stars === 0 ? '' : `${StarText.repeat(sight.stars)} `;
  if (sight.over) return `${stars}${sight.name} · ${t('companion.below')}`;
  const clock = t('companion.clock').replace('{{clock}}', String(sight.clock));
  const minutes = sight.minutes === null ? '' : ` · ${sight.minutes} min`;
  return `${stars}${sight.name} · ${clock} · ${sight.distanceNm} NM${minutes}`;
}

function sightLines(t: (key: CompanionKey) => string, sights: readonly SightAround[]): Line[] {
  if (sights.length === 0) return [];
  // How to tell it: only for the first one ahead or below, the window is small.
  const next = sights.find((sight) => sight.over || sight.minutes !== null);
  return [
    { text: t('companion.sights'), style: CompanionLineStyle.heading },
    ...sights.flatMap((sight): Line[] => [
      { text: sightLine(t, sight), style: sight.over ? 'ok' : 'text' },
      ...(sight === next && sight.look !== undefined
        ? [{ text: `  ${sight.look}`, style: CompanionLineStyle.muted }]
        : []),
    ]),
  ];
}

/** "Highest ground ahead: 3,000 ft in 4 NM", a warning when the aircraft clears it by little. */
export function groundAheadLines(
  t: (key: CompanionKey) => string,
  strip: CompanionStrip | undefined,
): Line[] {
  const aircraft = strip?.aircraft ?? null;
  const ahead = strip?.highestAhead ?? null;
  if (strip === undefined || aircraft === null || ahead === null) return [];
  const under = strip.samples.reduce((near, sample) =>
    Math.abs(sample.alongNm - aircraft.alongNm) < Math.abs(near.alongNm - aircraft.alongNm)
      ? sample
      : near,
  );
  const airborne = aircraft.altitudeFeet > under.elevationFeet + GroundAhead.airborneFeet;
  const low = airborne && aircraft.altitudeFeet < ahead.elevationFeet + GroundAhead.clearanceFeet;
  const text = t('companion.groundAhead')
    .replace('{{feet}}', String(ahead.elevationFeet))
    .replace('{{distance}}', String(Math.round(ahead.alongNm - aircraft.alongNm)));
  return [{ text, style: low ? 'warn' : 'muted' }];
}

/** "Greaser", "Crosswind Cowboy 2/3": a badge the last flight earned. */
export function badgeLine(badge: CompanionBadge): string {
  return badge.levels > 1 ? `${badge.name} ${badge.level}/${badge.levels}` : badge.name;
}

function badgeLines(t: (key: CompanionKey) => string, badges: readonly CompanionBadge[]): Line[] {
  if (badges.length === 0) return [];
  return [
    { text: t('companion.newBadges'), style: CompanionLineStyle.heading },
    ...badges.map((badge): Line => ({ text: badgeLine(badge), style: 'ok' })),
  ];
}

/** The window's title and lines, bounded to what the plugin takes. */
export function companionLines(
  state: CompanionState,
  t: (key: CompanionKey) => string,
): Omit<CompanionMessage, 'type'> {
  if (state.tour === null) {
    return {
      title: t('companion.title'),
      lines: [
        { text: t('companion.noTour'), style: CompanionLineStyle.muted },
        ...badgeLines(t, state.newBadges ?? []),
      ].slice(0, MaxCompanionLines),
    };
  }
  const lines: Line[] = [
    {
      text: `${state.tour.completed} / ${state.tour.legs} · ${state.tour.rules.flightRules}`,
      style: 'muted',
    },
  ];
  if (state.flight !== null) {
    lines.push({
      text: `${t('companion.flight')}: ${state.flight.state} · ${state.flight.airborneMinutes} min · ${state.flight.distanceNm} NM`,
      style: 'ok',
    });
  }
  lines.push(...badgeLines(t, state.newBadges ?? []));
  if (state.current === null) lines.push({ text: t('companion.allDone'), style: 'ok' });
  else lines.push(...legLines(t, t('companion.current'), state.current));
  lines.push(...sightLines(t, state.sights ?? []));
  lines.push(...groundAheadLines(t, state.strip));
  lines.push(...ruleLines(t, state.liveRules));
  lines.push({ text: t('companion.weather'), style: 'heading' });
  lines.push({
    text: state.metar === null ? t('companion.noWeather') : state.metar.raw,
    style: state.metar === null ? 'muted' : 'text',
  });
  if (state.next !== null) lines.push(...legLines(t, t('companion.next'), state.next));
  lines.push({ text: t('companion.checklist'), style: 'heading' });
  for (const line of state.checklist) {
    lines.push({
      text: `${line.outcome === null ? '[ ]' : '[x]'} ${line.index + 1}. ${line.from} -> ${line.to}`,
      style: line.outcome === null ? 'text' : 'muted',
    });
  }
  return {
    title: state.tour.name.slice(0, MaxCompanionLineLength),
    lines: lines.slice(0, MaxCompanionLines).map((line) => ({
      ...line,
      text: line.text.slice(0, MaxCompanionLineLength),
    })),
  };
}
