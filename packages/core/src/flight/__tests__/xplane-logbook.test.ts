import { describe, expect, it } from 'vitest';
import { DiversionCredit, TourStatus } from '../../tour/tour.constants';
import type { Tour, TourLeg } from '../../tour/tour-types';
import { Evidence, LegOutcome } from '../flight.constants';
import { recordLegResult, selfReportedLeg } from '../leg-validation';
import {
  LandingSource,
  flownRoutes,
  lastLanding,
  matchLogbook,
  parseXPlaneLogbook,
  visitedAirports,
} from '../xplane-logbook';

const Logbook = [
  'I',
  '1 Version',
  '2 260307  XUK001A  XUK001A   0   0.1   0.0   0.0   0.0   N33QM  Wilga PZL_104',
  '2 270615  AAAA  BBBB   1   0.5   0.5   0.0   0.0   D-EABC  Cessna 172 SP',
  'garbage line',
  '2 27061x  AAAA  BBBB   1   0.5   0.5   0.0   0.0   D-EABC  C172',
  '2 270616  bbbb  CCCC   2   0.7   0.7   0.0   0.0   D-EABC  C172',
  '99',
  '',
].join('\r\n');

const Now = new Date('2027-06-20T12:00:00Z');

describe('parseXPlaneLogbook', () => {
  it('reads the flight lines and skips the rest', () => {
    const entries = parseXPlaneLogbook(Logbook);
    expect(entries).toHaveLength(3);
    expect(entries[0]).toEqual({
      date: '2026-03-07',
      from: 'XUK001A',
      to: 'XUK001A',
      landings: 0,
      hours: 0.1,
      tailNumber: 'N33QM',
      aircraftType: 'Wilga PZL_104',
      line: 3,
    });
    expect(entries[1]?.aircraftType).toBe('Cessna 172 SP');
    expect(entries[2]?.from).toBe('BBBB');
    expect(entries[2]?.landings).toBe(2);
  });

  it('reads an empty logbook', () => {
    expect(parseXPlaneLogbook('I\n1 Version\n99\n')).toEqual([]);
  });
});

describe('visitedAirports', () => {
  it('joins departures, landings and recorded flights, once each', () => {
    const entries = parseXPlaneLogbook(Logbook);
    expect(
      visitedAirports(entries, [
        { departure: 'eddf', arrival: null },
        { departure: 'CCCC', arrival: 'EDFE' },
      ]),
    ).toEqual(['AAAA', 'BBBB', 'CCCC', 'EDDF', 'EDFE', 'XUK001A']);
  });

  it('does not count an arrival without a landing', () => {
    const [first] = parseXPlaneLogbook(
      '2 260307  AAAA  ZZZZ   0   0.1   0.0   0.0   0.0   N1  C172',
    );
    expect(visitedAirports(first === undefined ? [] : [first], [])).toEqual(['AAAA']);
  });
});

describe('flownRoutes', () => {
  it('takes landed logbook flights and recorded flights, not a flight back to where it left', () => {
    const entries = parseXPlaneLogbook(Logbook);
    expect(
      flownRoutes(entries, [
        { departure: 'eddf', arrival: null },
        { departure: 'CCCC', arrival: 'edfe' },
      ]),
    ).toEqual([
      ['AAAA', 'BBBB'],
      ['BBBB', 'CCCC'],
      ['CCCC', 'EDFE'],
    ]);
  });
});

describe('lastLanding', () => {
  const entries = parseXPlaneLogbook(Logbook);

  it('takes the logbook when the recorder knows nothing later', () => {
    expect(lastLanding(entries, [])).toEqual({
      ident: 'CCCC',
      at: '2027-06-16',
      source: LandingSource.logbook,
    });
    expect(
      lastLanding(entries, [{ arrival: 'EDFE', endedAt: '2027-06-16T18:00:00.000Z' }])?.ident,
    ).toBe('CCCC');
  });

  it('takes a recorded flight of a later day', () => {
    expect(
      lastLanding(entries, [
        { arrival: 'EDFE', endedAt: '2027-06-17T09:00:00.000Z' },
        { arrival: null, endedAt: '2027-06-18T09:00:00.000Z' },
        { arrival: 'EDFM', endedAt: '2027-06-17T08:00:00.000Z' },
      ]),
    ).toEqual({ ident: 'EDFE', at: '2027-06-17T09:00:00.000Z', source: LandingSource.recorder });
  });

  it('is null with nothing landed', () => {
    expect(lastLanding([], [{ arrival: null, endedAt: '2027-06-17T09:00:00.000Z' }])).toBeNull();
  });
});

describe('matchLogbook', () => {
  const leg = (from: string, to: string) => ({ from, to, alternates: [] }) as unknown as TourLeg;
  const tour = (legs: TourLeg[], startedAt = '2027-06-15T06:00:00.000Z'): Tour =>
    ({
      createdAt: '2027-06-01T00:00:00.000Z',
      legs,
      progress: {
        status: TourStatus.inProgress,
        completedLegs: [],
        legs: [],
        startedAt,
        completedAt: null,
      },
    }) as unknown as Tour;
  const entries = parseXPlaneLogbook(Logbook);

  it('matches open legs to landings on or after the start day', () => {
    const matched = matchLogbook(tour([leg('AAAA', 'BBBB'), leg('BBBB', 'CCCC')]), entries, Now);
    expect(matched.progress.legs).toEqual([
      expect.objectContaining({
        index: 0,
        outcome: LegOutcome.completed,
        evidence: Evidence.matched,
        flightId: null,
        at: '2027-06-15T00:00:00.000Z',
      }),
      expect.objectContaining({ index: 1, evidence: Evidence.matched }),
    ]);
    expect(matched.progress.completedLegs).toEqual([0, 1]);
  });

  it('ignores lines older than the tour', () => {
    const later = tour([leg('AAAA', 'BBBB')], '2027-06-16T06:00:00.000Z');
    expect(matchLogbook(later, entries, Now).progress.legs).toEqual([]);
  });

  it('leaves legs that have a result', () => {
    const base = tour([leg('AAAA', 'BBBB'), leg('BBBB', 'CCCC')]);
    const reported = recordLegResult(base, selfReportedLeg(base, 0, Now), Now);
    const matched = matchLogbook(reported, entries, Now);
    expect(matched.progress.legs.map((entry) => entry.evidence)).toEqual([
      Evidence.selfReported,
      Evidence.matched,
    ]);
  });

  it('uses each line once and is stable when run again', () => {
    const repeated = tour([leg('AAAA', 'BBBB'), leg('BBBB', 'AAAA'), leg('AAAA', 'BBBB')]);
    const once = matchLogbook(repeated, entries, Now);
    expect(once.progress.legs.map((entry) => entry.index)).toEqual([0]);
    expect(matchLogbook(once, entries, Now)).toBe(once);
  });

  describe('a landing at an alternate', () => {
    // AAAA → ZZZZ, landed at BBBB, one of its alternates.
    const diverted = (credit: string, allowed = true): Tour =>
      ({
        ...tour([
          { from: 'AAAA', to: 'ZZZZ', alternates: [{ ident: 'QQQQ' }, { ident: 'BBBB' }] },
        ] as unknown as TourLeg[]),
        rules: { diversion: { allowed, credit } },
      }) as unknown as Tour;

    it('counts as a diversion when the tour gives credit', () => {
      const matched = matchLogbook(diverted(DiversionCredit.completed), entries, Now);
      expect(matched.progress.legs).toEqual([
        expect.objectContaining({
          index: 0,
          outcome: LegOutcome.diversion,
          diversionTo: 'BBBB',
          evidence: Evidence.matched,
        }),
      ]);
      expect(matchLogbook(matched, entries, Now)).toBe(matched);
    });

    it('leaves the leg open when it must be flown again or diversions are off', () => {
      expect(matchLogbook(diverted(DiversionCredit.refly), entries, Now).progress.legs).toEqual([]);
      expect(
        matchLogbook(diverted(DiversionCredit.completed, false), entries, Now).progress.legs,
      ).toEqual([]);
    });
  });
});
