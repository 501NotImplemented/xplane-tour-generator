import { describe, expect, it, vi } from 'vitest';
import { boxAroundAll, findTafs, tafLookup, tafsOf } from '../taf';

// Shaped like aviationweather.gov's answer for EDDF on 2026-12-07.
const frankfurt = {
  icaoId: 'EDDF',
  rawTAF: 'TAF EDDF 071700Z 0718/0824 20004KT 9999 OVC008 TEMPO 0721/0807 2500 BR OVC004',
  lat: 50.045,
  lon: 8.598,
  validTimeFrom: 1796666400,
  validTimeTo: 1796774400,
  fcsts: [
    {
      timeFrom: 1796666400,
      timeTo: 1796774400,
      fcstChange: null,
      probability: null,
      visib: '6+',
      vertVis: null,
      wxString: null,
      clouds: [
        { cover: 'FEW', base: 300 },
        { cover: 'OVC', base: 800 },
      ],
    },
    {
      timeFrom: 1796677200,
      timeTo: 1796713200,
      fcstChange: 'TEMPO',
      probability: null,
      visib: 1.55,
      vertVis: null,
      wxString: 'BR',
      clouds: [{ cover: 'OVC', base: 400 }],
    },
    {
      timeFrom: 1796677200,
      timeTo: 1796713200,
      fcstChange: null,
      probability: 30,
      visib: '',
      vertVis: 100,
      wxString: 'FZFG',
      clouds: [],
    },
  ],
};

describe('TAF', () => {
  it('reads visibility in kilometres, the ceiling, and which groups are temporary', () => {
    const [station] = tafsOf([frankfurt, { icaoId: 'X' }]);
    expect(station?.report).toMatchObject({
      station: 'EDDF',
      distanceNm: 0,
      validFrom: '2026-12-07T18:00:00.000Z',
      validTo: '2026-12-09T00:00:00.000Z',
    });
    expect(station?.report.periods).toEqual([
      expect.objectContaining({ temporary: false, visibilityKm: 10, ceilingFeet: 800 }),
      expect.objectContaining({
        temporary: true,
        visibilityKm: 2.5,
        ceilingFeet: 400,
        weather: 'BR',
      }),
      expect.objectContaining({
        temporary: true,
        probability: 30,
        visibilityKm: null,
        ceilingFeet: 100,
      }),
    ]);
  });

  it('gives an airport without a TAF the nearest station within the radius, with one search', async () => {
    const fetchJson = vi.fn(async (url: string): Promise<unknown> => {
      const p = new URL(url).searchParams;
      if (p.has('ids')) return (p.get('ids') ?? '').split(',').includes('EDDF') ? [frankfurt] : [];
      if (p.has('bbox')) return [frankfurt];
      throw new Error(`unexpected ${url}`);
    });
    const tafs = await findTafs(
      [
        { ident: 'EDDF', icaoCode: 'EDDF', latitude: 50.045, longitude: 8.598 },
        { ident: 'EDFE', icaoCode: 'EDFE', latitude: 49.96, longitude: 8.643 },
        { ident: 'EDFM', icaoCode: 'EDFM', latitude: 49.473, longitude: 8.514 },
        { ident: 'LFPG', icaoCode: 'LFPG', latitude: 49.0, longitude: 2.55 },
      ],
      fetchJson,
    );
    expect(tafs.EDDF?.distanceNm).toBe(0);
    expect(tafs.EDFE).toMatchObject({ station: 'EDDF', distanceNm: 5.4 });
    expect(tafs.EDFM?.station).toBe('EDDF');
    expect(tafs.LFPG).toBeNull();
    expect(fetchJson).toHaveBeenCalledTimes(2);
  });

  it('draws one box around all the airports, widened by the radius', () => {
    expect(
      boxAroundAll([
        { latitude: 50, longitude: 8 },
        { latitude: 49, longitude: 9 },
      ]),
    ).toBe('48.167,6.681,50.833,10.319');
  });

  it('keeps TAFs for a while', async () => {
    let time = 0;
    const fetchJson = vi.fn(async (): Promise<unknown> => [frankfurt]);
    const lookup = tafLookup(fetchJson, () => time);
    const airport = { ident: 'EDDF', icaoCode: 'EDDF', latitude: 50.045, longitude: 8.598 };
    await lookup([airport]);
    time = 29 * 60_000;
    await lookup([airport]);
    expect(fetchJson).toHaveBeenCalledTimes(1);
    time = 31 * 60_000;
    await lookup([airport]);
    expect(fetchJson).toHaveBeenCalledTimes(2);
  });
});
