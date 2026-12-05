import { describe, expect, it } from 'vitest';
import { parseAirways, parseCycle, parseFixes, parseNavaids } from '../navdata-files';
import { AwyFile, FixFile, NavFile } from './fixtures';

describe('navdata files', () => {
  it('reads fixes, skipping headers and broken lines', () => {
    const fixes = parseFixes(FixFile);
    expect(fixes).toHaveLength(7);
    expect(fixes[0]).toEqual({
      ident: 'WEST1',
      region: 'ZZ',
      terminal: 'ENRT',
      kind: 'fix',
      latitude: 50,
      longitude: 10.3,
    });
    expect(fixes.find((fix) => fix.ident === 'AA001')?.terminal).toBe('AAAA');
  });

  it('reads VORs and NDBs, not ILS parts', () => {
    const navaids = parseNavaids(NavFile);
    expect(navaids.map((navaid) => [navaid.ident, navaid.kind])).toEqual([
      ['VOR', 'vor'],
      ['NB', 'ndb'],
    ]);
  });

  it('reads airways with their direction, levels and names', () => {
    const segments = parseAirways(AwyFile);
    expect(segments).toHaveLength(5);
    expect(segments[1]).toMatchObject({
      from: { ident: 'MIDDL', kind: 'fix' },
      to: { ident: 'VOR', kind: 'vor' },
      direction: 'N',
      baseLevel: 100,
      topLevel: 460,
      airways: ['UL1', 'UM2'],
    });
    expect(segments[2]?.direction).toBe('F');
  });

  it('finds the AIRAC cycle', () => {
    expect(parseCycle('AIRAC cycle    : 2612\nVersion : 1')).toBe('2612');
    expect(parseCycle(FixFile)).toBe('2612');
    expect(parseCycle('nothing')).toBeNull();
  });
});
