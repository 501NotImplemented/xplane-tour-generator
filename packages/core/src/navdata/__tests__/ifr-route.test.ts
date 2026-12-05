import { describe, expect, it } from 'vitest';
import { parseCifp } from '../cifp';
import { NavDatabase } from '../navdata-database';
import { parseAirways, parseFixes, parseNavaids } from '../navdata-files';
import { levelText, planIfrRoute, routeString } from '../ifr-route';
import { AAAA, AwyFile, BBBB, CifpAAAA, CifpBBBB, FixFile, NavFile } from './fixtures';

const db = new NavDatabase(
  [...parseFixes(FixFile), ...parseNavaids(NavFile)],
  parseAirways(AwyFile),
  '2612',
);
const from = { ...AAAA, procedures: parseCifp('AAAA', CifpAAAA) };
const to = { ...BBBB, procedures: parseCifp('BBBB', CifpBBBB) };

describe('IFR route', () => {
  it('flies a SID, the airways, a STAR and the best approach', () => {
    const route = planIfrRoute(db, { from, to, cruiseFeet: 25_000 });
    expect(route.sid?.name).toMatch(/^DEP1/);
    expect(route.points.map((point) => [point.ident, point.airway])).toEqual([
      ['WEST1', null],
      ['MIDDL', 'UL1'],
      ['VOR', 'UL1'],
      ['EAST1', 'UM2'],
    ]);
    expect(route.star).toEqual({ name: 'ARR1A', transition: 'EAST1' });
    expect(route.arrivalRunway).toBe('RW27');
    expect(route.approach).toEqual({ name: 'I27', label: 'ILS 27', transition: 'BB002' });
    expect(route.routeString).toMatch(/^DEP1[AB] WEST1 UL1 VOR UM2 EAST1 ARR1A$/);
    expect(route.cycle).toBe('2612');
    expect(route.distanceNm).toBeGreaterThan(110);
  });

  it('prefers the runway asked for', () => {
    const route = planIfrRoute(db, { from, to, cruiseFeet: 25_000, departureRunways: ['RW09'] });
    expect(route).toMatchObject({ departureRunway: 'RW09', sid: { name: 'DEP1A' } });
  });

  it('keeps to airways open at the cruise level', () => {
    // UL1 and UM2 start at FL100: at 8,000 ft the route goes direct.
    const route = planIfrRoute(db, { from, to, cruiseFeet: 8000 });
    expect(route.points.every((point) => point.airway === null)).toBe(true);
  });

  it('flies direct between airports without procedures', () => {
    const route = planIfrRoute(db, {
      from: { ...AAAA, procedures: null },
      to: { ...BBBB, procedures: null },
      cruiseFeet: 8000,
    });
    expect(route).toMatchObject({ sid: null, star: null, approach: null, routeString: 'DCT' });
  });

  it('writes the route field and levels', () => {
    expect(
      routeString({
        cycle: null,
        cruiseFeet: 0,
        departureRunway: null,
        sid: null,
        star: null,
        arrivalRunway: null,
        approach: null,
        points: [
          { ident: 'A', region: 'ZZ', kind: 'fix', latitude: 0, longitude: 0, airway: null },
          { ident: 'B', region: 'ZZ', kind: 'fix', latitude: 0, longitude: 1, airway: null },
          { ident: 'C', region: 'ZZ', kind: 'fix', latitude: 0, longitude: 2, airway: 'UL1' },
          { ident: 'D', region: 'ZZ', kind: 'fix', latitude: 0, longitude: 3, airway: 'UL1' },
        ],
      }),
    ).toBe('A DCT B UL1 D');
    expect(levelText(23_000)).toBe('FL230');
    expect(levelText(9000)).toBe('9000 ft');
  });
});
