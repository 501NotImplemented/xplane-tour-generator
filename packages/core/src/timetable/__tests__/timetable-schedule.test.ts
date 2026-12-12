import { describe, expect, it } from 'vitest';
import { TimeBasis } from '../timetable';
import {
  timetableFlightSummary,
  timetableOffsetMinutes,
  timetableSchedule,
} from '../timetable-schedule';
import { lvivLines } from './lviv-1964.fixture';

const longitudes: Readonly<Record<string, number>> = {
  UKLL: 23.96,
  UKKK: 30.45,
  UKDB: 36.76,
  UUWW: 37.26,
};
const longitude = (ident: string) => longitudes[ident];
/** A Lviv – Kyiv line, to turn into the way back. */
const kyivLine = () => {
  const line = lvivLines.find((entry) => entry.toIdent === 'UKKK');
  if (line === undefined) throw new Error('No Kyiv line in the fixture.');
  return line;
};

describe('flying a timetable as printed', () => {
  it('takes Moscow time as UTC+3 and a local time by the longitude', () => {
    expect(timetableOffsetMinutes(TimeBasis.moscow, 23.96)).toBe(180);
    expect(timetableOffsetMinutes(TimeBasis.local, 23.96)).toBe(120);
    expect(timetableOffsetMinutes(TimeBasis.utc, 23.96)).toBe(0);
    expect(timetableOffsetMinutes(TimeBasis.unknown, -73.8)).toBe(-300);
  });

  it('leaves on the next day the flight operates, at the printed times', () => {
    // Monday 1 March 1965, 06:00 UTC (09:00 Moscow time).
    const start = new Date('1965-03-01T06:00:00Z');
    const times = timetableSchedule(
      [
        { from: 'UKLL', to: 'UKDB', minutes: 200 },
        { from: 'UKDB', to: 'UKKK', minutes: 150 },
        { from: 'UKKK', to: 'UKLL', minutes: 90 },
      ],
      [
        ...lvivLines,
        {
          ...kyivLine(),
          fromIdent: 'UKKK',
          toIdent: 'UKLL',
          departs: '7-00',
          arrives: '8-30',
          days: 'еж.',
        },
      ],
      TimeBasis.moscow,
      start,
      longitude,
    );
    // Berdyansk: days 2, 4, 6, 08:00 Moscow time: Tuesday 2 March, 05:00 UTC.
    expect(times[0]).toMatchObject({
      departAt: new Date('1965-03-02T05:00:00Z'),
      arriveAt: new Date('1965-03-02T09:40:00Z'),
      minutes: 280,
      line: 2,
    });
    // No line Berdyansk – Kyiv: straight after a turnaround, its own time.
    expect(times[1]).toMatchObject({
      departAt: new Date('1965-03-02T10:25:00Z'),
      arriveAt: new Date('1965-03-02T12:55:00Z'),
      minutes: 150,
    });
    expect(times[1]?.line).toBeUndefined();
    // Kyiv – Lviv daily 07:00: the next morning.
    expect(times[2]?.departAt).toEqual(new Date('1965-03-03T04:00:00Z'));
  });

  it('picks the earliest of several flights of the same leg', () => {
    const start = new Date('1965-03-01T10:00:00Z');
    const [kyiv] = timetableSchedule(
      [{ from: 'UKLL', to: 'UKKK', minutes: 90 }],
      lvivLines,
      TimeBasis.moscow,
      start,
      longitude,
    );
    // 13:00 Moscow time: the 14:25 daily flight, not 18:40 or tomorrow's 07:45.
    expect(kyiv?.departAt).toEqual(new Date('1965-03-01T11:25:00Z'));
    expect(kyiv?.minutes).toBe(70);
  });

  it('sums up a timetable flight as printed', () => {
    expect(
      timetableFlightSummary({
        flightNumber: '105',
        days: 'еж.',
        departs: '7-45',
        arrives: '9-15',
        fare: '12',
        currency: 'руб.',
      }),
    ).toBe('№ 105 · еж. · 7-45 – 9-15 · 12 руб.');
    expect(
      timetableFlightSummary({
        flightNumber: null,
        days: null,
        departs: '8-00',
        arrives: null,
        fare: null,
        currency: null,
      }),
    ).toBe('8-00');
  });
});
