import { describe, expect, it } from 'vitest';
import {
  compassPoint,
  corridorBoxes,
  coursePosition,
  intermediatePoint,
  legReportingPoints,
  legSights,
  sightQuota,
  type SightCandidate,
} from '../leg-sights';
import { CourseSide, SightDensity, SightKind } from '../sights.constants';

// Along the equator, eastbound: a degree is 60 NM, north is left.
const from = { ident: 'AAAA', latitude: 0, longitude: 0 };
const to = { ident: 'BBBB', latitude: 0, longitude: 1 };

const sight = (
  id: string,
  latitude: number,
  longitude: number,
  sitelinks = 10,
): SightCandidate => ({
  id,
  name: id,
  kind: SightKind.castle,
  latitude,
  longitude,
  url: `https://www.wikidata.org/wiki/${id}`,
  sitelinks,
});

describe('a leg and the points beside it', () => {
  it('measures along and across the course, left negative', () => {
    const north = coursePosition(from, to, { latitude: 0.05, longitude: 0.5 });
    expect(north.alongNm).toBeCloseTo(30, 0);
    expect(north.crossNm).toBeCloseTo(-3, 1);
    expect(coursePosition(from, to, { latitude: -0.05, longitude: 0.5 }).crossNm).toBeCloseTo(3, 1);
    expect(coursePosition(from, to, { latitude: 0, longitude: -0.5 }).alongNm).toBeLessThan(0);
  });

  it('finds the point halfway', () => {
    const half = intermediatePoint(from, to, 0.5);
    expect(half.latitude).toBeCloseTo(0, 6);
    expect(half.longitude).toBeCloseTo(0.5, 6);
  });

  it('covers the corridor in boxes, and gives up on long legs', () => {
    const boxes = corridorBoxes(from, to, 5);
    expect(boxes).toHaveLength(3);
    expect(boxes[0]?.south).toBeCloseTo(-5 / 60, 6);
    expect(boxes[0]?.west).toBeLessThan(0);
    expect(boxes.at(-1)?.east).toBeGreaterThan(1);
    expect(corridorBoxes(from, { latitude: 0, longitude: 8 })).toEqual([]);
  });

  it('keeps the best known sights in the corridor, in the order they are passed', () => {
    const found = legSights(
      from,
      to,
      [
        sight('Q1', 0.05, 0.7, 40),
        sight('Q2', -0.03, 0.2, 20),
        sight('Q1', 0.05, 0.7, 40),
        sight('Q3', 0.2, 0.5, 90), // 12 NM off: too far
        sight('Q4', 0, 1.01, 90), // at the destination
        sight('Q5', 0, 1.5, 90), // past it
        sight('Q6', 0.01, 0.5, 2),
      ],
      5,
      2,
    );
    expect(found.map((entry) => entry.id)).toEqual(['Q2', 'Q1']);
    expect(found[0]?.side).toBe(CourseSide.right);
    expect(found[1]?.side).toBe(CourseSide.left);
    expect(found[1]?.offNm).toBeCloseTo(3, 1);
  });

  it('shows no more than two of a kind', () => {
    const hills = ['Q1', 'Q2', 'Q3'].map((id, index) => ({
      ...sight(id, 0.01, 0.2 + index / 10, 50 - index),
      kind: SightKind.mountain,
    }));
    const found = legSights(from, to, [...hills, sight('Q9', 0.01, 0.8, 5)]);
    // Q3 is the best of its 20 km, so it goes before the better known Q2.
    expect(found.map((entry) => entry.id)).toEqual(['Q1', 'Q3', 'Q9']);
  });

  it('gives each 20 km its best known sight before the rest', () => {
    // A famous cluster near the start and one modest sight further on.
    const start = ['Q1', 'Q2', 'Q3', 'Q4'].map((id, index) =>
      sight(id, 0.02 * (index % 2 === 0 ? 1 : -1), 0.05 + index * 0.03, 90 - index),
    );
    const quiet = { ...sight('Q9', 0.01, 0.7, 4), kind: SightKind.lake };
    expect(legSights(from, to, [...start, quiet], 5, 3).map((entry) => entry.id)).toEqual([
      'Q1',
      'Q2',
      'Q9',
    ]);
  });

  it('shows more or fewer by the density, counted per 20 km', () => {
    expect(sightQuota(5, SightDensity.normal)).toBe(4);
    expect(sightQuota(60, SightDensity.normal)).toBe(6);
    expect(sightQuota(60, SightDensity.fewer)).toBe(3);
    expect(sightQuota(60, SightDensity.more)).toBe(12);
    expect(sightQuota(400, SightDensity.more)).toBe(24);
  });

  it('lets the best known stand for sights at one place', () => {
    const town = [
      sight('Q1', 0.01, 0.5, 40),
      sight('Q2', 0.012, 0.505, 30),
      sight('Q3', 0.01, 0.8, 5),
    ];
    expect(legSights(from, to, town).map((entry) => entry.id)).toEqual(['Q1', 'Q3']);
  });

  it('tells reporting points near an airport from it, and those on the way by the distance along', () => {
    const points = legReportingPoints(from, to, [
      { name: 'ECHO', latitude: 0, longitude: 0.9, compulsory: true },
      { name: 'NOVEMBER', latitude: 0.1, longitude: 0, compulsory: false },
      { name: 'MIDWAY', latitude: 0.01, longitude: 0.55, compulsory: false },
      { name: 'FAR', latitude: 1, longitude: 0.5, compulsory: false },
    ]);
    expect(points.map((point) => [point.name, point.airport, point.onTheWay])).toEqual([
      ['NOVEMBER', 'AAAA', false],
      ['MIDWAY', 'AAAA', true],
      ['ECHO', 'BBBB', false],
    ]);
    expect(points[0]?.distanceNm).toBeCloseTo(6, 0);
    expect(points[0]?.direction).toBe('n');
    // On the way: the distance along the course from the departure.
    expect(points[1]?.distanceNm).toBeCloseTo(33, 0);
  });

  it('names compass points', () => {
    expect([0, 44, 46, 180, 300, 359].map(compassPoint)).toEqual(['n', 'ne', 'ne', 's', 'nw', 'n']);
  });
});
