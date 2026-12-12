import { describe, expect, it } from 'vitest';
import {
  BuiltInTimetables,
  boardCity,
  builtInBoard,
  isBuiltInTimetable,
} from '../built-in-timetables';
import { parseDays, parseTime, TimeBasis, TimetableLayout, timetableRoutes } from '../timetable';

const UuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;
const MaxLines = 500;

describe('timetables that come with the app', () => {
  it('has one timetable an airport and season, each with its own id', () => {
    const ids = BuiltInTimetables.map((timetable) => timetable.id);
    expect(ids.every((id) => UuidPattern.test(id))).toBe(true);
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(BuiltInTimetables.map((timetable) => timetable.title)).size).toBe(ids.length);
    expect(ids.every((id) => isBuiltInTimetable(id))).toBe(true);
    expect(isBuiltInTimetable('00000000-0000-4000-8000-000000000000')).toBe(false);
  });

  it('gives Lviv its departures of summer 2018 as an airport board in UTC', () => {
    const lviv = BuiltInTimetables.find(
      (timetable) => timetable.title === 'Lviv (UKLL) departures, summer 2018',
    );
    expect(lviv?.timeBasis).toBe(TimeBasis.utc);
    expect(lviv?.layout).toBe(TimetableLayout.airportBoard);
    expect(lviv?.lines).toHaveLength(31);
    expect(lviv?.lines.find((line) => line.flightNumber === 'OS382')).toMatchObject({
      fromIdent: 'UKLL',
      toIdent: 'LOWW',
      to: 'Vienna',
      days: '1,2,3,4,5,6,7',
      departs: '13:00',
      arrives: '14:35',
      aircraft: 'CRJ9',
      remarks: 'Austrian Airlines',
    });
  });

  it('has lines the timetable flying reads: airports, days and times', () => {
    for (const timetable of BuiltInTimetables) {
      expect(timetable.lines.length).toBeGreaterThan(0);
      expect(timetable.lines.length).toBeLessThanOrEqual(MaxLines);
      expect(timetableRoutes(timetable.lines).length).toBeGreaterThan(0);
      for (const line of timetable.lines) {
        expect(line.fromIdent).toMatch(/^[A-Z0-9]{4}$/u);
        expect(line.toIdent).toMatch(/^[A-Z0-9]{4}$/u);
        expect(parseDays(line.days ?? '')).not.toBeNull();
        expect(parseTime(line.departs ?? '')).not.toBeNull();
        if (line.arrives !== null) expect(parseTime(line.arrives)).not.toBeNull();
      }
    }
  });
});

// Reported: the boards' airports showed in English in the Ukrainian interface.
describe('board names in the UI language', () => {
  it('gives every board its airport and season, and every airport a Ukrainian city', () => {
    for (const timetable of BuiltInTimetables) {
      const board = builtInBoard(timetable.id);
      expect(board, timetable.id).toBeDefined();
      if (board === undefined) continue;
      const city = boardCity(board.origin, 'uk');
      expect(city, board.origin).toMatch(/[А-ЩЬЮЯҐЄІЇа-щьюяґєії]/u);
      expect(boardCity(board.origin, 'en'), board.origin).not.toMatch(/[А-Яа-яІіЇїЄєҐґ]/u);
    }
  });

  it('knows no board for a timetable of the pilot', () => {
    expect(builtInBoard('00000000-0000-4000-8000-000000000000')).toBeUndefined();
    expect(boardCity('ZZZZ', 'uk')).toBe('ZZZZ');
  });
});
