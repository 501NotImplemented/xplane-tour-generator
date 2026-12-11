import { describe, expect, it } from 'vitest';
import { SightKind } from '../sights.constants';
import { legSightPlaces, SightIndex, sightIndexOf, type SightPoint } from '../sight-index';

const sight = (id: number, latitude: number, longitude: number, sitelinks = 20): SightPoint => ({
  id,
  latitude,
  longitude,
  sitelinks,
  kind: SightKind.castle,
});

// A leg due east along 50°N, about 77 NM long.
const from = { latitude: 50, longitude: 20 };
const to = { latitude: 50, longitude: 22 };

describe('the shipped sights index', () => {
  it('reads the file, leaving out classes it does not know', () => {
    const index = sightIndexOf({
      builtOn: '2026-12-11',
      minSitelinks: 10,
      classes: ['Q23413', 'Q999'],
      sights: [
        [1, 21, 50, 30, 0],
        [2, 21, 50.5, 30, 1],
      ],
    });
    expect(index.size).toBe(1);
    expect(index.builtOn).toBe('2026-12-11');
    expect(index.around(from, to, 5)).toEqual([
      { id: 1, longitude: 21, latitude: 50, sitelinks: 30, kind: SightKind.castle },
    ]);
  });

  it('counts the places within the corridor, one per cluster, none in the circuits', () => {
    const index = new SightIndex([
      sight(1, 50.02, 21), // on the way
      sight(2, 50.03, 21.01, 50), // with it: one place, the better known
      sight(3, 49.95, 20.6), // 3 NM south
      sight(4, 50.3, 21), // 18 NM north: outside
      sight(5, 50.005, 20.01), // in the departure's circuit
    ]);
    expect(legSightPlaces(from, to, index)?.map((place) => place.id)).toEqual([2, 3]);
  });

  it('does not look on a leg flown high and fast', () => {
    const index = new SightIndex([sight(1, 50, 25)]);
    expect(legSightPlaces(from, { latitude: 50, longitude: 32 }, index)).toBeUndefined();
  });
});
