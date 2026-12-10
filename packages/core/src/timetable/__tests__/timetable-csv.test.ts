import { describe, expect, it } from 'vitest';
import { LineReading } from '../timetable';
import { parseTimetableCsv, timetableCsv } from '../timetable-csv';
import { lvivLines } from './lviv-1964.fixture';

describe('timetable CSV', () => {
  it('writes the lines and reads them back unchanged', () => {
    const first = lvivLines[0];
    if (first === undefined) throw new Error('no sample');
    const lines = [
      ...lvivLines,
      { ...first, remarks: 'via Kyiv, "on request"', reading: LineReading.unsure },
    ];
    const text = timetableCsv(lines);
    expect(text.split('\n')[0]).toBe(
      'from,from_ident,to,to_ident,flight,days,departs,arrives,fare,remarks,reading,aircraft',
    );
    expect(parseTimetableCsv(text)).toEqual({ lines, skippedLines: [] });
  });

  it('takes a short list with no header, and skips lines it cannot use', () => {
    const { lines, skippedLines } = parseTimetableCsv(
      'Львов,ukll,Киев,UKKK,,еж.,7-45,9-15\nЛьвов,UKLL\nЛьвов,U K,Киев,UKKK\n\nЛьвов,,Ужгород\n',
    );
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatchObject({
      fromIdent: 'UKLL',
      toIdent: 'UKKK',
      days: 'еж.',
      departs: '7-45',
      arrives: '9-15',
      fare: null,
      reading: LineReading.sure,
    });
    expect(lines[1]).toMatchObject({ from: 'Львов', fromIdent: null, to: 'Ужгород' });
    expect(skippedLines).toEqual([2, 3]);
    expect(parseTimetableCsv('\uFEFFfrom,from_ident,to\nLviv,UKLL,Kyiv').lines).toHaveLength(1);
  });

  it('reads a table pasted from a spreadsheet, tab-separated, with the aircraft', () => {
    const { lines } = parseTimetableCsv(
      'Львов\tUKLL\tКиев, Жуляны\tUKKK\t33\tеж.\t7-45\t9-15\t12\t\t\tИл-18\n',
    );
    expect(lines[0]).toMatchObject({ to: 'Киев, Жуляны', flightNumber: '33', aircraft: 'Ил-18' });
  });
});
