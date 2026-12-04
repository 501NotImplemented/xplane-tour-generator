/**
 * A small RFC 4180 CSV reader: quoted fields may hold commas, line breaks
 * and doubled quotes. Enough for OurAirports' files; no dependency needed.
 */

/** Every row as its list of fields; a trailing empty line is not a row. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  let fieldStarted = false;

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (quoted) {
      if (char !== '"') field += char;
      else if (text[index + 1] === '"') {
        field += '"';
        index += 1;
      } else quoted = false;
      continue;
    }
    switch (char) {
      case '"':
        quoted = true;
        fieldStarted = true;
        break;
      case ',':
        row.push(field);
        field = '';
        fieldStarted = true;
        break;
      case '\r':
        break;
      case '\n':
        row.push(field);
        rows.push(row);
        row = [];
        field = '';
        fieldStarted = false;
        break;
      default:
        field += char;
        fieldStarted = true;
    }
  }
  if (fieldStarted || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

/** Rows as objects keyed by the header row's names. */
export function parseCsvRecords(text: string): Record<string, string>[] {
  const [header, ...rows] = parseCsv(text.replace(/^\uFEFF/, ''));
  if (header === undefined) return [];
  return rows.map((row) => Object.fromEntries(header.map((name, i) => [name, row[i] ?? ''])));
}
