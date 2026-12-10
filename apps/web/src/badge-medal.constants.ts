/** The drawn pilot's badge: its geometry in its own 72-unit box, and its colours. */
import { BadgeFamily, BadgeTier } from '@xtour/core';

export const Medal = {
  size: 72,
  centre: 36,
  radius: 30,
  /** The face inside the rim. */
  innerRadius: 25,
  iconSize: 22,
  /** The icon sits this much above the middle, to leave room for the dots. */
  iconRaise: 4,
  /** The level dots along the foot. */
  dotY: 53,
  dotRadius: 2.2,
  dotSpacing: 5.5,
  half: 0.5,
  fullTurn: Math.PI * 2,
  quarterTurn: Math.PI / 2,
  coordinateDecimals: 2,
} as const;

/** Corners of each family's shape; 0 is a circle. */
export const FamilyCorners: Readonly<Record<BadgeFamily, number>> = {
  [BadgeFamily.airports]: 0,
  [BadgeFamily.landings]: 0,
  [BadgeFamily.aircraft]: 6,
  [BadgeFamily.geography]: 8,
  [BadgeFamily.conditions]: 10,
  [BadgeFamily.emergencies]: 3,
  [BadgeFamily.endurance]: 5,
  [BadgeFamily.tours]: 4,
  [BadgeFamily.seasonal]: 12,
  [BadgeFamily.hidden]: 7,
};

/** Rim and face of each tier. */
export const TierColours: Readonly<Record<BadgeTier, { rim: string; face: string }>> = {
  [BadgeTier.bronze]: { rim: '#8a5a2b', face: '#c98d54' },
  [BadgeTier.silver]: { rim: '#6f7a85', face: '#c3cbd3' },
  [BadgeTier.gold]: { rim: '#9a7412', face: '#e3b93c' },
  [BadgeTier.platinum]: { rim: '#3f7f91', face: '#a9dde8' },
};
export const LockedColours = { rim: '#9aa0a6', face: '#e4e6e8' } as const;
export const IconColour = '#1f2328';
export const DotColours = { earned: '#1f2328', open: 'rgba(31, 35, 40, 0.25)' } as const;
