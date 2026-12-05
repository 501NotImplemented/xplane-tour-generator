import { describe, expect, it, vi } from 'vitest';
import { boxAround, findMetars, metarLookup, nearestReport, stationsOf } from '../metar';

const report = (icaoId: string, lat: number, lon: number) => ({
  icaoId,
  rawOb: `METAR ${icaoId} 042253Z 00000KT 10SM OVC055 01/M01 A2953`,
  lat,
  lon,
  obsTime: 1796424780,
  name: `${icaoId} station`,
  fltCat: 'VFR',
});

const merrill = report('PAMR', 61.215, -149.85);
const birchwood = report('PABV', 61.416, -149.511);

function fakeWeather() {
  return vi.fn(async (url: string): Promise<unknown> => {
    const p = new URL(url).searchParams;
    if (p.has('ids')) return (p.get('ids') ?? '').split(',').includes('PAMR') ? [merrill] : [];
    if (p.has('bbox')) return [merrill, birchwood];
    throw new Error(`unexpected ${url}`);
  });
}

describe('METAR', () => {
  it('reads the answer', () => {
    const [station] = stationsOf([merrill, { icaoId: 'X' }]);
    expect(station?.report).toMatchObject({
      station: 'PAMR',
      distanceNm: 0,
      flightCategory: 'VFR',
      observedAt: '2026-12-04T22:53:00.000Z',
    });
    expect(stationsOf('nonsense')).toEqual([]);
  });

  it('gives a strip the nearest station with its distance', async () => {
    const fetchJson = fakeWeather();
    const reports = await findMetars(
      [
        { ident: 'PAMR', icaoCode: 'PAMR', latitude: 61.214, longitude: -149.846 },
        { ident: '3AK5', icaoCode: null, latitude: 61.43, longitude: -149.52 },
      ],
      fetchJson,
    );
    expect(reports.PAMR?.station).toBe('PAMR');
    expect(reports.PAMR?.distanceNm).toBe(0);
    expect(reports['3AK5']?.station).toBe('PABV');
    expect(reports['3AK5']?.distanceNm).toBeGreaterThan(0);
    expect(reports['3AK5']?.distanceNm).toBeLessThan(2);
  });

  it('has nothing when no station is near', () => {
    const [station] = stationsOf([merrill]);
    expect(
      nearestReport({ latitude: 50, longitude: 30 }, station === undefined ? [] : [station]),
    ).toBeNull();
  });

  it('boxes the search radius', () => {
    const [south, west, north, east] = boxAround({ latitude: 0, longitude: 0 }, 60)
      .split(',')
      .map(Number);
    expect(south).toBe(-1);
    expect(north).toBe(1);
    expect(west).toBe(-1);
    expect(east).toBe(1);
  });

  it('keeps reports for a few minutes', async () => {
    const fetchJson = fakeWeather();
    let now = 0;
    const lookup = metarLookup(fetchJson, () => now);
    const pamr = { ident: 'PAMR', icaoCode: 'PAMR', latitude: 61.214, longitude: -149.846 };
    await lookup([pamr]);
    await lookup([pamr]);
    expect(fetchJson).toHaveBeenCalledTimes(1);
    now = 10 * 60_000;
    await lookup([pamr]);
    expect(fetchJson).toHaveBeenCalledTimes(2);
  });
});
