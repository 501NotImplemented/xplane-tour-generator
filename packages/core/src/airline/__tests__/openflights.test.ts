import { describe, expect, it } from 'vitest';
import {
  csvFields,
  openFlightsCountry,
  openFlightsAirportIdents,
  parseOpenFlightsAirlines,
  parseOpenFlightsRoutes,
} from '../openflights';

const airlines = [
  '1,"Private flight",\\N,"-","N/A","","",Y',
  '596,"Aerosvit Airlines",\\N,"VV","AEW","AEROSVIT","Ukraine","N"',
  '597,"Malev, Hungarian",\\N,"MA","MAH","MALEV","Hungary","N"',
  '598,"Another Aerosvit",\\N,"","AEW","","Ukraine","N"',
].join('\n');

const airports = [
  '2939,"Boryspil International Airport","Kiev","Ukraine","KBP","UKBB",50.345,30.894,427,2,"E","Europe/Kiev","airport","OurAirports"',
  '1489,"Budapest Liszt Ferenc","Budapest","Hungary","BUD","LHBP",47.43,19.26,495,1,"E","Europe/Budapest","airport","OurAirports"',
].join('\n');

const routes = [
  'VV,596,KBP,2939,BUD,1489,,0,735',
  'VV,596,BUD,1489,KBP,2939,,0,735',
  'VV,596,KBP,2939,XYZ,9999,Y,0,320',
  'VV,596,KBP,2939,ODS,9998,,0,AN2',
  'MA,597,BUD,1489,KBP,2939,,0,735',
].join('\n');

describe('OpenFlights historic airlines', () => {
  it('takes no callsign of a shifted line for a country', () => {
    // "Airpac Airlines, Inc." written unquoted: the callsign stands in the country's place.
    const [line] = parseOpenFlightsAirlines(
      '377,"Airpac Airlines",\\N,"","APC"," Inc.","AIRPAC","N"',
    );
    expect(line?.country).toBeUndefined();
    expect(openFlightsCountry('S')).toBeUndefined();
    expect(openFlightsCountry(' Russian Federation ')).toBe(openFlightsCountry('Russia'));
  });

  it('reads quoted CSV fields with commas, and \\N as empty', () => {
    expect(csvFields('597,"Malev, Hungarian",\\N,"MA"')).toEqual([
      '597',
      'Malev, Hungarian',
      '',
      'MA',
    ]);
  });

  it('keeps airlines with a code, the first with each code', () => {
    expect(parseOpenFlightsAirlines(airlines)).toEqual([
      {
        id: '596',
        code: 'AEW',
        name: 'Aerosvit Airlines',
        icao: 'AEW',
        iata: 'VV',
        country: 'Ukraine',
      },
      {
        id: '597',
        code: 'MAH',
        name: 'Malev, Hungarian',
        icao: 'MAH',
        iata: 'MA',
        country: 'Hungary',
      },
    ]);
  });

  it("reads an airline's routes by its id, airports as ICAO idents, no codeshares", () => {
    const idents = openFlightsAirportIdents(airports);
    expect(idents.get('KBP')).toBe('UKBB');
    const flights = parseOpenFlightsRoutes(routes, { id: '596', code: 'AEW' }, idents);
    expect(flights.map((flight) => flight.airports)).toEqual([
      ['UKBB', 'LHBP'],
      ['LHBP', 'UKBB'],
      ['UKBB', 'ODS'],
    ]);
    expect(flights[0]?.callsign).toBe('AEW 1');
    expect(flights.map((flight) => flight.equipment)).toEqual([['735'], ['735'], ['AN2']]);
  });
});
