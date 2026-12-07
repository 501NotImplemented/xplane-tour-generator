/**
 * An Event Destination tour's event on the booklet cover (plan, section
 * 3.9): the event, its days, and when the last leg lands at it.
 */
import { EventTiming, eventTiming, type Tour } from '@xtour/core';

export interface BookletEvent {
  readonly name: string;
  readonly url: string | null;
  /** "2027-07-26 – 2027-08-01"; '' when the tour keeps no dates. */
  readonly days: string;
  /** When the last leg lands (UTC, ISO); the planned time without legs. */
  readonly arriveAt: string;
  /** The year's arrival procedure, a link; null when none. */
  readonly arrivalUrl: string | null;
  /** Where the arrival falls; null without dates. */
  readonly timing: EventTiming | null;
}

export function bookletEvent(
  tour: Pick<Tour, 'event' | 'legs' | 'plannedAt'>,
): BookletEvent | null {
  const event = tour.event;
  if (event === null) return null;
  const arriveAt = tour.legs.at(-1)?.arriveAt ?? tour.plannedAt;
  const { startDate, endDate } = event;
  const dated = startDate !== undefined && endDate !== undefined;
  return {
    name: event.name,
    url: event.url,
    arrivalUrl: event.arrivalUrl ?? null,
    days: dated ? `${startDate} – ${endDate}` : '',
    arriveAt,
    timing: dated ? eventTiming({ startDate, endDate }, arriveAt) : null,
  };
}

/** Landing after the last day: the event details are not current. */
export const isAfterEvent = (event: BookletEvent): boolean => event.timing === EventTiming.after;
