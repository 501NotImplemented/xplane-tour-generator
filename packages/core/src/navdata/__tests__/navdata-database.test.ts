import { describe, expect, it } from 'vitest';
import { NavDatabase, navKey } from '../navdata-database';
import { parseAirways, parseFixes, parseNavaids } from '../navdata-files';
import { AAAA, AwyFile, FixFile, NavFile } from './fixtures';

const db = new NavDatabase(
  [...parseFixes(FixFile), ...parseNavaids(NavFile)],
  parseAirways(AwyFile),
  '2612',
);

describe('navdata database', () => {
  it('builds the airway graph, one-way segments one way only', () => {
    const vor = db.airwayNode(navKey('VOR', 'ZZ', 'vor'));
    const east = db.airwayNode(navKey('EAST1', 'ZZ', 'fix'));
    expect(vor?.edges.map((edge) => edge.to)).toContain(navKey('EAST1', 'ZZ', 'fix'));
    expect(east?.edges).toHaveLength(0);
    // A segment to a point the files do not have is left out.
    expect(db.airwayNode(navKey('UNKNOWN', 'ZZ', 'fix'))).toBeUndefined();
  });

  it("finds a procedure fix, the airport's own terminal point first", () => {
    const fix = db.findFix(
      { ident: 'AA001', region: 'ZZ', section: 'P', subsection: 'C' },
      'AAAA',
      AAAA,
    );
    expect(fix?.terminal).toBe('AAAA');
    const navaid = db.findFix(
      { ident: 'VOR', region: 'ZZ', section: 'D', subsection: '' },
      'AAAA',
      AAAA,
    );
    expect(navaid?.kind).toBe('vor');
  });

  it('lists airway points near a place, nearest first', () => {
    const near = db.airwayNodesNear(AAAA, 50, 3);
    expect(near.map((node) => node.point.ident)).toEqual(['WEST1', 'MIDDL', 'NORTH']);
  });
});
