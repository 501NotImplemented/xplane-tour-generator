/**
 * Great Loop of Poland VFR (guide v6 EPOD, "X-Plane 12 Touring Guide",
 * English version): a scenic VFR loop round Poland from Pruszcz Gdański,
 * 27 legs, about 1265 NM, and its five local Grand Tours. Read from the
 * guide's tables and leg cards; the times are the guide's, at 100 kt.
 *
 * The airports are the guide's ICAO codes as X-Plane 12 has them
 * (Kołobrzeg-Bagicz is EPKG). The guide's coastal points (DAR, UST, ROW,
 * LEB, JGO) and the Grand Tours' towns, lakes and peaks are not airports:
 * they are waypoints, placed at the real places. Their courses and
 * distances agree with the guide's within its own rounding.
 */
import { AircraftClassId } from '../generator/generator.constants';
import type { BuiltInGrandTour, BuiltInPoint, BuiltInStage } from './built-in-grand-tour';

const GuideTitle = 'Great Loop of Poland VFR — X-Plane 12 Touring Guide, v6 EPOD';
const GuideKts = 100;

/** The places on the way, as the guide names them. */
const Place = {
  darlowo: { ident: 'DAR', name: 'Darłowo / Darłówko', latitude: 54.44, longitude: 16.379 },
  ustka: { ident: 'UST', name: 'Ustka', latitude: 54.59, longitude: 16.854 },
  rowy: { ident: 'ROW', name: 'Rowy', latitude: 54.664, longitude: 17.056 },
  leba: { ident: 'LEB', name: 'Łeba', latitude: 54.76, longitude: 17.556 },
  rozewie: { ident: 'ROZEWIE', name: 'Rozewie', latitude: 54.83, longitude: 18.336 },
  jastrzebiaGora: { ident: 'JGO', name: 'Jastrzębia Góra', latitude: 54.831, longitude: 18.317 },
  hel: { ident: 'HEL', name: 'Hel', latitude: 54.608, longitude: 18.801 },
  gizycko: { ident: 'GIZYCKO', name: 'Giżycko', latitude: 54.038, longitude: 21.766 },
  mikolajki: { ident: 'MIKOLAJKI', name: 'Mikołajki', latitude: 53.802, longitude: 21.572 },
  sniardwy: { ident: 'SNIARDWY', name: 'Śniardwy', latitude: 53.765, longitude: 21.735 },
  rucianeNida: { ident: 'RUCIANE', name: 'Ruciane-Nida', latitude: 53.642, longitude: 21.535 },
  czorsztyn: { ident: 'CZORSZTYN', name: 'Czorsztyn', latitude: 49.435, longitude: 20.313 },
  niedzica: { ident: 'NIEDZICA', name: 'Niedzica', latitude: 49.423, longitude: 20.319 },
  zakopane: { ident: 'ZAKOPANE', name: 'Zakopane', latitude: 49.299, longitude: 19.949 },
  morskieOko: { ident: 'MORSKIEOKO', name: 'Morskie Oko', latitude: 49.197, longitude: 20.071 },
  solina: { ident: 'SOLINA', name: 'Solina', latitude: 49.394, longitude: 22.456 },
  polanczyk: { ident: 'POLANCZYK', name: 'Polańczyk', latitude: 49.365, longitude: 22.423 },
  wetlina: { ident: 'WETLINA', name: 'Wetlina', latitude: 49.148, longitude: 22.483 },
  tarnica: { ident: 'TARNICA', name: 'Tarnica', latitude: 49.075, longitude: 22.726 },
  ustrzykiDolne: { ident: 'USTRZYKI', name: 'Ustrzyki Dolne', latitude: 49.431, longitude: 22.593 },
  miedzybrodzkie: {
    ident: 'MIEDZYBRODZ',
    name: 'Międzybrodzkie Lake',
    latitude: 49.753,
    longitude: 19.203,
  },
  skrzyczne: { ident: 'SKRZYCZNE', name: 'Skrzyczne', latitude: 49.685, longitude: 19.03 },
  babiaGora: { ident: 'BABIAGORA', name: 'Babia Góra', latitude: 49.573, longitude: 19.529 },
} as const satisfies Record<string, BuiltInPoint>;

const SimulatorNote =
  'This route comes from a simulator guide for X-Plane 12: it does not replace the AIP, ' +
  'NOTAMs or current VFR charts. Times are worked out for 100 kt; altitudes are working ' +
  'suggestions for scenic flight. The greatest value is terrain reading, power management ' +
  'and energy control, not mechanical GPS tracking.';

const MainRoute: readonly BuiltInStage[] = [
  {
    name: 'Great Loop of Poland 1: Żuławy, Warmia and Masuria',
    description:
      'From Pruszcz Gdański over the flat, readable Vistula delta to Elbląg, then into ' +
      'Warmia at Olsztyn-Dajtki and on to Kętrzyn in Masuria: a warm-up stage.' +
      '\n\n' +
      SimulatorNote,
    legs: [
      {
        from: 'EPPR',
        to: 'EPEL',
        cards: [
          {
            number: 1,
            from: 'EPPR',
            to: 'EPEL',
            region: 'Gdańsk Pomerania and Żuławy',
            courseTrue: 100,
            courseMagnetic: 93,
            distanceNm: 27.1,
            minutes: 16,
            altitude: { minFeet: 1500, maxFeet: 2500 },
            landmarks: ['Vistula', 'Żuławy', 'Malbork', 'Nogat'],
            appeal: 4,
            difficulty: 1,
            note: 'Warm-up over the flat Żuławy terrain. A good place to set the rhythm of the flight.',
          },
        ],
      },
      {
        from: 'EPEL',
        to: 'EPOD',
        cards: [
          {
            number: 2,
            from: 'EPEL',
            to: 'EPOD',
            region: 'Warmia',
            courseTrue: 122,
            courseMagnetic: 115,
            distanceNm: 41.3,
            minutes: 25,
            altitude: { minFeet: 2500, maxFeet: 3500 },
            landmarks: ['Vistula Lagoon', 'Pasłęka', 'Iława Lake District', 'Olsztyn-Dajtki'],
            appeal: 4,
            difficulty: 2,
            note: 'Entry into Warmia and the EPOD area. Look for lakes and clear terrain lines.',
          },
        ],
      },
      {
        from: 'EPOD',
        to: 'EPKE',
        cards: [
          {
            number: 3,
            from: 'EPOD',
            to: 'EPKE',
            region: 'Warmia → Masuria',
            courseTrue: 65,
            courseMagnetic: 58,
            distanceNm: 39.4,
            minutes: 24,
            altitude: { minFeet: 2000, maxFeet: 3500 },
            landmarks: ['Olsztyn', 'Olsztyn Lake District', 'Mrągowo', 'Kętrzyn-Wilamowo'],
            appeal: 5,
            difficulty: 2,
            note: 'Short leg to Kętrzyn. A natural transition into Masuria.',
          },
        ],
      },
    ],
  },
  {
    name: 'Great Loop of Poland 2: Podlasie and Eastern Poland',
    description:
      'After Masuria the route descends east and south through Podlasie to the Lublin ' +
      'Region, with no jump to the west: two long legs of river-based navigation.' +
      '\n\n' +
      SimulatorNote,
    legs: [
      {
        from: 'EPKE',
        to: 'EPBK',
        cards: [
          {
            number: 4,
            from: 'EPKE',
            to: 'EPBK',
            region: 'Masuria → Podlasie',
            courseTrue: 134,
            courseMagnetic: 127,
            distanceNm: 81.2,
            minutes: 49,
            altitude: { minFeet: 2500, maxFeet: 4500 },
            landmarks: ['Puszcza Piska', 'Ełk', 'lakes of eastern Masuria'],
            appeal: 4,
            difficulty: 2,
            note: 'A longer crossing through Masuria and Podlasie. Monitor time and fuel.',
          },
        ],
      },
      {
        from: 'EPBK',
        to: 'EPLR',
        cards: [
          {
            number: 5,
            from: 'EPBK',
            to: 'EPLR',
            region: 'Eastern Poland',
            courseTrue: 189,
            courseMagnetic: 182,
            distanceNm: 114.1,
            minutes: 68,
            altitude: { minFeet: 2500, maxFeet: 4500 },
            landmarks: ['Biebrza', 'Narew', 'Bug valley'],
            appeal: 4,
            difficulty: 2,
            note: 'The longest leg along the eastern side. A good test of river-based navigation.',
          },
        ],
      },
    ],
  },
  {
    name: 'Great Loop of Poland 3: Roztocze and Subcarpathia',
    description:
      'Zamość, Mielec and Krosno build the south-eastern arc of the loop: a transition from ' +
      'lowlands to more rolling terrain. Krosno is the base of the Bieszczady Grand Tour.' +
      '\n\n' +
      SimulatorNote,
    legs: [
      {
        from: 'EPLR',
        to: 'EPZA',
        cards: [
          {
            number: 6,
            from: 'EPLR',
            to: 'EPZA',
            region: 'Roztocze and Lublin Region',
            courseTrue: 149,
            courseMagnetic: 143,
            distanceNm: 36.3,
            minutes: 22,
            altitude: { minFeet: 2500, maxFeet: 4500 },
            landmarks: ['Zamość', 'Roztocze', 'Wieprz'],
            appeal: 4,
            difficulty: 2,
            note: 'Short hop toward Roztocze. Good relief after a longer leg.',
          },
        ],
      },
      {
        from: 'EPZA',
        to: 'EPML',
        cards: [
          {
            number: 7,
            from: 'EPZA',
            to: 'EPML',
            region: 'Lublin Region → Subcarpathia',
            courseTrue: 252,
            courseMagnetic: 245,
            distanceNm: 69.9,
            minutes: 42,
            altitude: { minFeet: 3000, maxFeet: 5000 },
            landmarks: ['Vistula', 'Kazimierz', 'Sandomierz Lowland'],
            appeal: 4,
            difficulty: 2,
            note: 'Transition to Subcarpathia. Watch for the changing character of the terrain.',
          },
        ],
      },
      {
        from: 'EPML',
        to: 'EPKR',
        cards: [
          {
            number: 8,
            from: 'EPML',
            to: 'EPKR',
            region: 'Subcarpathia',
            courseTrue: 165,
            courseMagnetic: 158,
            distanceNm: 39.8,
            minutes: 24,
            altitude: { minFeet: 2500, maxFeet: 4500 },
            landmarks: ['Jasło', 'Wisłoka', 'Jasiołka'],
            appeal: 4,
            difficulty: 2,
            note: 'Preparation for entering the Carpathians. Set speed and altitude with a reserve.',
          },
        ],
      },
    ],
  },
  {
    name: 'Great Loop of Poland 4: Carpathians, Tatras and Beskids',
    description:
      'The mountain stage: across the Low Beskids to Nowy Targ, the base of the Tatras ' +
      'Grand Tour, then to Góra Żar, the main sightseeing and training point, and ' +
      'Bielsko-Biała, the base of the Beskids Grand Tour.' +
      '\n\n' +
      SimulatorNote,
    legs: [
      {
        from: 'EPKR',
        to: 'EPNT',
        cards: [
          {
            number: 9,
            from: 'EPKR',
            to: 'EPNT',
            region: 'Carpathians: Low Beskids → Podhale',
            courseTrue: 260,
            courseMagnetic: 253,
            distanceNm: 67.0,
            minutes: 40,
            altitude: { minFeet: 4500, maxFeet: 6500 },
            landmarks: ['Low Beskids', 'Dunajec', 'Czorsztyn Lake'],
            appeal: 5,
            difficulty: 4,
            note: 'Mountain leg. Follow the valleys and keep energy under control.',
          },
        ],
      },
      {
        from: 'EPNT',
        to: 'EPZR',
        cards: [
          {
            number: 10,
            from: 'EPNT',
            to: 'EPZR',
            region: 'Little Beskids: Góra Żar',
            courseTrue: 300,
            courseMagnetic: 294,
            distanceNm: 37.3,
            minutes: 22,
            altitude: { minFeet: 3500, maxFeet: 5500 },
            landmarks: ['Góra Żar', 'Międzybrodzkie Lake', 'Porąbka dam'],
            appeal: 5,
            difficulty: 5,
            note: 'Góra Żar is the central point. Short, dynamic and demanding.',
          },
        ],
      },
      {
        from: 'EPZR',
        to: 'EPBA',
        cards: [
          {
            number: 11,
            from: 'EPZR',
            to: 'EPBA',
            region: 'Little Beskids → Bielsko-Biała',
            courseTrue: 278,
            courseMagnetic: 272,
            distanceNm: 8.6,
            minutes: 5,
            altitude: { minFeet: 2500, maxFeet: 4000 },
            landmarks: ['Bielsko-Biała', 'Little Beskids', 'Soła valley'],
            appeal: 5,
            difficulty: 3,
            note: 'Short leg to EPBA. No need to rush this short hop.',
          },
        ],
      },
    ],
  },
  {
    name: 'Great Loop of Poland 5: Lesser Poland, Jura and Silesia',
    description:
      'After the Beskids the route turns through Pobiednik, Rudniki and Muchowiec: from ' +
      'mountains to uplands, the Jura castles and the urban area of Upper Silesia.' +
      '\n\n' +
      SimulatorNote,
    legs: [
      {
        from: 'EPBA',
        to: 'EPKP',
        cards: [
          {
            number: 12,
            from: 'EPBA',
            to: 'EPKP',
            region: 'Beskids → Lesser Poland',
            courseTrue: 70,
            courseMagnetic: 63,
            distanceNm: 49.7,
            minutes: 30,
            altitude: { minFeet: 3000, maxFeet: 4500 },
            landmarks: ['Babia Góra on the horizon', 'Vistula', 'Kraków area'],
            appeal: 4,
            difficulty: 3,
            note: 'Leaving the Beskids toward Lesser Poland. Good visibility helps orientation.',
          },
        ],
      },
      {
        from: 'EPKP',
        to: 'EPRU',
        cards: [
          {
            number: 13,
            from: 'EPKP',
            to: 'EPRU',
            region: 'Lesser Poland → Jura',
            courseTrue: 322,
            courseMagnetic: 315,
            distanceNm: 62.1,
            minutes: 37,
            altitude: { minFeet: 2500, maxFeet: 4000 },
            landmarks: ['Ojców', 'Pieskowa Skała', 'Jura castles'],
            appeal: 5,
            difficulty: 2,
            note: 'The Jura and its castles form natural landmarks.',
          },
        ],
      },
      {
        from: 'EPRU',
        to: 'EPKM',
        cards: [
          {
            number: 14,
            from: 'EPRU',
            to: 'EPKM',
            region: 'Jura → Upper Silesia',
            courseTrue: 189,
            courseMagnetic: 183,
            distanceNm: 39.6,
            minutes: 24,
            altitude: { minFeet: 2500, maxFeet: 4500 },
            landmarks: ['Częstochowa', 'Silesian reservoirs', 'urban area with CTR avoidance'],
            appeal: 4,
            difficulty: 3,
            note: 'Leg through a strongly urbanized region. Watch airspace and CTR boundaries.',
          },
        ],
      },
    ],
  },
  {
    name: 'Great Loop of Poland 6: Sudetes and western Poland',
    description:
      'Jelenia Góra, Szymanów, Leszno and Przylep close the south-western and western side ' +
      'of the loop: a long leg to the Sudetes, then back to the lowlands.' +
      '\n\n' +
      SimulatorNote,
    legs: [
      {
        from: 'EPKM',
        to: 'EPJG',
        cards: [
          {
            number: 15,
            from: 'EPKM',
            to: 'EPJG',
            region: 'Silesia → Sudetes',
            courseTrue: 289,
            courseMagnetic: 282,
            distanceNm: 130.1,
            minutes: 78,
            altitude: { minFeet: 3500, maxFeet: 6500 },
            landmarks: ['Opole/Nysa', 'Karkonosze', 'Jelenia Góra Basin'],
            appeal: 5,
            difficulty: 4,
            note: 'Long leg to the Sudetes. Altitude and fuel reserves matter.',
          },
        ],
      },
      {
        from: 'EPJG',
        to: 'EPWS',
        cards: [
          {
            number: 16,
            from: 'EPJG',
            to: 'EPWS',
            region: 'Sudetes → Lower Silesia',
            courseTrue: 68,
            courseMagnetic: 61,
            distanceNm: 51.6,
            minutes: 31,
            altitude: { minFeet: 2500, maxFeet: 4500 },
            landmarks: ['Śnieżka', 'Kaczawskie Mountains', 'Oder'],
            appeal: 5,
            difficulty: 2,
            note: 'Sudetes and a return toward the lowlands. Śnieżka is a good reference point.',
          },
        ],
      },
      {
        from: 'EPWS',
        to: 'EPLS',
        cards: [
          {
            number: 17,
            from: 'EPWS',
            to: 'EPLS',
            region: 'Lower Silesia → Greater Poland',
            courseTrue: 332,
            courseMagnetic: 326,
            distanceNm: 41.5,
            minutes: 25,
            altitude: { minFeet: 2500, maxFeet: 4500 },
            landmarks: ['Trzebnica Hills', 'fields of Greater Poland'],
            appeal: 3,
            difficulty: 2,
            note: 'A transition flight across Lower Silesia and Greater Poland.',
          },
        ],
      },
      {
        from: 'EPLS',
        to: 'EPZP',
        cards: [
          {
            number: 18,
            from: 'EPLS',
            to: 'EPZP',
            region: 'Greater Poland → Lubusz',
            courseTrue: 289,
            courseMagnetic: 282,
            distanceNm: 28.5,
            minutes: 17,
            altitude: { minFeet: 2500, maxFeet: 4500 },
            landmarks: ['Sława Lake District', 'Lubusz forests', 'Oder'],
            appeal: 4,
            difficulty: 2,
            note: 'Short leg through Greater Poland/Lubusz. Preparation for the northern arc.',
          },
        ],
      },
    ],
  },
  {
    name: 'Great Loop of Poland 7: Lubusz and West Pomerania',
    description:
      'North along the Oder to Szczecin-Dąbie, then back to the sea at Kołobrzeg-Bagicz, ' +
      'where the coast begins to guide the flight.' +
      '\n\n' +
      SimulatorNote,
    legs: [
      {
        from: 'EPZP',
        to: 'EPSD',
        cards: [
          {
            number: 19,
            from: 'EPZP',
            to: 'EPSD',
            region: 'Lubusz → West Pomerania',
            courseTrue: 334,
            courseMagnetic: 327,
            distanceNm: 94.8,
            minutes: 57,
            altitude: { minFeet: 3000, maxFeet: 5000 },
            landmarks: ['Oder', 'Warta', 'Myślibórz', 'Szczecin Lagoon'],
            appeal: 4,
            difficulty: 3,
            note: 'Longer leg to West Pomerania. Maintain heading and time control.',
          },
        ],
      },
      {
        from: 'EPSD',
        to: 'EPKG',
        cards: [
          {
            number: 20,
            from: 'EPSD',
            to: 'Bagicz',
            region: 'West Pomerania → Central Pomerania',
            courseTrue: 34,
            courseMagnetic: 28,
            distanceNm: 59.2,
            minutes: 35,
            altitude: { minFeet: 1500, maxFeet: 3000 },
            landmarks: ['Wolin', 'Dziwnów', 'Rewal', 'Kołobrzeg'],
            appeal: 5,
            difficulty: 2,
            note: 'Return to the sea. From here the shoreline begins to guide the flight.',
          },
        ],
      },
    ],
  },
  {
    name: 'Great Loop of Poland 8: The Baltic coast',
    description:
      'The coast as one sequence: Bagicz, Darłowo, Ustka, Rowy, Łeba and Jastrzębia Góra ' +
      'along the shore (the guide’s legs 21–26, waypoints on one leg here), onto the Hel ' +
      'Peninsula to Jastarnia, and home to Pruszcz Gdański across Puck Bay.' +
      '\n\n' +
      SimulatorNote,
    legs: [
      {
        from: 'EPKG',
        to: 'EPJA',
        via: [Place.darlowo, Place.ustka, Place.rowy, Place.leba, Place.jastrzebiaGora],
        cards: [
          {
            number: 21,
            from: 'Bagicz',
            to: 'DAR',
            region: 'Coast: Kołobrzeg → Darłowo',
            courseTrue: 64,
            courseMagnetic: 57,
            distanceNm: 31.9,
            minutes: 19,
            altitude: { minFeet: 1000, maxFeet: 2500 },
            landmarks: ['Kołobrzeg', 'Ustronie Morskie', 'Mielno', 'Darłówko'],
            appeal: 5,
            difficulty: 2,
            note: 'Flight along the shore. Short scenic leg.',
          },
          {
            number: 22,
            from: 'DAR',
            to: 'UST',
            region: 'Coast: Darłowo → Ustka',
            courseTrue: 60,
            courseMagnetic: 54,
            distanceNm: 18.4,
            minutes: 11,
            altitude: { minFeet: 1000, maxFeet: 2500 },
            landmarks: ['Darłówko', 'Jarosławiec', 'Ustka'],
            appeal: 5,
            difficulty: 2,
            note: 'Ustka is a simple and clear coastal reference point.',
          },
          {
            number: 23,
            from: 'UST',
            to: 'ROW',
            region: 'Coast: Ustka → Rowy',
            courseTrue: 54,
            courseMagnetic: 47,
            distanceNm: 8.2,
            minutes: 5,
            altitude: { minFeet: 1000, maxFeet: 2500 },
            landmarks: ['Ustka', 'Słowiński National Park', 'Rowy'],
            appeal: 5,
            difficulty: 2,
            note: 'Słowiński National Park and the shoreline are the main references.',
          },
          {
            number: 24,
            from: 'ROW',
            to: 'LEB',
            region: 'Coast: Rowy → Łeba',
            courseTrue: 72,
            courseMagnetic: 66,
            distanceNm: 18.2,
            minutes: 11,
            altitude: { minFeet: 1000, maxFeet: 2500 },
            landmarks: ['Rowy', 'Lake Gardno', 'Czołpino', 'Łeba'],
            appeal: 5,
            difficulty: 2,
            note: 'Łeba and the dunes area. A scenic leg, not a racing leg.',
          },
          {
            number: 25,
            from: 'LEB',
            to: 'JGO',
            region: 'Coast: Łeba → Jastrzębia Góra',
            courseTrue: 79,
            courseMagnetic: 73,
            distanceNm: 27.1,
            minutes: 16,
            altitude: { minFeet: 1000, maxFeet: 2500 },
            landmarks: ['Łeba', 'moving dunes', 'Dębki', 'Rozewie', 'Jastrzębia Góra'],
            appeal: 5,
            difficulty: 2,
            note: 'Rozewie and Jastrzębia Góra close the western part of the coast.',
          },
          {
            number: 26,
            from: 'JGO',
            to: 'EPJA',
            region: 'Coast finale: Jastrzębia Góra → Jastarnia',
            courseTrue: 118,
            courseMagnetic: 112,
            distanceNm: 13.8,
            minutes: 8,
            altitude: { minFeet: 1000, maxFeet: 2500 },
            landmarks: ['Rozewie', 'Władysławowo', 'Hel Peninsula', 'Puck Bay'],
            appeal: 5,
            difficulty: 3,
            note: 'Entry onto the Hel Peninsula. Watch low altitude and orientation over water.',
          },
        ],
      },
      {
        from: 'EPJA',
        to: 'EPPR',
        cards: [
          {
            number: 27,
            from: 'EPJA',
            to: 'EPPR',
            region: 'Jastarnia → Pruszcz Gdański',
            courseTrue: 180,
            courseMagnetic: 174,
            distanceNm: 28.2,
            minutes: 17,
            altitude: { minFeet: 1000, maxFeet: 2000 },
            landmarks: ['Hel Peninsula', 'Puck Bay', 'Tri-City with airspace awareness'],
            appeal: 5,
            difficulty: 3,
            note: 'Final to EPPR via Puck Bay and the Tri-City with airspace awareness.',
          },
        ],
      },
    ],
  },
];

const LocalTours: readonly BuiltInStage[] = [
  {
    name: 'Masuria Grand Tour',
    description:
      'Kętrzyn-Wilamowo → Giżycko → Mikołajki → Śniardwy → Ruciane-Nida → Kętrzyn-Wilamowo, ' +
      '63.0 NM, 2000–3500 ft. A calm lake block: navigation by lakes, shorelines and ' +
      'characteristic towns, the rhythm of turns rather than transit speed. Good for the ' +
      'Wilga, C170, Cherokee or a relaxed flight in the SF.260.' +
      '\n\n' +
      SimulatorNote,
    legs: [
      {
        from: 'EPKE',
        to: 'EPKE',
        via: [Place.gizycko, Place.mikolajki, Place.sniardwy, Place.rucianeNida],
        cards: [
          {
            from: 'Kętrzyn-Wilamowo',
            to: 'Giżycko',
            courseTrue: 94,
            courseMagnetic: 88,
            distanceNm: 7.8,
            minutes: 5,
            altitude: { minFeet: 2000, maxFeet: 3500 },
          },
          {
            from: 'Giżycko',
            to: 'Mikołajki',
            courseTrue: 206,
            courseMagnetic: 200,
            distanceNm: 16.1,
            minutes: 10,
            altitude: { minFeet: 2000, maxFeet: 3500 },
          },
          {
            from: 'Mikołajki',
            to: 'Śniardwy',
            courseTrue: 108,
            courseMagnetic: 101,
            distanceNm: 6.0,
            minutes: 4,
            altitude: { minFeet: 2000, maxFeet: 3500 },
          },
          {
            from: 'Śniardwy',
            to: 'Ruciane-Nida',
            courseTrue: 218,
            courseMagnetic: 212,
            distanceNm: 9.2,
            minutes: 6,
            altitude: { minFeet: 2000, maxFeet: 3500 },
          },
          {
            from: 'Ruciane-Nida',
            to: 'Kętrzyn-Wilamowo',
            courseTrue: 358,
            courseMagnetic: 352,
            distanceNm: 24.0,
            minutes: 14,
            altitude: { minFeet: 2000, maxFeet: 3500 },
          },
        ],
      },
    ],
  },
  {
    name: 'Bieszczady Grand Tour',
    description:
      'Krosno → Solina → Polańczyk → Wetlina → Tarnica → Ustrzyki Dolne → Krosno, 117.6 NM, ' +
      '3500–7000 ft. The most engaging hand-flying block: long valleys, Lake Solina and the ' +
      'poloniny, with continuous throttle work. Do not force the pace: terrain observation ' +
      'is the point.' +
      '\n\n' +
      SimulatorNote,
    legs: [
      {
        from: 'EPKR',
        to: 'EPKR',
        via: [Place.solina, Place.polanczyk, Place.wetlina, Place.tarnica, Place.ustrzykiDolne],
        cards: [
          {
            from: 'Krosno',
            to: 'Solina',
            courseTrue: 121,
            courseMagnetic: 115,
            distanceNm: 32.4,
            minutes: 19,
            altitude: { minFeet: 3500, maxFeet: 7000 },
          },
          {
            from: 'Solina',
            to: 'Polańczyk',
            courseTrue: 203,
            courseMagnetic: 197,
            distanceNm: 2.0,
            minutes: 1,
            altitude: { minFeet: 3500, maxFeet: 7000 },
          },
          {
            from: 'Polańczyk',
            to: 'Wetlina',
            courseTrue: 173,
            courseMagnetic: 167,
            distanceNm: 13.3,
            minutes: 8,
            altitude: { minFeet: 3500, maxFeet: 7000 },
          },
          {
            from: 'Wetlina',
            to: 'Tarnica',
            courseTrue: 115,
            courseMagnetic: 109,
            distanceNm: 11.3,
            minutes: 7,
            altitude: { minFeet: 3500, maxFeet: 7000 },
          },
          {
            from: 'Tarnica',
            to: 'Ustrzyki Dolne',
            courseTrue: 346,
            courseMagnetic: 339,
            distanceNm: 22.3,
            minutes: 13,
            altitude: { minFeet: 3500, maxFeet: 7000 },
          },
          {
            from: 'Ustrzyki Dolne',
            to: 'Krosno',
            courseTrue: 295,
            courseMagnetic: 288,
            distanceNm: 36.4,
            minutes: 22,
            altitude: { minFeet: 3500, maxFeet: 7000 },
          },
        ],
      },
    ],
  },
  {
    name: 'Tatras Grand Tour',
    description:
      'Nowy Targ → Czorsztyn → Niedzica → Zakopane → Morskie Oko → Nowy Targ, 51.9 NM, ' +
      '4500–8500 ft. The highest-altitude block of the expedition: before entering the ' +
      'Tatras check the weather, cloud base and altitude reserve. Do not rush; enter stably ' +
      'and keep a reserve.' +
      '\n\n' +
      SimulatorNote,
    legs: [
      {
        from: 'EPNT',
        to: 'EPNT',
        via: [Place.czorsztyn, Place.niedzica, Place.zakopane, Place.morskieOko],
        cards: [
          {
            from: 'Nowy Targ',
            to: 'Czorsztyn',
            courseTrue: 100,
            courseMagnetic: 93,
            distanceNm: 10.7,
            minutes: 6,
            altitude: { minFeet: 4500, maxFeet: 8500 },
          },
          {
            from: 'Czorsztyn',
            to: 'Niedzica',
            courseTrue: 192,
            courseMagnetic: 186,
            distanceNm: 1.8,
            minutes: 1,
            altitude: { minFeet: 4500, maxFeet: 8500 },
          },
          {
            from: 'Niedzica',
            to: 'Zakopane',
            courseTrue: 245,
            courseMagnetic: 239,
            distanceNm: 15.6,
            minutes: 9,
            altitude: { minFeet: 4500, maxFeet: 8500 },
          },
          {
            from: 'Zakopane',
            to: 'Morskie Oko',
            courseTrue: 142,
            courseMagnetic: 135,
            distanceNm: 7.6,
            minutes: 5,
            altitude: { minFeet: 4500, maxFeet: 8500 },
          },
          {
            from: 'Morskie Oko',
            to: 'Nowy Targ',
            courseTrue: 357,
            courseMagnetic: 351,
            distanceNm: 16.2,
            minutes: 10,
            altitude: { minFeet: 4500, maxFeet: 8500 },
          },
        ],
      },
    ],
  },
  {
    name: 'Beskids Grand Tour',
    description:
      'Bielsko-Biała Aleksandrowice → Góra Żar → Międzybrodzkie Lake → Skrzyczne → Babia ' +
      'Góra → Bielsko-Biała Aleksandrowice, 63.5 NM, 3000–7500 ft. A short, dynamic ' +
      'training block with plenty of heading changes; Góra Żar is its central point. A lot ' +
      'of satisfaction in the Wilga, Zlin and SF.260.' +
      '\n\n' +
      SimulatorNote,
    legs: [
      {
        from: 'EPBA',
        to: 'EPZR',
        cards: [
          {
            from: 'Bielsko-Biała Aleksandrowice',
            to: 'Góra Żar',
            courseTrue: 98,
            courseMagnetic: 91,
            distanceNm: 8.6,
            minutes: 5,
            altitude: { minFeet: 3000, maxFeet: 7500 },
          },
        ],
      },
      {
        from: 'EPZR',
        to: 'EPBA',
        via: [Place.miedzybrodzkie, Place.skrzyczne, Place.babiaGora],
        cards: [
          {
            from: 'Góra Żar',
            to: 'Międzybrodzkie Lake',
            courseTrue: 213,
            courseMagnetic: 206,
            distanceNm: 1.4,
            minutes: 1,
            altitude: { minFeet: 3000, maxFeet: 7500 },
          },
          {
            from: 'Międzybrodzkie Lake',
            to: 'Skrzyczne',
            courseTrue: 234,
            courseMagnetic: 228,
            distanceNm: 8.2,
            minutes: 5,
            altitude: { minFeet: 3000, maxFeet: 7500 },
          },
          {
            from: 'Skrzyczne',
            to: 'Babia Góra',
            courseTrue: 109,
            courseMagnetic: 102,
            distanceNm: 20.5,
            minutes: 12,
            altitude: { minFeet: 3000, maxFeet: 7500 },
          },
          {
            from: 'Babia Góra',
            to: 'Bielsko-Biała Aleksandrowice',
            courseTrue: 304,
            courseMagnetic: 298,
            distanceNm: 24.8,
            minutes: 15,
            altitude: { minFeet: 3000, maxFeet: 7500 },
          },
        ],
      },
    ],
  },
  {
    name: 'Coast Grand Tour',
    description:
      'Kołobrzeg-Bagicz → Darłowo / Darłówko → Ustka → Łeba → Rozewie → Jastrzębia Góra → ' +
      'Hel → Jastarnia, 133.3 NM, 1000–2500 ft. One continuous navigation line: the Baltic ' +
      'shore, lighthouses, ports, cliffs and the peninsula guide the pilot all the way to ' +
      'Jastarnia. Excellent for low-altitude flight with a map at hand.' +
      '\n\n' +
      SimulatorNote,
    legs: [
      {
        from: 'EPKG',
        to: 'EPJA',
        via: [
          Place.darlowo,
          Place.ustka,
          Place.leba,
          Place.rozewie,
          Place.jastrzebiaGora,
          Place.hel,
        ],
        cards: [
          {
            from: 'Kołobrzeg-Bagicz',
            to: 'Darłowo / Darłówko',
            courseTrue: 64,
            courseMagnetic: 57,
            distanceNm: 31.9,
            minutes: 19,
            altitude: { minFeet: 1000, maxFeet: 2500 },
          },
          {
            from: 'Darłowo / Darłówko',
            to: 'Ustka',
            courseTrue: 60,
            courseMagnetic: 54,
            distanceNm: 18.4,
            minutes: 11,
            altitude: { minFeet: 1000, maxFeet: 2500 },
          },
          {
            from: 'Ustka',
            to: 'Łeba',
            courseTrue: 67,
            courseMagnetic: 60,
            distanceNm: 26.0,
            minutes: 16,
            altitude: { minFeet: 1000, maxFeet: 2500 },
          },
          {
            from: 'Łeba',
            to: 'Rozewie',
            courseTrue: 80,
            courseMagnetic: 73,
            distanceNm: 27.4,
            minutes: 16,
            altitude: { minFeet: 1000, maxFeet: 2500 },
          },
          {
            from: 'Rozewie',
            to: 'Jastrzębia Góra',
            courseTrue: 270,
            courseMagnetic: 264,
            distanceNm: 0.3,
            minutes: 0,
            altitude: { minFeet: 1000, maxFeet: 2500 },
          },
          {
            from: 'Jastrzębia Góra',
            to: 'Hel',
            courseTrue: 128,
            courseMagnetic: 122,
            distanceNm: 21.2,
            minutes: 13,
            altitude: { minFeet: 1000, maxFeet: 2500 },
          },
          {
            from: 'Hel',
            to: 'Jastarnia',
            courseTrue: 326,
            courseMagnetic: 319,
            distanceNm: 8.0,
            minutes: 5,
            altitude: { minFeet: 1000, maxFeet: 2500 },
          },
        ],
      },
    ],
  },
];

export const GreatLoopOfPoland: BuiltInGrandTour = {
  id: 'great-loop-of-poland-vfr',
  name: 'Great Loop of Poland VFR',
  source: GuideTitle,
  aircraftClass: AircraftClassId.lightPiston,
  guideKts: GuideKts,
  stages: MainRoute,
};

export const GreatLoopOfPolandGrandTours: BuiltInGrandTour = {
  id: 'great-loop-of-poland-vfr-grand-tours',
  name: 'Great Loop of Poland VFR: the five Grand Tours',
  source: GuideTitle,
  aircraftClass: AircraftClassId.lightPiston,
  guideKts: GuideKts,
  stages: LocalTours,
};

/** Every grand tour that comes with the app, in the order they are added. */
export const BuiltInGrandTours: readonly BuiltInGrandTour[] = [
  GreatLoopOfPoland,
  GreatLoopOfPolandGrandTours,
];
