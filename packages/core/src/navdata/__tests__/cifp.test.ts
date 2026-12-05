import { describe, expect, it } from 'vitest';
import { approachLabel, approachRank, approachRunway, parseCifp, servesRunway } from '../cifp';
import { CifpAAAA, CifpBBBB } from './fixtures';

describe('CIFP', () => {
  it('reads runways and SIDs by part', () => {
    const procedures = parseCifp('AAAA', CifpAAAA);
    expect(procedures.runways.map((runway) => runway.id)).toEqual(['RW09', 'RW27']);
    expect(procedures.runways[1]?.longitude).toBeCloseTo(10.0667, 3);
    const sid = procedures.sids.find((entry) => entry.name === 'DEP1A');
    expect(sid?.runwayParts).toEqual([
      {
        transition: 'RW09',
        fixes: [{ ident: 'AA001', region: 'ZZ', section: 'P', subsection: 'C' }],
      },
    ]);
    expect(sid?.common.map((fix) => fix.ident)).toEqual(['WEST1']);
    // A leg without a fix (heading to an altitude) adds nothing.
    expect(
      procedures.sids.find((entry) => entry.name === 'DEP1B')?.runwayParts[0]?.fixes,
    ).toHaveLength(1);
  });

  it('reads STARs and approaches with their transitions', () => {
    const procedures = parseCifp('BBBB', CifpBBBB);
    expect(procedures.stars[0]?.transitions[0]).toMatchObject({ transition: 'EAST1' });
    const ils = procedures.approaches.find((approach) => approach.name === 'I27');
    expect(ils?.transitions[0]?.fixes.map((fix) => fix.ident)).toEqual(['BB002', 'BB001']);
    expect(ils?.common.map((fix) => fix.ident)).toEqual(['BB001', 'RW27', 'MIDDL']);
  });

  it('matches runway transitions', () => {
    expect(servesRunway('ALL', 'RW09')).toBe(true);
    expect(servesRunway('', 'RW09')).toBe(true);
    expect(servesRunway('RW15B', 'RW15L')).toBe(true);
    expect(servesRunway('RW15B', 'RW15')).toBe(false);
    expect(servesRunway('RW15L', 'RW15R')).toBe(false);
  });

  it('names and ranks approaches', () => {
    expect(approachRunway('I11-Y')).toBe('RW11');
    expect(approachRunway('R15L')).toBe('RW15L');
    expect(approachRunway('VDM-A')).toBeNull();
    expect(approachLabel('I11-Y')).toBe('ILS 11 Y');
    expect(approachLabel('Q14')).toBe('NDB/DME 14');
    expect(approachRank('I27')).toBeLessThan(approachRank('R27'));
    expect(approachRank('R27')).toBeLessThan(approachRank('N27'));
  });
});
