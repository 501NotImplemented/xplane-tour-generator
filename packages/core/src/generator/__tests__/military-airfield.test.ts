import { describe, expect, it } from 'vitest';
import { isMilitaryAirfield } from '../military-airfield';

describe('military airfields', () => {
  it('knows air bases by name, in several languages', () => {
    expect(isMilitaryAirfield('ETAR', ['Ramstein Air Base'])).toBe(true);
    expect(isMilitaryAirfield('PAED', ['Elmendorf Air Force Base'])).toBe(true);
    expect(isMilitaryAirfield('PAFB', ['Ladd Army Airfield'])).toBe(true);
    expect(isMilitaryAirfield('EGVN', ['RAF Brize Norton'])).toBe(true);
    expect(isMilitaryAirfield('LFSI', ['Saint-Dizier – Base aérienne 113'])).toBe(true);
    expect(isMilitaryAirfield('UKXX', ['Аеродром', 'авіабаза Озерне'])).toBe(true);
  });

  it('reads keywords too, and Germany’s ET** indicators', () => {
    expect(isMilitaryAirfield('XXXX', ['Laupheim', 'Militärflugplatz Laupheim'])).toBe(true);
    expect(isMilitaryAirfield('ETSI', ['Ingolstadt Manching Airport'])).toBe(true);
  });

  it('leaves civil airfields alone', () => {
    expect(isMilitaryAirfield('EDFE', ['Frankfurt-Egelsbach', null])).toBe(false);
    expect(isMilitaryAirfield('EDDK', ['Cologne Bonn Airport', 'Köln'])).toBe(false);
    expect(isMilitaryAirfield('EGLL', ['London Heathrow Airport', 'LHR, Graf'])).toBe(false);
    expect(isMilitaryAirfield('KNAS', ['Nassau Field'])).toBe(false);
  });
});
