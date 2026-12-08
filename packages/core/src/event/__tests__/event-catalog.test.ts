import { describe, expect, it } from 'vitest';
import { validEventDates } from '../event';
import { EventCatalog, sortedEvents, upcomingEvents } from '../event-catalog';

describe('the event catalog', () => {
  it('gives dates only with the page they were read from, each id once', () => {
    for (const event of EventCatalog) {
      expect(event.ident, event.id).toMatch(/^[A-Z0-9]{3,7}$/);
      expect(event.url).toMatch(/^https:\/\//);
      expect(event.recurrence).not.toBe('');
      if (event.startDate === undefined) {
        expect(event.endDate).toBeUndefined();
        expect(event.source).toBeNull();
      } else {
        expect(validEventDates({ startDate: event.startDate, endDate: event.endDate ?? '' })).toBe(
          true,
        );
        expect(event.source?.url).toMatch(/^https:\/\//);
      }
    }
    expect(new Set(EventCatalog.map((event) => event.id)).size).toBe(EventCatalog.length);
  });

  it('lists the dated events not over yet first, then the others by name', () => {
    const upcoming = upcomingEvents(EventCatalog, new Date('2027-04-12T12:00:00Z'));
    const ids = upcoming.map((event) => event.id);
    const dated = upcoming.filter((event) => event.startDate !== undefined);
    expect(ids[0]).toBe('aero-friedrichshafen-2027');
    expect(ids).toContain('airventure-2027');
    expect(ids).toContain('farnborough');
    expect(ids).not.toContain('sun-n-fun-2027');
    expect(dated.every((event) => (event.endDate ?? '') >= '2027-04-12')).toBe(true);
    const starts = dated.map((event) => event.startDate ?? '');
    expect(starts).toEqual([...starts].sort());
    const names = upcoming.slice(dated.length).map((event) => event.name);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
  });

  it('gives an arrival page or overflow airfields only with the day they were read', () => {
    for (const event of EventCatalog) {
      if (event.arrivalUrl === undefined && event.alternates === undefined) continue;
      expect(event.arrivalCheckedOn, event.id).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(event.startDate, event.id).toBeDefined();
      for (const ident of event.alternates ?? []) expect(ident).not.toBe(event.ident);
    }
    const aero = EventCatalog.find((event) => event.id === 'aero-friedrichshafen-2027');
    expect(aero?.alternates).toEqual(['EDTM', 'EDNL', 'EDTZ', 'EDSN', 'EDMB']);
  });

  it('sorts every event, past ones too', () => {
    const ids = sortedEvents(EventCatalog).map((event) => event.id);
    expect(ids[0]).toBe('aopa-fly-in-buckeye-2027');
    expect(ids).toHaveLength(EventCatalog.length);
  });
});
