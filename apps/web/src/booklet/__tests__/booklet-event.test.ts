import { describe, expect, it } from 'vitest';
import { EventTiming, type Tour } from '@xtour/core';
import { bookletEvent, isAfterEvent } from '../booklet-event';

const legs = [
  { departAt: '2027-07-24T07:00:00Z', arriveAt: '2027-07-24T09:00:00Z' },
  { departAt: '2027-07-25T07:00:00Z', arriveAt: '2027-07-25T10:30:00Z' },
] as unknown as Tour['legs'];
const event = {
  name: 'EAA AirVenture Oshkosh',
  url: 'https://www.eaa.org/airventure',
  startDate: '2027-07-26',
  endDate: '2027-08-01',
};

describe('the event on the booklet cover', () => {
  it('is absent from a tour without an event', () => {
    expect(bookletEvent({ event: null, legs, plannedAt: '2027-07-24T07:00:00Z' })).toBeNull();
  });

  it('gives the days and the landing of the last leg, before the event', () => {
    const shown = bookletEvent({ event, legs, plannedAt: '2027-07-24T07:00:00Z' });
    expect(shown).toEqual({
      name: event.name,
      url: event.url,
      arrivalUrl: null,
      days: '2027-07-26 – 2027-08-01',
      arriveAt: '2027-07-25T10:30:00Z',
      timing: EventTiming.before,
    });
    expect(shown && isAfterEvent(shown)).toBe(false);
  });

  it('says when the tour lands after the event, and keeps no timing without dates', () => {
    const late = [{ departAt: '2027-08-02T07:00:00Z', arriveAt: '2027-08-02T09:00:00Z' }];
    const after = bookletEvent({
      event,
      legs: late as unknown as Tour['legs'],
      plannedAt: '2027-08-02T07:00:00Z',
    });
    expect(after && isAfterEvent(after)).toBe(true);
    const undated = bookletEvent({
      event: { name: 'Fly-in', url: null },
      legs: [] as unknown as Tour['legs'],
      plannedAt: '2027-06-01T07:00:00Z',
    });
    expect(undated).toMatchObject({ days: '', arriveAt: '2027-06-01T07:00:00Z', timing: null });
  });
});

describe('the arrival procedure on the cover', () => {
  it('is the link the tour keeps', () => {
    const arrivalUrl = 'https://example.org/notam.pdf';
    expect(
      bookletEvent({ event: { ...event, arrivalUrl }, legs, plannedAt: '2027-07-24T07:00:00Z' })
        ?.arrivalUrl,
    ).toBe(arrivalUrl);
  });
});
