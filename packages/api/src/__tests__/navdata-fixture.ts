import { NavDatabase, parseAirways, parseFixes } from '@xtour/core';
import type { NavdataSource } from '../navdata-source';

/** Two fixes on an airway between EDFE and EDFM (made up). */
export const testNavdata = (): NavdataSource => {
  const db = new NavDatabase(
    parseFixes(
      [
        ' 49.850000000    8.600000000  NORTX ENRT ED 2115159',
        ' 49.600000000    8.550000000  SOUTX ENRT ED 2115159',
      ].join('\n'),
    ),
    parseAirways('NORTX ED 11 SOUTX ED 11 N 1 0 245 T999'),
    '2612',
  );
  return {
    database: () => Promise.resolve(db),
    procedures: () => Promise.resolve(null),
    approachAirports: () => new Set(['EDFM']),
    loadAirportCodes: () => Promise.resolve(undefined),
  };
};
