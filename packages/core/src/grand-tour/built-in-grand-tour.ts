/**
 * Grand tours that come with the app (plan, section 3.10): routes someone
 * else laid out, read from their guide, ready in the library from the
 * first start. Each stage is a tour of airports; the places on the way
 * that are not airports (a town, a lake, a peak) are its legs' waypoints.
 * The guide's leg table and leg cards become the legs' briefings.
 */
import type { AircraftClassId } from '../generator/generator.constants';

/** A place on a leg's way that is not an airport. */
export interface BuiltInPoint {
  /** Letters and digits, at most 12. */
  readonly ident: string;
  readonly name: string;
  readonly latitude: number;
  readonly longitude: number;
}

/** One row of the guide's leg table, with its leg card where it has one. */
export interface BuiltInLegCard {
  /** The leg's number on the main route. */
  readonly number?: number | undefined;
  /** The ends as the guide names them. */
  readonly from: string;
  readonly to: string;
  readonly region?: string | undefined;
  readonly courseTrue: number;
  readonly courseMagnetic: number;
  readonly distanceNm: number;
  /** At the guide's speed. */
  readonly minutes: number;
  readonly altitude: { readonly minFeet: number; readonly maxFeet: number };
  readonly landmarks?: readonly string[] | undefined;
  /** Out of 5. */
  readonly appeal?: number | undefined;
  /** Out of 5. */
  readonly difficulty?: number | undefined;
  readonly note?: string | undefined;
}

/** A leg of a stage: between two airports, by way of the guide's points. */
export interface BuiltInLeg {
  readonly from: string;
  readonly to: string;
  readonly via?: readonly BuiltInPoint[] | undefined;
  /** The guide's rows this leg flies: more than one where its points are not airports. */
  readonly cards: readonly BuiltInLegCard[];
}

export interface BuiltInStage {
  readonly name: string;
  readonly description: string;
  readonly legs: readonly BuiltInLeg[];
}

export interface BuiltInGrandTour {
  /** Stable: the app remembers by it which were added. */
  readonly id: string;
  readonly name: string;
  /** The guide: its title and version. */
  readonly source: string;
  readonly aircraftClass: AircraftClassId;
  /** The speed the guide's times are worked out for, knots. */
  readonly guideKts: number;
  readonly stages: readonly BuiltInStage[];
}

const MinutesPerHour = 60;
const DegreeDigits = 3;
const MinuteDigits = 2;

const degrees = (value: number): string => `${String(value).padStart(DegreeDigits, '0')}°`;

function duration(minutes: number): string {
  const hours = Math.floor(minutes / MinutesPerHour);
  const rest = minutes % MinutesPerHour;
  return hours === 0 ? `${rest} min` : `${hours} h ${String(rest).padStart(MinuteDigits, '0')} min`;
}

function cardText(card: BuiltInLegCard, guideKts: number): string {
  const title =
    card.number === undefined
      ? `**${card.from} → ${card.to}**`
      : `**Leg ${card.number}: ${card.from} → ${card.to}**`;
  const lines = [card.region === undefined ? title : `${title} — ${card.region}`];
  lines.push(
    `True/Mag ${degrees(card.courseTrue)} / ${degrees(card.courseMagnetic)} · ` +
      `${card.distanceNm.toFixed(1)} NM · ${duration(card.minutes)} at ${guideKts} kt · ` +
      `VFR ${card.altitude.minFeet}–${card.altitude.maxFeet} ft`,
  );
  if (card.landmarks !== undefined && card.landmarks.length > 0) {
    lines.push(`Landmarks: ${card.landmarks.join(', ')}`);
  }
  if (card.appeal !== undefined && card.difficulty !== undefined) {
    lines.push(`Appeal ${card.appeal}/5 · Difficulty ${card.difficulty}/5`);
  }
  if (card.note !== undefined) lines.push(card.note);
  return lines.join('\n\n');
}

/** A leg's briefing in Markdown: the guide's rows and cards for it. */
export function builtInLegBriefing(leg: BuiltInLeg, guideKts: number): string {
  return leg.cards.map((card) => cardText(card, guideKts)).join('\n\n---\n\n');
}
