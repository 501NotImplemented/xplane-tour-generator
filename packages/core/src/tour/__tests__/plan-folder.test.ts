import { describe, expect, it } from 'vitest';
import {
  chainGaps,
  duplicateLegs,
  isGenericFolderName,
  planFolderGroups,
  plansAircraftType,
  type FolderFile,
} from '../plan-folder';

const Minute = 60_000;

const lnm = (idents: readonly string[], type?: string): string =>
  '<LittleNavmap><Flightplan>' +
  (type === undefined ? '' : `<AircraftPerformance><Type>${type}</Type></AircraftPerformance>`) +
  '<Waypoints>' +
  idents
    .map(
      (ident, index) =>
        `<Waypoint><Name>${ident} field</Name><Ident>${ident}</Ident><Type>AIRPORT</Type>` +
        `<Pos Lon="${25 + index}" Lat="48"/></Waypoint>`,
    )
    .join('') +
  '</Waypoints></Flightplan></LittleNavmap>';

const file = (path: string, idents: readonly string[], minute = 0, type?: string): FolderFile => ({
  path,
  text: lnm(idents, type),
  modifiedMs: minute * Minute,
});

const route = (folder: readonly FolderFile[], name = 'Alps') =>
  planFolderGroups(name, folder, { splitAtAirports: true }).map((group) =>
    group.plans.map((plan) => `${plan.plan.departure.ident}-${plan.plan.destination.ident}`),
  );

describe('a folder of plans', () => {
  it('puts the legs in the order flown by their airports, whatever their names', () => {
    expect(
      route([
        file('c.lnmpln', ['ZZCC', 'ZZDD'], 0),
        file('a.lnmpln', ['ZZBB', 'ZZCC'], 0),
        file('b.lnmpln', ['ZZAA', 'ZZBB'], 0),
      ]),
    ).toEqual([['ZZAA-ZZBB', 'ZZBB-ZZCC', 'ZZCC-ZZDD']]);
  });

  it('takes the plan saved next where two leave the same airport', () => {
    expect(
      route([
        file('1.lnmpln', ['ZZAA', 'ZZBB'], 0),
        file('2.lnmpln', ['ZZBB', 'ZZAA'], 10),
        file('3.lnmpln', ['ZZAA', 'ZZCC'], 20),
        file('4.lnmpln', ['ZZAA', 'ZZDD'], 30),
      ]),
    ).toEqual([['ZZAA-ZZBB', 'ZZBB-ZZAA', 'ZZAA-ZZCC', 'ZZAA-ZZDD']]);
  });

  it('goes by name, numbers as numbers, for plans saved together', () => {
    expect(
      route([
        file('Leg 10.lnmpln', ['ZZJJ', 'ZZKK']),
        file('Leg 2.lnmpln', ['ZZCC', 'ZZDD']),
        file('Leg 1.lnmpln', ['ZZAA', 'ZZBB']),
      ]),
    ).toEqual([['ZZAA-ZZBB', 'ZZCC-ZZDD', 'ZZJJ-ZZKK']]);
  });

  it('cuts a plan with airports on its way into legs', () => {
    expect(route([file('tour.lnmpln', ['ZZAA', 'ZZBB', 'ZZCC'])])).toEqual([
      ['ZZAA-ZZBB', 'ZZBB-ZZCC'],
    ]);
  });

  it('makes a tour of each folder inside, and skips what is not a plan', () => {
    const groups = planFolderGroups(
      'Tours',
      [
        file('Norway/1.lnmpln', ['ENAA', 'ENBB']),
        file('Alps/x/1.lnmpln', ['LOWI', 'LOWS']),
        { path: 'Alps/readme.txt', text: ' Over the Alps. ', modifiedMs: 0 },
        { path: 'Alps/photo.jpg', text: 'JFIF', modifiedMs: 0 },
        { path: 'notes.txt', text: 'not a plan', modifiedMs: 0 },
      ],
      { splitAtAirports: true },
    );
    expect(groups.map((group) => [group.folder, group.suggestedName, group.description])).toEqual([
      ['Alps', 'Alps', 'Over the Alps.'],
      ['Norway', 'Norway', ''],
    ]);
    expect(groups[0]?.skipped).toEqual(['Alps/photo.jpg']);
  });

  it('names a tour of a "New folder" after its first and last airports', () => {
    expect(isGenericFolderName('New folder (2)')).toBe(true);
    expect(isGenericFolderName('Нова папка')).toBe(true);
    expect(isGenericFolderName('Alps 2026')).toBe(false);
    const [group] = planFolderGroups('New folder', [file('1.lnmpln', ['ZZAA', 'ZZBB'])], {
      splitAtAirports: true,
    });
    expect(group?.suggestedName).toBe('ZZAA field – ZZBB field');
  });

  it('finds gaps, legs planned twice and the aircraft type', () => {
    const [group] = planFolderGroups(
      'Alps',
      [
        file('1.lnmpln', ['ZZAA', 'ZZBB'], 0, 'DA62'),
        file('2.lnmpln', ['ZZAA', 'ZZBB'], 10, 'DA62'),
        file('3.lnmpln', ['ZZCC', 'ZZDD'], 20, 'C172'),
      ],
      { splitAtAirports: true },
    );
    const plans = group?.plans ?? [];
    expect(chainGaps(plans)).toEqual([1, 2]);
    expect(duplicateLegs(plans)).toEqual(['ZZAA-ZZBB']);
    expect(plansAircraftType(plans)).toBe('DA62');
  });
});
