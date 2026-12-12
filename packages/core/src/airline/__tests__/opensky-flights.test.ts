import { describe, expect, it } from 'vitest';
import { scheduledAirlines } from '../flight-schedules';
import { OpenSkyFlights, openSkyColumns } from '../opensky-flights';

const header =
  'callsign,number,icao24,registration,typecode,origin,destination,firstseen,lastseen,day,latitude_1,longitude_1,altitude_1,latitude_2,longitude_2,altitude_2';
const line = (callsign: string, type: string, from: string, to: string, firstSeen: string) =>
  `${callsign},,508c63,UR-PSA,${type},${from},${to},${firstSeen},${firstSeen},${firstSeen.slice(0, 10)} 00:00:00+00:00,0,0,0,0,0,0`;

describe('OpenSky flight lists', () => {
  it('finds the columns, and no columns in another file', () => {
    expect(openSkyColumns(header)).toEqual({
      callsign: 0,
      typecode: 4,
      origin: 5,
      destination: 6,
      firstseen: 7,
    });
    expect(openSkyColumns('Compagnies,ICAO_DEP')).toBeUndefined();
  });

  it('turns flights seen into weekly flights at the time most often seen', () => {
    const columns = openSkyColumns(header);
    if (columns === undefined) throw new Error('no columns');
    const flights = new OpenSkyFlights();
    for (const text of [
      // AUI101 on two Mondays and a Wednesday, first seen near 05:12 UTC.
      line('AUI101  ', 'B738', 'UKBB', 'LTFM', '2021-09-06 05:11:40+00:00'),
      line('AUI101', 'B738', 'UKBB', 'LTFM', '2021-09-13 05:13:02+00:00'),
      line('AUI101', 'B739', 'UKBB', 'LTFM', '2021-09-08 05:41:00+00:00'),
      // Seen once: left out.
      line('AUI999', 'E190', 'UKBB', 'LKPR', '2021-09-07 09:00:00+00:00'),
      // No destination, not an airline callsign, the same airport: left out.
      line('SQP117', 'B738', 'UKBB', '', '2021-09-06 06:00:00+00:00'),
      line('URPSA', 'C172', 'UKKJ', 'UKKM', '2021-09-06 06:00:00+00:00'),
      line('WRC1', 'E190', 'UKBB', 'UKBB', '2021-09-06 06:00:00+00:00'),
    ]) {
      flights.add(text, columns);
    }
    expect(flights.lines).toBe(7);
    expect(flights.flights).toBe(4);
    const names = new Map([['AUI', 'Ukraine International Airlines']]);
    const airlines = scheduledAirlines(flights.rows((code) => names.get(code) ?? code));
    expect(airlines).toEqual([
      {
        name: 'Ukraine International Airlines',
        flights: [
          {
            flightNumber: 'AUI101',
            from: 'UKBB',
            to: 'LTFM',
            departs: '05:10',
            aircraft: 'B738',
            days: [1, 3],
          },
        ],
      },
    ]);
  });
});
