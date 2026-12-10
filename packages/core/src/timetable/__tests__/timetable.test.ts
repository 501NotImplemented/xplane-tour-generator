import { describe, expect, it } from 'vitest';
import {
  LineReading,
  TimetableIssue,
  checkTimetable,
  flightLines,
  parseDays,
  parseTime,
  timetableRoutes,
} from '../timetable';
import { lvivLines } from './lviv-1964.fixture';

const positions: Readonly<Record<string, { latitude: number; longitude: number }>> = {
  UKLL: { latitude: 49.8125, longitude: 23.9561 },
  UUWW: { latitude: 55.5915, longitude: 37.2615 },
  UKKK: { latitude: 50.4017, longitude: 30.4497 },
  UKLU: { latitude: 48.6343, longitude: 22.2634 },
  UKHH: { latitude: 49.9248, longitude: 36.29 },
};
const airport = (ident: string) => positions[ident];
const line = (index: number) => {
  const found = lvivLines[index];
  if (found === undefined) throw new Error(`no line ${index}`);
  return found;
};

describe('timetable days and times', () => {
  it('reads the days as printed in Soviet, Ukrainian and Western timetables', () => {
    expect(parseDays('еж.')).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(parseDays('щоденно')).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(parseDays('1,3,5,7')).toEqual([1, 3, 5, 7]);
    expect(parseDays('2, 4, 6')).toEqual([2, 4, 6]);
    expect(parseDays('1234567')).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(parseDays('x6')).toEqual([1, 2, 3, 4, 5, 7]);
    expect(parseDays('Mo-Fr')).toEqual([1, 2, 3, 4, 5]);
    expect(parseDays('пн, ср')).toEqual([1, 3]);
    expect(parseDays('8')).toBeNull();
    expect(parseDays('ч/д')).toBeNull();
  });

  it('reads the times as minutes after midnight', () => {
    expect(parseTime('15-45')).toBe(945);
    expect(parseTime('7-55')).toBe(475);
    expect(parseTime('15.45')).toBe(945);
    expect(parseTime('1545')).toBe(945);
    expect(parseTime('3:45 PM')).toBe(945);
    expect(parseTime('12:10 am')).toBe(10);
    expect(parseTime('25-10')).toBeNull();
    expect(parseTime('11-1O')).toBeNull();
  });
});

describe('checking a timetable read from a picture', () => {
  it('finds nothing wrong in the lines of the Lviv sheet with known airports', () => {
    const known = lvivLines.filter((line) => line.toIdent !== null && line.toIdent in positions);
    expect(known.length).toBeGreaterThan(0);
    expect(checkTimetable(known, airport)).toEqual([]);
  });

  it('names the lines to look at again: airports, days, times and speeds', () => {
    const base = lvivLines[0];
    if (base === undefined) throw new Error('no sample');
    const findings = checkTimetable(
      [
        { ...base, toIdent: 'UKDB' },
        { ...base, days: '8, 9' },
        { ...base, arrives: '1B-00' },
        { ...base, arrives: '16-00' },
        { ...base, departs: '7-45', arrives: '17-45' },
        { ...base, reading: LineReading.unsure },
        { ...base, toIdent: 'UKLL' },
      ],
      airport,
    );
    expect(findings).toEqual([
      { line: 0, issue: TimetableIssue.noAirport },
      { line: 1, issue: TimetableIssue.badDays },
      { line: 2, issue: TimetableIssue.badTime },
      { line: 3, issue: TimetableIssue.tooFast, speedKts: 2376 },
      { line: 4, issue: TimetableIssue.tooSlow, speedKts: 59 },
      { line: 5, issue: TimetableIssue.unsure },
      { line: 6, issue: TimetableIssue.sameAirport },
    ]);
  });

  it('gives each route once, either way round, and leaves out unread lines', () => {
    const routes = timetableRoutes(lvivLines);
    expect(routes).toHaveLength(23);
    expect(routes[0]).toEqual(['UKLL', 'UUWW']);
    expect(
      timetableRoutes([
        ...lvivLines.slice(0, 1),
        { ...line(1), fromIdent: 'UUWW', toIdent: 'UKLL' },
        { ...line(9), reading: LineReading.unread },
      ]),
    ).toEqual([['UKLL', 'UUWW']]);
  });

  it('turns a multi-stop flight into a line for each leg, same flight number', () => {
    const lines = flightLines({
      flightNumber: '33',
      aircraft: 'Ил-18',
      days: 'еж.',
      remarks: null,
      reading: LineReading.sure,
      stops: [
        { city: 'Львов', ident: 'UKLL', arrives: null, departs: '7-45' },
        { city: 'Киев', ident: 'UKKK', arrives: '9-15', departs: '10-05' },
        { city: 'Москва', ident: 'UUWW', arrives: '12-00', departs: null },
      ],
    });
    expect(lines).toEqual([
      expect.objectContaining({
        fromIdent: 'UKLL',
        toIdent: 'UKKK',
        flightNumber: '33',
        aircraft: 'Ил-18',
        departs: '7-45',
        arrives: '9-15',
        fare: null,
      }),
      expect.objectContaining({
        fromIdent: 'UKKK',
        toIdent: 'UUWW',
        departs: '10-05',
        arrives: '12-00',
      }),
    ]);
    expect(timetableRoutes(lines)).toEqual([
      ['UKLL', 'UKKK'],
      ['UKKK', 'UUWW'],
    ]);
  });
});
