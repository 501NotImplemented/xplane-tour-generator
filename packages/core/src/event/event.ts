/**
 * Event Destination Tours (plan, section 3.9): a tour that arrives at an
 * airshow, a fly-in or a festival before it opens. The pilot names the
 * event, its airport and its dates (with the official website); the
 * generator plans the route so the last leg lands before the first day.
 *
 * Nothing about an event is invented: its name, dates and link come from
 * the pilot (or, later, a curated catalog with sources).
 */

/** An event a tour flies to, as the pilot gave it. */
export interface TourEvent {
  readonly name: string;
  /** The official website; null when none was given. */
  readonly url: string | null;
  /** The first and last day, `YYYY-MM-DD`, the event's local dates. */
  readonly startDate: string;
  readonly endDate: string;
  /**
   * The arrival procedure of that year (a NOTAM, the organiser's arrival
   * page), as a link only: the procedure itself is never reproduced.
   */
  readonly arrivalUrl?: string | undefined;
  /**
   * Airports near the event that take its overflow traffic, as the
   * organiser or the year's NOTAM lists them: first among the last leg's
   * alternates.
   */
  readonly alternates?: readonly string[] | undefined;
}

const MsPerDay = 86_400_000;
const DatePattern = /^\d{4}-\d{2}-\d{2}$/;

/** The first moment of a day, UTC. */
const dayStart = (date: string): number => Date.parse(`${date}T00:00:00Z`);

/** True when the dates read as `YYYY-MM-DD` and the event does not end before it starts. */
export function validEventDates(event: Pick<TourEvent, 'startDate' | 'endDate'>): boolean {
  return (
    DatePattern.test(event.startDate) &&
    DatePattern.test(event.endDate) &&
    !Number.isNaN(dayStart(event.startDate)) &&
    !Number.isNaN(dayStart(event.endDate)) &&
    dayStart(event.endDate) >= dayStart(event.startDate)
  );
}

/**
 * Whole days a landing at `arriveAt` comes too late for the event: 0 when
 * it lands before the first day begins (UTC), else the days to move the
 * whole tour earlier.
 */
export function daysLate(arriveAt: string, startDate: string): number {
  const late = Date.parse(arriveAt) - dayStart(startDate);
  return late <= 0 ? 0 : Math.ceil(late / MsPerDay);
}

/** The time moved by whole days (negative: earlier). */
export function shiftDays(at: string, days: number): string {
  return new Date(Date.parse(at) + days * MsPerDay).toISOString();
}

/** Where a planned or flown day stands to the event. */
export const EventTiming = {
  /** Before the event: arriving for it. */
  before: 'before',
  during: 'during',
  /** After the last day: the event context is not current. */
  after: 'after',
} as const;
export type EventTiming = (typeof EventTiming)[keyof typeof EventTiming];

export function eventTiming(
  event: Pick<TourEvent, 'startDate' | 'endDate'>,
  at: string,
): EventTiming {
  const time = Date.parse(at);
  if (time < dayStart(event.startDate)) return EventTiming.before;
  if (time < dayStart(event.endDate) + MsPerDay) return EventTiming.during;
  return EventTiming.after;
}
