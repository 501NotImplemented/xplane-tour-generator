/**
 * A timetable's lines as CSV (plan, section 22.1, "Timetables in many
 * formats", slice 3): to share a timetable, to type one in a spreadsheet,
 * or to paste one read elsewhere. One line per flight, the columns of
 * `TimetableCsvColumns`; the header is optional, missing columns are empty.
 */
import { csvFields } from '../airline/openflights';
import { LineReading, type TimetableLine } from './timetable';

export const TimetableCsvColumns = [
  'from',
  'from_ident',
  'to',
  'to_ident',
  'flight',
  'days',
  'departs',
  'arrives',
  'fare',
  'remarks',
  'reading',
  'aircraft',
] as const;

const Readings = new Set<string>(Object.values(LineReading));
const IdentPattern = /^[A-Z0-9]{3,7}$/u;

/** Quoted when it holds a comma, a quote or a line break. */
function csvField(value: string | null): string {
  if (value === null) return '';
  return /[",\r\n]/u.test(value) ? `"${value.replaceAll('"', '""')}"` : value;
}

export function timetableCsv(lines: readonly TimetableLine[]): string {
  const rows = lines.map((line) =>
    [
      line.from,
      line.fromIdent,
      line.to,
      line.toIdent,
      line.flightNumber,
      line.days,
      line.departs,
      line.arrives,
      line.fare,
      line.remarks,
      line.reading,
      line.aircraft,
    ]
      .map(csvField)
      .join(','),
  );
  return `${[TimetableCsvColumns.join(','), ...rows].join('\n')}\n`;
}

/**
 * The lines of a CSV text. A line with no arrival city, or an airport ident
 * that is not one, is skipped and its number (from 1) returned.
 */
export function parseTimetableCsv(text: string): {
  readonly lines: TimetableLine[];
  readonly skippedLines: number[];
} {
  const lines: TimetableLine[] = [];
  const skippedLines: number[] = [];
  text
    .replace(/^\uFEFF/u, '')
    .split(/\r?\n/u)
    .forEach((row, index) => {
      if (row.trim() === '') return;
      // A table pasted from a spreadsheet: tab-separated.
      const fields = (row.includes('\t') ? row.split('\t') : csvFields(row)).map((field) =>
        field.trim(),
      );
      if (index === 0 && fields[0]?.toLowerCase() === TimetableCsvColumns[0]) return;
      const field = (column: number): string | null => {
        const value = fields[column] ?? '';
        return value === '' ? null : value;
      };
      const ident = (column: number): string | null | undefined => {
        const value = field(column)?.toUpperCase() ?? null;
        return value === null || IdentPattern.test(value) ? value : undefined;
      };
      const column = (name: (typeof TimetableCsvColumns)[number]) =>
        TimetableCsvColumns.indexOf(name);
      const [from, fromIdent, to, toIdent] = [
        field(column('from')),
        ident(column('from_ident')),
        field(column('to')),
        ident(column('to_ident')),
      ];
      const reading = field(TimetableCsvColumns.indexOf('reading'));
      if (to === null || fromIdent === undefined || toIdent === undefined) {
        skippedLines.push(index + 1);
        return;
      }
      lines.push({
        from: from ?? '',
        fromIdent,
        to,
        toIdent,
        flightNumber: field(TimetableCsvColumns.indexOf('flight')),
        days: field(TimetableCsvColumns.indexOf('days')),
        departs: field(TimetableCsvColumns.indexOf('departs')),
        arrives: field(TimetableCsvColumns.indexOf('arrives')),
        fare: field(TimetableCsvColumns.indexOf('fare')),
        aircraft: field(TimetableCsvColumns.indexOf('aircraft')),
        remarks: field(TimetableCsvColumns.indexOf('remarks')),
        reading:
          reading !== null && Readings.has(reading) ? (reading as LineReading) : LineReading.sure,
      });
    });
  return { lines, skippedLines };
}
