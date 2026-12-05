/**
 * A small made-up navdata world for the tests: two airports, AAAA in the
 * west and BBBB in the east (about 120 NM apart), an airway between
 * them and procedures at both. No real data.
 */
export const FixFile = [
  'I',
  '1200 Version - data cycle 2612, build 1, metadata FixXP1200.',
  '',
  ' 50.000000000   10.300000000  WEST1 ENRT ZZ 2115159',
  ' 50.000000000   11.000000000  MIDDL ENRT ZZ 2115159',
  ' 50.000000000   12.700000000  EAST1 ENRT ZZ 2115159',
  ' 50.300000000   11.000000000  NORTH ENRT ZZ 2115159',
  ' 50.000000000   10.100000000  AA001 AAAA ZZ 2115159',
  ' 50.000000000   12.900000000  BB001 BBBB ZZ 2115159',
  ' 50.100000000   12.850000000  BB002 BBBB ZZ 2115159',
  'bad line',
  '99',
].join('\n');

export const NavFile = [
  'I',
  '1200 Version - data cycle 2612, build 1, metadata NavXP1200.',
  ' 3  50.000000000   11.800000000      500    11630   130      3.000  VOR ENRT ZZ MIDWAY VOR/DME',
  ' 2  50.500000000   12.000000000        0      350    50      0.000   NB ENRT ZZ NORTH NDB',
  ' 4  50.000000000   12.900000000      500    11010    18    270.000 IBBB BBBB ZZ RW27 ILS-cat-I',
  '99',
].join('\n');

export const AwyFile = [
  'I',
  '1100 Version - data cycle 2612, build 1, metadata AwyXP1100.',
  'WEST1 ZZ 11 MIDDL ZZ 11 N 2 100 460 UL1',
  'MIDDL ZZ 11 VOR ZZ 3 N 2 100 460 UL1-UM2',
  'VOR ZZ 3 EAST1 ZZ 11 F 2 100 460 UM2',
  'MIDDL ZZ 11 NORTH ZZ 11 N 1 0 180 L5',
  'UNKNOWN ZZ 11 MIDDL ZZ 11 N 1 0 180 L9',
  '99',
].join('\n');

export const CifpAAAA = [
  'RWY:RW09 ,+0000,      ,00500, ,    , ,   ;N50000000,E010000000,0000;',
  'RWY:RW27 ,+0000,      ,00500, ,    , ,   ;N50000000,E010040000,0000;',
  'SID:010,1,DEP1A,RW09,AA001,ZZ,P,C,E   , ,   ,CF, , , , , ,      ,    ,    ,    ,    , ,     ,     ,     , ,   ,    ,   , , , , , , , , ;',
  'SID:020,2,DEP1A,ALL,WEST1,ZZ,E,A,EE  , ,   ,TF, , , , , ,      ,    ,    ,    ,    , ,     ,     ,     , ,   ,    ,   , , , , , , , , ;',
  'SID:010,1,DEP1B,RW27,    ,  , , ,    , ,   ,VA, , , , , ,      ,    ,    ,    ,    , ,     ,     ,     , ,   ,    ,   , , , , , , , , ;',
  'SID:020,1,DEP1B,RW27,WEST1,ZZ,E,A,EE  , ,   ,DF, , , , , ,      ,    ,    ,    ,    , ,     ,     ,     , ,   ,    ,   , , , , , , , , ;',
].join('\n');

export const CifpBBBB = [
  'RWY:RW27 ,+0000,      ,00500, ,IBBB,1,   ;N50000000,E012900000,0000;',
  'STAR:010,1,ARR1A,EAST1,EAST1,ZZ,E,A,E   , ,   ,IF, , , , , ,      ,    ,    ,    ,    , ,     ,     ,     , ,   ,    ,   , , , , , , , , ;',
  'STAR:020,2,ARR1A,ALL,BB002,ZZ,P,C,E   , ,   ,TF, , , , , ,      ,    ,    ,    ,    , ,     ,     ,     , ,   ,    ,   , , , , , , , , ;',
  'APPCH:010,A,I27,BB002,BB002,ZZ,P,C,E  A, ,   ,IF, , , , , ,      ,    ,    ,    ,    , ,     ,     ,     , ,   ,    ,   , , , , , ,0, ,S;',
  'APPCH:020,A,I27,BB002,BB001,ZZ,P,C,E  B, ,   ,TF, , , , , ,      ,    ,    ,    ,    , ,     ,     ,     , ,   ,    ,   , , , , , ,0, ,S;',
  'APPCH:010,I,I27, ,BB001,ZZ,P,C,E  F, ,   ,IF, , , , , ,      ,    ,    ,    ,    , ,     ,     ,     , ,   ,    ,   , , , , , ,0, ,S;',
  'APPCH:020,I,I27, ,RW27,ZZ,P,G,G  M, ,   ,CF, , , , , ,      ,    ,    ,    ,    , ,     ,     ,     , ,   ,    ,   , , , , , ,0, ,S;',
  'APPCH:030,I,I27, ,MIDDL,ZZ,E,A,E  M, ,   ,TF, , , , , ,      ,    ,    ,    ,    , ,     ,     ,     , ,   ,    ,   , , , , , ,0, ,S;',
  'APPCH:010,N,N27, ,BB001,ZZ,P,C,E  F, ,   ,IF, , , , , ,      ,    ,    ,    ,    , ,     ,     ,     , ,   ,    ,   , , , , , ,0, ,S;',
].join('\n');

export const AAAA = { ident: 'AAAA', latitude: 50, longitude: 10 } as const;
export const BBBB = { ident: 'BBBB', latitude: 50, longitude: 13 } as const;
