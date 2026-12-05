import { describe, expect, it } from 'vitest';
import { ChartAccess, ChartSourceKind, chartLinks } from '../chart-sources';

describe('chartLinks', () => {
  it('points to ChartFox by ICAO code and to the country AIP', () => {
    expect(chartLinks({ ident: 'EDLB', icaoCode: 'EDLB', isoCountry: 'DE' })).toEqual([
      {
        kind: ChartSourceKind.chartfox,
        provider: 'ChartFox',
        url: 'https://chartfox.org/EDLB',
        access: ChartAccess.account,
      },
      {
        kind: ChartSourceKind.aip,
        provider: 'DFS AIP VFR',
        url: 'https://aip.dfs.de/BasicVFR/',
        access: ChartAccess.free,
      },
      {
        kind: ChartSourceKind.aip,
        provider: 'DFS AIP IFR',
        url: 'https://aip.dfs.de/BasicIFR/',
        access: ChartAccess.free,
      },
    ]);
  });

  it('takes a four-letter ident as the ICAO code; a local code gets no ChartFox link', () => {
    expect(chartLinks({ ident: 'UKKK', icaoCode: null, isoCountry: 'ua' })[0]?.url).toBe(
      'https://chartfox.org/UKKK',
    );
    expect(chartLinks({ ident: 'XUK0001', icaoCode: null, isoCountry: 'UA' })).toEqual([
      expect.objectContaining({ provider: 'AIS of Ukraine', access: ChartAccess.subscription }),
    ]);
    expect(chartLinks({ ident: '3AK5', icaoCode: null, isoCountry: 'NZ' })).toEqual([]);
  });
});
