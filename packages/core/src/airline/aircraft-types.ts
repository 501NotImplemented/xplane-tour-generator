/**
 * The aircraft class of an airliner type, from the IATA type codes
 * OpenFlights writes in a route's equipment ("320 319", "AT7 DH4"): so a
 * historic airline's route is flown with what the airline flew on it.
 * VRS routes carry no types; their class comes from leg length and runways.
 */
import { AircraftClassId } from '../generator/generator.constants';

/** Airbus (3xx) and Boeing (7xx) types are all jets. */
const JetFamilyPrefixes = ['3', '7'];

const TypeClasses: Readonly<Record<string, AircraftClassId>> = {
  // Regional and other jets.
  ...Object.fromEntries(
    [
      'CRJ',
      'CR1',
      'CR2',
      'CR7',
      'CR9',
      'CRK',
      'CRA',
      'ERJ',
      'ER3',
      'ER4',
      'ERD',
      'EMJ',
      'E70',
      'E75',
      'E90',
      'E95',
      'E7W',
      'E290',
      'E295',
      'F70',
      '100',
      'F28',
      'F21',
      'F22',
      'F23',
      'F24',
      '146',
      '141',
      '142',
      '143',
      'AR1',
      'AR7',
      'AR8',
      'ARJ',
      'M80',
      'M81',
      'M82',
      'M83',
      'M87',
      'M88',
      'M90',
      'M11',
      'D9S',
      'DC9',
      'D93',
      'D94',
      'D95',
      'D10',
      'D11',
      'DC8',
      'D8M',
      'L10',
      'L11',
      'L15',
      'TU3',
      'TU5',
      'T20',
      'T24',
      'YK2',
      'YK4',
      'IL6',
      'IL7',
      'IL9',
      'IL8',
      'SU9',
      'SU1',
      'A4F',
      'AN7',
      'AN1',
      '14X',
      '14Y',
      '14Z',
      'CS1',
      'CS3',
      '221',
      '223',
      'BCS',
      'BCF',
      'CRV',
      'BA1',
      'B11',
      'TRD',
      'VCX',
      'J328',
      'FRJ',
      'GRJ',
      'CCJ',
      'CL6',
      'CL3',
    ].map((code) => [code, AircraftClassId.jet]),
  ),
  // Regional turboprops: ATR, Dash 8, Saab, Fokker 50, Jetstream 41 and others.
  ...Object.fromEntries(
    [
      'AT4',
      'AT5',
      'AT7',
      'ATR',
      'AT6',
      'AT3',
      'ATP',
      'DH8',
      'DH1',
      'DH2',
      'DH3',
      'DH4',
      'DHP',
      'SF3',
      'SF2',
      'S20',
      'F50',
      'F27',
      'FK7',
      'J41',
      'D38',
      'EM2',
      'E12',
      'EMB',
      'BEH',
      'BE1',
      '1900',
      'J31',
      'J32',
      'JST',
      'SH3',
      'SH6',
      'SWM',
      'AN4',
      'AN6',
      'A26',
      'A28',
      'A40',
      'I14',
      'IL4',
      'YN2',
      'YN7',
      'MA6',
      'MA6M',
      'CVF',
      'CV5',
      'HS7',
      'NDE',
    ].map((code) => [code, AircraftClassId.regionalTurboprop]),
  ),
  // Small turboprops: Let 410, Dornier 228, Caravan.
  ...Object.fromEntries(
    [
      'L4T',
      'LOE',
      'D28',
      'DO8',
      'CNC',
      'CNT',
      'C08',
      'PL2',
      'PL6',
      'BET',
      'BE9',
      'B20',
      'TBM',
      'PC6',
    ].map((code) => [code, AircraftClassId.turboprop]),
  ),
  // Short-field types: Twin Otter, Islander, Trislander, Dash 7.
  ...Object.fromEntries(
    ['DHT', 'DH6', 'DH7', 'BNI', 'BNT', 'CN2', 'DHC', 'DHB', 'AN2', 'PN6'].map((code) => [
      code,
      AircraftClassId.stol,
    ]),
  ),
  // Light pistons: Cessna, Piper, Beech singles and twins.
  ...Object.fromEntries(
    ['CNA', 'CN1', 'CNJ', 'PA1', 'PA2', 'PAG', 'PAT', 'BEP', 'BE2', 'BEC'].map((code) => [
      code,
      AircraftClassId.lightPiston,
    ]),
  ),
};

/** The class of one IATA type code; undefined: a type not known here. */
export function typeClass(code: string): AircraftClassId | undefined {
  const type = code.trim().toUpperCase();
  if (type === '') return undefined;
  return (
    TypeClasses[type] ??
    (JetFamilyPrefixes.includes(type.charAt(0)) && /^\d/.test(type)
      ? AircraftClassId.jet
      : undefined)
  );
}

/** The classes a route's types fly, each once, in the order first given. */
export function equipmentClasses(types: readonly string[]): AircraftClassId[] {
  return [
    ...new Set(
      types.flatMap((type) => {
        const known = typeClass(type);
        return known === undefined ? [] : [known];
      }),
    ),
  ];
}
