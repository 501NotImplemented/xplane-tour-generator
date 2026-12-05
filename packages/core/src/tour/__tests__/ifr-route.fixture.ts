import type { IfrRoute } from '../../navdata/navdata-types';

/** A made-up IFR route for the export tests. */
export const IfrRouteFixture: IfrRoute = {
  cycle: '2612',
  cruiseFeet: 25_000,
  departureRunway: 'RW25',
  sid: { name: 'DEP1A', transition: null },
  points: [
    { ident: 'WEST1', region: 'ZZ', kind: 'fix', latitude: 50, longitude: 10.3, airway: null },
    { ident: 'VOR', region: 'ZZ', kind: 'vor', latitude: 50, longitude: 11.8, airway: 'UL1' },
    { ident: 'EAST1', region: 'ZZ', kind: 'fix', latitude: 50, longitude: 12.7, airway: 'UM2' },
  ],
  star: { name: 'ARR1A', transition: 'EAST1' },
  arrivalRunway: 'RW27L',
  approach: { name: 'I27L-Y', label: 'ILS 27L Y', transition: 'BB002' },
  routeString: 'DEP1A WEST1 UL1 VOR UM2 EAST1 ARR1A',
  distanceNm: 130,
};
