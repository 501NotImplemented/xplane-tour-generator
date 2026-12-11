/**
 * The pilot's badges from their history: every badge's counter is fed the
 * flights and finished tours in the order they happened, and a level is
 * earned by the item that brought the value to its threshold. The same
 * history always gives the same badges, so nothing but the flights (and
 * which badges the pilot has already been told about) needs keeping.
 */
import { BadgeCatalog, mayCount, type BadgeContext, type BadgeItem } from './badge-catalog';
import { BadgeEvidence, BadgeTier, LevelTiers, type BadgeFamily } from './badge.constants';

/** One level reached: when, and by which recorded flight. */
export interface BadgeLevel {
  readonly level: number;
  readonly at: string;
  /** The recorded flight that reached it; null for a logbook line or a finished tour. */
  readonly flightId: string | null;
  readonly evidence: BadgeEvidence;
}

export interface BadgeState {
  readonly id: string;
  readonly family: BadgeFamily;
  readonly hidden: boolean;
  readonly certificate: boolean;
  /** Levels the badge has: 1 for one earned once. */
  readonly levels: number;
  /** The level reached; 0 when not earned yet. */
  readonly level: number;
  readonly tier: BadgeTier | null;
  /** The count, hours or NM so far. */
  readonly value: number;
  /** The threshold of the next level; null at the top. */
  readonly next: number | null;
  /** Every level reached, the first first. */
  readonly earned: readonly BadgeLevel[];
}

/** A badge earned once is gold; a ladder's colour climbs with the level; null before level 1. */
export function badgeTierAt(level: number, levels: number): BadgeTier | null {
  if (level === 0) return null;
  return levels === 1 ? BadgeTier.gold : (LevelTiers[level - 1] ?? null);
}

/** The badge levels one recorded flight reached, each as the badge stood then. */
export function badgesOfFlight(badges: readonly BadgeState[], flightId: string): BadgeState[] {
  return badges.flatMap((badge) =>
    badge.earned
      .filter((earned) => earned.flightId === flightId)
      .map((earned) => ({
        ...badge,
        level: earned.level,
        tier: badgeTierAt(earned.level, badge.levels),
        earned: [earned],
      })),
  );
}

const timeOf = (item: BadgeItem): string => (item.kind === 'flight' ? item.facts.at : item.at);
const ValueDecimals = 10;

/** Every badge of the catalog, with the level the history gives it. */
export function pilotBadges(items: readonly BadgeItem[], context: BadgeContext): BadgeState[] {
  const ordered = items
    .map((item, index) => ({ item, index }))
    .sort((a, b) => timeOf(a.item).localeCompare(timeOf(b.item)) || a.index - b.index)
    .map(({ item }) => item);
  return BadgeCatalog.map((definition) => {
    const counter = definition.counter();
    const earned: BadgeLevel[] = [];
    let value = 0;
    for (const item of ordered) {
      if (!mayCount(definition, item)) continue;
      value = counter(item, context);
      while (
        earned.length < definition.ladder.length &&
        value >= (definition.ladder[earned.length] ?? Number.POSITIVE_INFINITY)
      ) {
        earned.push({
          level: earned.length + 1,
          at: timeOf(item),
          flightId: item.kind === 'flight' ? item.facts.id : null,
          evidence: item.kind === 'flight' ? item.facts.evidence : BadgeEvidence.award,
        });
      }
    }
    const level = earned.length;
    return {
      id: definition.id,
      family: definition.family,
      hidden: definition.hidden,
      certificate: definition.certificate,
      levels: definition.ladder.length,
      level,
      tier: badgeTierAt(level, definition.ladder.length),
      value: Math.round(value * ValueDecimals) / ValueDecimals,
      next: definition.ladder[level] ?? null,
      earned,
    };
  });
}

/** "grass-roots:3": a level of a badge, as the pilot is told about it once. */
export const badgeLevelKey = (id: string, level: number): string => `${id}:${level}`;

/** What the badges page gets: the badges, and what to tell the pilot. */
export interface BadgesResponse {
  /** Every badge but the hidden ones not earned yet. */
  readonly badges: readonly BadgeState[];
  /** Hidden badges still to find. */
  readonly hiddenLeft: number;
  /** Levels reached that the pilot has not been told about. */
  readonly fresh: readonly { readonly id: string; readonly level: number }[];
  /** The first look only: how many badges the history had already earned. */
  readonly alreadyHad: number | null;
}
