/**
 * The event catalog (plan, section 3.9): airshows, fly-ins and festivals
 * with their host airport. Dates are given only for an edition whose
 * dates the organiser has published, with the page they were read from
 * and when; other events carry when they usually take place, and the
 * pilot fills in the dates of the year. The pilot adds events of their
 * own (EventLibrary in the API). Dates are the event's local days.
 */

export interface CatalogEvent {
  /** Stable: `<name>-<year>`, or a UUID for the pilot's own. */
  readonly id: string;
  readonly name: string;
  /** The host airport. */
  readonly ident: string;
  /** The edition's first and last day; absent when not published (or not kept). */
  readonly startDate?: string | undefined;
  readonly endDate?: string | undefined;
  /** When it usually takes place, in words; '' when not known. */
  readonly recurrence: string;
  /** The official website. */
  readonly url: string | null;
  /** Where the dates were read, and when; null without dates and for the pilot's own. */
  readonly source: {
    readonly name: string;
    readonly url: string;
    readonly checkedOn: string;
  } | null;
  readonly note?: string | undefined;
  /** The year's arrival procedure (a NOTAM, an arrival page): a link only. */
  readonly arrivalUrl?: string | undefined;
  /** Overflow airports, from the organiser or the NOTAM (TourEvent.alternates). */
  readonly alternates?: readonly string[] | undefined;
  /** When the arrival page and the overflow airfields were read, `YYYY-MM-DD`. */
  readonly arrivalCheckedOn?: string | undefined;
}

const CheckedOn = '2026-12-07';
/**
 * Arrival pages and overflow airfields, read on the organisers' own pages
 * on this day. Each link is the organiser's page where that edition's
 * procedure (the NOTAM, the AIP supplement) is published, not an older year's.
 */
const ArrivalsCheckedOn = '2026-12-08';

export const EventCatalog: readonly CatalogEvent[] = [
  {
    id: 'sun-n-fun-2027',
    name: "SUN 'n FUN Aerospace Expo",
    ident: 'KLAL',
    startDate: '2027-04-06',
    endDate: '2027-04-11',
    recurrence: 'Every spring, Tuesday to Sunday',
    url: 'https://flysnf.org/',
    source: {
      name: "SUN 'n FUN, Frequently Asked Questions",
      url: 'https://flysnf.org/plan-your-visit/frequently-asked-questions/',
      checkedOn: CheckedOn,
    },
    // SUN 'n FUN, "2027 SUN 'n FUN NOTAM" ("coming March 2027"), read ArrivalsCheckedOn.
    arrivalUrl: 'https://flysnf.org/flying-in/notams',
    arrivalCheckedOn: ArrivalsCheckedOn,
    note: "The arrival procedure (the Lake Parker arrival) is in the year's FAA NOTAM, posted on the linked SUN 'n FUN page; the 2027 NOTAM is due in March 2027.",
  },
  {
    id: 'aero-friedrichshafen-2027',
    name: 'AERO Friedrichshafen',
    ident: 'EDNY',
    startDate: '2027-04-14',
    endDate: '2027-04-17',
    recurrence: 'Every spring, Wednesday to Saturday',
    url: 'https://www.aero-expo.com/',
    source: {
      name: 'AERO, press release "AERO 2027 builds on the success of this year\'s edition"',
      url: 'https://www.aero-expo.com/media-press/press-releases/aero-2027-builds-on-the-success-of-this-years-aero',
      checkedOn: CheckedOn,
    },
    // AERO, "Arrival by private plane" (the AERO 2027 page), read ArrivalsCheckedOn.
    arrivalUrl: 'https://www.aero-expo.com/visit/travel/arrival-by-private-plane',
    arrivalCheckedOn: ArrivalsCheckedOn,
    alternates: ['EDTM', 'EDNL', 'EDTZ', 'EDSN', 'EDMB'],
    note: "Own aircraft need an arrival and departure slot (pre-registration from mid-February 2027, booking from mid-March); the 2027 VFR and IFR supplements are published on the arrival page. The organiser's partner airfields, most with a shuttle, are the last leg's first alternates: Mengen, Leutkirch, Konstanz, Neuhausen ob Eck, Biberach. Ultralights go to the AERO UL airfield Markdorf (not in the airport database).",
  },
  {
    id: 'riat-2027',
    name: 'Royal International Air Tattoo',
    ident: 'EGDM',
    startDate: '2027-07-16',
    endDate: '2027-07-18',
    recurrence: 'Every July',
    url: 'https://www.airtattoo.com/',
    source: {
      name: 'The Aviationist, "RIAT Permanently Relocates to MOD Boscombe Down From 2027"',
      url: 'https://theaviationist.com/2026/11/04/riat-relocates-boscombe-down/',
      checkedOn: CheckedOn,
    },
    note: 'From 2027 at MOD Boscombe Down, a military airfield: allow military airfields to fly there.',
  },
  {
    id: 'airventure-2027',
    name: 'EAA AirVenture Oshkosh',
    ident: 'KOSH',
    startDate: '2027-07-26',
    endDate: '2027-08-01',
    recurrence: 'Every year in the last week of July',
    url: 'https://www.eaa.org/airventure',
    source: {
      name: 'EAA, "EAA AirVenture Oshkosh dates confirmed through 2029"',
      url: 'https://www.eaa.org/eaa/about-eaa/eaa-media-room/airventure-news-releases/airventure-dates-through-2029',
      checkedOn: CheckedOn,
    },
    // EAA, "FAA Notice – AirVenture Flight Procedures" ("Check back for 2027 Notice"), read ArrivalsCheckedOn.
    arrivalUrl:
      'https://www.eaa.org/airventure/eaa-fly-in-flying-to-oshkosh/eaa-airventure-oshkosh-notam',
    arrivalCheckedOn: ArrivalsCheckedOn,
    note: 'The arrival procedure is the FAA AirVenture Notice of the year, on the linked EAA page; the 2027 Notice is not out yet (it usually comes in May).',
  },
  ...(
    [
      [
        'farnborough',
        'Farnborough International Airshow',
        'EGLF',
        'Every two years (even years), in July',
        'https://www.farnboroughairshow.com/',
      ],
      [
        'paris-air-show',
        'Paris Air Show',
        'LFPB',
        'Every two years (odd years), in June, at Le Bourget',
        'https://www.siae.fr/',
      ],
      [
        'ila-berlin',
        'ILA Berlin',
        'EDDB',
        'Every two years (even years), in June',
        'https://www.ila-berlin.de/',
      ],
      [
        'duxford',
        'Duxford air shows',
        'EGSU',
        'Several weekends from May to September',
        'https://www.iwm.org.uk/events/duxford-air-shows',
      ],
      [
        'old-warden',
        'Shuttleworth air shows, Old Warden',
        'EGTH',
        'Several weekends from May to October',
        'https://www.shuttleworth.org/',
      ],
      [
        'yeovilton',
        'RNAS Yeovilton Air Day',
        'EGDY',
        'Every July',
        'https://www.royalnavy.mod.uk/',
      ],
      [
        'la-ferte-alais',
        'Le Temps des Hélices, La Ferté-Alais',
        'LFFQ',
        'Every year at Pentecost',
        'https://www.ajbs.fr/',
      ],
      [
        'hahnweide',
        'Oldtimer Fliegertreffen Hahnweide',
        'EDST',
        'Every two years (odd years), in September',
        'https://www.hahnweide.de/',
      ],
      [
        'airpower-zeltweg',
        'AirPower Zeltweg',
        'LOXZ',
        'Some years, in September',
        'https://www.airpower.gv.at/',
      ],
      ['nato-days', 'NATO Days in Ostrava', 'LKMT', 'Every September', 'https://www.natodays.cz/'],
      [
        'radom',
        'Radom Air Show',
        'EPRA',
        'Some years, in late August',
        'https://airshow.sbs.mil.pl/',
      ],
      [
        'dubai-airshow',
        'Dubai Airshow',
        'OMDW',
        'Every two years (odd years), in November',
        'https://www.dubaiairshow.aero/',
      ],
      [
        'bahrain-airshow',
        'Bahrain International Airshow',
        'OBKH',
        'Every two years (even years), in November',
        'https://www.bahraininternationalairshow.com/',
      ],
      [
        'singapore-airshow',
        'Singapore Airshow',
        'WSSS',
        'Every two years (even years), in February',
        'https://www.singaporeairshow.com/',
      ],
      [
        'avalon',
        'Australian International Airshow, Avalon',
        'YMAV',
        'Every two years (odd years), in February or March',
        'https://www.airshow.com.au/',
      ],
      [
        'wings-over-wairarapa',
        'Wings over Wairarapa',
        'NZMS',
        'Every two years (odd years), in February',
        'https://www.wings.org.nz/',
      ],
      [
        'warbirds-over-wanaka',
        'Warbirds over Wanaka',
        'NZWF',
        'Every two years (even years), at Easter',
        'https://www.warbirdsoverwanaka.com/',
      ],
      [
        'abbotsford',
        'Abbotsford International Airshow',
        'CYXX',
        'Every August',
        'https://www.abbotsfordairshow.com/',
      ],
      [
        'arlington-fly-in',
        'Arlington Fly-In',
        'KAWO',
        'Every July',
        'https://www.arlingtonflyin.org/',
      ],
      [
        'wings-over-houston',
        'Wings Over Houston',
        'KEFD',
        'Every October',
        'https://wingsoverhouston.com/',
      ],
      [
        'copperstate',
        'Copperstate Fly-In',
        'KCGZ',
        'Every October',
        'https://www.copperstate.org/',
      ],
      [
        'valdez-fly-in',
        'Valdez Fly-In and Air Show',
        'PAVD',
        'Every May',
        'https://valdezflyin.com/',
      ],
    ] as const
  ).map(([id, name, ident, recurrence, url]): CatalogEvent => ({
    id,
    name,
    ident,
    recurrence,
    url,
    source: null,
  })),
];

const DateLength = 10;
const byName = (a: CatalogEvent, b: CatalogEvent): number => a.name.localeCompare(b.name);
const byDate = (a: CatalogEvent, b: CatalogEvent): number =>
  (a.startDate ?? '').localeCompare(b.startDate ?? '') || byName(a, b);

/**
 * Events not over by `at`: the dated ones soonest first, then those
 * without dates by name.
 */
export function upcomingEvents(events: readonly CatalogEvent[], at: Date): CatalogEvent[] {
  const today = at.toISOString().slice(0, DateLength);
  const dated = events.filter((event) => event.endDate !== undefined && event.endDate >= today);
  const undated = events.filter((event) => event.endDate === undefined);
  return [...dated.sort(byDate), ...undated.sort(byName)];
}

/** Every event: the dated ones by date, then those without dates by name. */
export function sortedEvents(events: readonly CatalogEvent[]): CatalogEvent[] {
  return [
    ...events.filter((event) => event.startDate !== undefined).sort(byDate),
    ...events.filter((event) => event.startDate === undefined).sort(byName),
  ];
}
