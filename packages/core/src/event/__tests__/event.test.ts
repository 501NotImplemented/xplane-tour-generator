import { describe, expect, it } from 'vitest';
import { daysLate, EventTiming, eventTiming, shiftDays, validEventDates } from '../event';

const event = { startDate: '2027-07-20', endDate: '2027-07-26' };

describe('event tours', () => {
  it('counts the days a landing comes too late for the first day', () => {
    expect(daysLate('2027-07-19T18:00:00Z', event.startDate)).toBe(0);
    expect(daysLate('2027-07-20T00:00:00Z', event.startDate)).toBe(0);
    expect(daysLate('2027-07-20T09:00:00Z', event.startDate)).toBe(1);
    expect(daysLate('2027-07-22T09:00:00Z', event.startDate)).toBe(3);
  });

  it('moves a time by whole days', () => {
    expect(shiftDays('2027-07-20T07:00:00Z', -2)).toBe('2027-07-18T07:00:00.000Z');
  });

  it('tells a day before, during and after the event', () => {
    expect(eventTiming(event, '2027-07-19T12:00:00Z')).toBe(EventTiming.before);
    expect(eventTiming(event, '2027-07-26T23:00:00Z')).toBe(EventTiming.during);
    expect(eventTiming(event, '2027-07-27T00:00:00Z')).toBe(EventTiming.after);
  });

  it('checks the dates', () => {
    expect(validEventDates(event)).toBe(true);
    expect(validEventDates({ startDate: '2027-07-20', endDate: '2027-07-19' })).toBe(false);
    expect(validEventDates({ startDate: '20 July', endDate: '2027-07-19' })).toBe(false);
  });
});
