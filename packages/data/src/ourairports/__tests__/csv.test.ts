import { describe, expect, it } from 'vitest';
import { parseCsv, parseCsvRecords } from '../csv';

describe('parseCsv', () => {
  it('reads quoted fields with commas, doubled quotes and line breaks', () => {
    expect(parseCsv('a,"b, c","say ""hi""","two\nlines"\r\n1,,3,\n')).toEqual([
      ['a', 'b, c', 'say "hi"', 'two\nlines'],
      ['1', '', '3', ''],
    ]);
  });

  it('keeps a last row without a line break, and makes no row of a trailing break', () => {
    expect(parseCsv('x,y\n1,2')).toEqual([
      ['x', 'y'],
      ['1', '2'],
    ]);
    expect(parseCsv('')).toEqual([]);
  });
});

describe('parseCsvRecords', () => {
  it('keys rows by the header, without a byte order mark', () => {
    expect(parseCsvRecords('﻿"id","name"\n1,"Київ"\n2\n')).toEqual([
      { id: '1', name: 'Київ' },
      { id: '2', name: '' },
    ]);
  });
});
