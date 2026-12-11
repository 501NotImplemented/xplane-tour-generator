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
/** Events added from a search of organisers' pages, read on this day. */
const ResearchCheckedOn = '2026-12-08';
/** Fly-in pages of smaller events, read on the organisers' pages on this day. */
const FlyInsCheckedOn = '2026-12-10';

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
  {
    id: 'paris-air-show-2027',
    name: 'Paris Air Show (Salon du Bourget)',
    ident: 'LFPB',
    startDate: '2027-06-14',
    endDate: '2027-06-20',
    recurrence: 'Every odd year, mid/late June; trade days first, public days at the end',
    url: 'https://www.siae.fr/en/',
    source: {
      name: 'SIAE (organiser) home page',
      url: 'https://www.siae.fr/en/',
      checkedOn: ResearchCheckedOn,
    },
    note: 'An airshow: visitors usually come by road; check with the organiser before flying in.',
  },
  {
    id: 'classic-fighters-omaka-2027',
    name: 'Classic Fighters Omaka',
    ident: 'NZOM',
    startDate: '2027-03-26',
    endDate: '2027-03-28',
    recurrence: 'Every odd year, Easter weekend',
    url: 'https://classicfighters.co.nz',
    source: {
      name: 'Classic Fighters official site',
      url: 'https://classicfighters.co.nz',
      checkedOn: ResearchCheckedOn,
    },
    arrivalUrl: 'https://www.classicfighters.co.nz/getting-here',
    arrivalCheckedOn: FlyInsCheckedOn,
    alternates: ['NZWB', 'NZPN'],
    note: "A fly-in by private aircraft needs a parking pass and an admission ticket booked with the organiser; unbooked arrivals may be turned away. Read the year's AIP supplement and NOTAMs. Woodbourne and Picton, named by the organiser for those turned away, are the last leg's first alternates.",
  },
  {
    id: 'dubai-airshow-2027',
    name: 'Dubai Airshow',
    ident: 'OMDW',
    startDate: '2027-11-15',
    endDate: '2027-11-19',
    recurrence: 'Every odd year, November',
    url: 'https://dubaiairshow.aero/',
    source: {
      name: 'Dubai Airshow official site',
      url: 'https://dubaiairshow.aero/',
      checkedOn: ResearchCheckedOn,
    },
    note: 'An airshow: visitors usually come by road; check with the organiser before flying in.',
  },
  {
    id: 'abbotsford-international-airshow-2027',
    name: 'Abbotsford International Airshow',
    ident: 'CYXX',
    startDate: '2027-08-06',
    endDate: '2027-08-08',
    recurrence: 'Annually, first or second weekend of August (Fri-Sun)',
    url: 'https://abbotsfordairshow.com',
    source: {
      name: 'Abbotsford International Airshow official site',
      url: 'https://abbotsfordairshow.com',
      checkedOn: ResearchCheckedOn,
    },
    arrivalUrl: 'https://abbotsfordairshow.com/fly-in',
    arrivalCheckedOn: FlyInsCheckedOn,
    note: "Fly-in tickets cover parking, camping and the grounds; the organiser's page gives no procedure: contact the Abbotsford Flying Club and read the show's NOTAM before flying in.",
  },
  {
    id: 'raf-air-show-cosford-2027',
    name: 'Royal Air Force Air Show (formerly RAF Cosford Air Show)',
    ident: 'EGWC',
    startDate: '2027-06-13',
    endDate: '2027-06-13',
    recurrence: 'Annually, a Sunday in June',
    url: 'https://rafairshow.co.uk/',
    source: {
      name: 'RAF Air Show official site',
      url: 'https://rafairshow.co.uk/',
      checkedOn: ResearchCheckedOn,
    },
    note: 'An airshow: visitors usually come by road; check with the organiser before flying in. A military airfield: allow military airfields to fly there.',
  },
  {
    id: 'shuttleworth-festival-of-flight-2027',
    name: 'Shuttleworth Festival of Flight Air Show',
    ident: 'EGTH',
    startDate: '2027-06-26',
    endDate: '2027-06-27',
    recurrence: 'Annually, late June weekend (one of seven Old Warden shows, May-September)',
    url: 'https://www.shuttleworth.org/air-shows',
    source: {
      name: 'Shuttleworth news: 2027 air show season now on sale',
      url: 'https://www.shuttleworth.org/about/about-shuttleworth/news/2027-air-show-season-now-on-sale',
      checkedOn: ResearchCheckedOn,
    },
    arrivalUrl: 'https://www.shuttleworth.org/visit/before-you-visit/flying-in-ppr',
    arrivalCheckedOn: FlyInsCheckedOn,
    note: 'Prior permission (PPR) is required, show days booked separately; expect a temporary restricted area around Old Warden on show days. Read the linked page and the NOTAMs.',
  },
  {
    id: 'popham-microlight-trade-fair-2027',
    name: 'Popham Microlight Trade Fair',
    ident: 'EGHP',
    startDate: '2027-05-01',
    endDate: '2027-05-02',
    recurrence: 'Annually, first weekend of May',
    url: 'https://www.popham-airfield.co.uk/2027-events',
    source: {
      name: 'Popham Airfield 2027 events page',
      url: 'https://www.popham-airfield.co.uk/2027-events',
      checkedOn: ResearchCheckedOn,
    },
    arrivalUrl: 'https://www.popham-airfield.co.uk/information-for-pilots',
    arrivalCheckedOn: FlyInsCheckedOn,
    note: "A fly-in: no PPR for radio aircraft (non-radio aircraft must phone). The fair's own briefing notes are published on the airfield's event page before the fair; read them first.",
  },
  {
    id: 'aviaticka-pout-2027',
    name: 'Aviatická pouť (Aviation Fair)',
    ident: 'LKHK',
    startDate: '2027-06-12',
    endDate: '2027-06-13',
    recurrence: 'Annually, a June weekend',
    url: 'https://www.aviatickapout.cz/',
    source: {
      name: 'Aviatická pouť official site',
      url: 'https://www.aviatickapout.cz/',
      checkedOn: ResearchCheckedOn,
    },
    arrivalUrl: 'https://www.aviatickapout.cz/arrival-by-private-aircraft/',
    arrivalCheckedOn: FlyInsCheckedOn,
    note: "Arrival by private aircraft is by request to the airport's handling team in advance, with limited capacity and no movements during the display. The linked page is the 2026 edition's: check it again for 2027.",
  },
  {
    id: 'sanicole-airshow-2027',
    name: 'Sanicole International Airshow',
    ident: 'EBLE',
    startDate: '2027-09-11',
    endDate: '2027-09-12',
    recurrence: 'Annually, mid-September (Saturday sunset show + Sunday day show)',
    url: 'https://www.sanicole.com/',
    source: {
      name: 'Sanicole official site',
      url: 'https://www.sanicole.com/',
      checkedOn: ResearchCheckedOn,
    },
    note: 'An airshow: visitors usually come by road; check with the organiser before flying in.',
  },
  {
    id: 'triple-tree-fly-in-2027',
    name: 'Triple Tree Fly-In',
    ident: 'XK00DL',
    startDate: '2027-09-20',
    endDate: '2027-09-26',
    recurrence: 'Annually, a week in late September',
    url: 'https://www.tta.aero/',
    source: {
      name: 'Triple Tree Aerodrome official site',
      url: 'https://www.tta.aero/',
      checkedOn: ResearchCheckedOn,
    },
    arrivalUrl: 'https://tta.aero/pilot-information',
    arrivalCheckedOn: FlyInsCheckedOn,
    note: "A fly-in: pilots arrive in their own aircraft by the published VFR arrival in the organiser's advisory procedures (linked from the page); carry them aboard.",
  },
  {
    id: 'valdez-fly-in-2027',
    name: 'Valdez Fly-In & Air Show (STOL competition)',
    ident: 'PAVD',
    startDate: '2027-05-22',
    endDate: '2027-05-23',
    recurrence: 'Annually, May (traditionally early May; 2027 later in the month)',
    url: 'https://www.valdezflyin.com/',
    source: {
      name: 'Valdez Fly-In official site',
      url: 'https://www.valdezflyin.com/',
      checkedOn: ResearchCheckedOn,
    },
    arrivalUrl: 'https://www.valdezflyin.com/faqs',
    arrivalCheckedOn: FlyInsCheckedOn,
    note: "An airshow and fly-in: the organiser's pilot information (2026 edition linked; 2027 not out yet) gives the reporting points and frequencies; hours by NOTAM, arrivals hold during the display. Floatplanes use Robe Lake (not in the airport database).",
  },
  {
    id: 'aopa-fly-in-buckeye-2027',
    name: 'AOPA Fly-In at the Buckeye Air Fair',
    ident: 'KBXK',
    startDate: '2027-02-26',
    endDate: '2027-02-28',
    recurrence: 'Annually, February',
    url: 'https://www.aopa.org/buckeye',
    source: {
      name: 'AOPA Buckeye fly-in page',
      url: 'https://www.aopa.org/buckeye',
      checkedOn: ResearchCheckedOn,
    },
    arrivalUrl: 'https://www.aopa.org/buckeye',
    arrivalCheckedOn: FlyInsCheckedOn,
    note: 'An airshow and fly-in: the pilot information packet and the event NOTAM come about four weeks before the event, on the linked page; the airport closes during the show.',
  },
  {
    id: 'wings-over-houston-2027',
    name: 'CAF Wings Over Houston Airshow',
    ident: 'KEFD',
    startDate: '2027-10-16',
    endDate: '2027-10-17',
    recurrence: 'Annually, a mid/late October weekend',
    url: 'https://www.wingsoverhouston.com/',
    source: {
      name: 'U.S. Navy Blue Angels 2027 show schedule (PDF)',
      url: 'https://www.blueangels.navy.mil/assets/docs/schedules/show-2027.pdf',
      checkedOn: ResearchCheckedOn,
    },
    note: 'An airshow: visitors usually come by road; check with the organiser before flying in.',
  },
  {
    id: 'mcas-miramar-air-show-2027',
    name: 'MCAS Miramar Air Show',
    ident: 'KNKX',
    startDate: '2027-09-25',
    endDate: '2027-09-26',
    recurrence: 'Annually, late September / October',
    url: 'https://miramarairshow.com/',
    source: {
      name: 'U.S. Navy Blue Angels 2027 show schedule (PDF)',
      url: 'https://www.blueangels.navy.mil/assets/docs/schedules/show-2027.pdf',
      checkedOn: ResearchCheckedOn,
    },
    note: 'An airshow: visitors usually come by road; check with the organiser before flying in. A military airfield: allow military airfields to fly there.',
  },
  {
    id: 'blue-angels-homecoming-pensacola-2027',
    name: 'Blue Angels Homecoming Air Show (NAS Pensacola)',
    ident: 'KNPA',
    startDate: '2027-11-05',
    endDate: '2027-11-06',
    recurrence: 'Annually, early November',
    url: 'https://www.blueangels.navy.mil/',
    source: {
      name: 'U.S. Navy Blue Angels 2027 show schedule (PDF)',
      url: 'https://www.blueangels.navy.mil/assets/docs/schedules/show-2027.pdf',
      checkedOn: ResearchCheckedOn,
    },
    note: 'An airshow: visitors usually come by road; check with the organiser before flying in. A military airfield: allow military airfields to fly there.',
  },
  {
    id: 'great-new-england-air-show-2027',
    name: 'Great New England Air Show (Westover ARB)',
    ident: 'KCEF',
    startDate: '2027-05-22',
    endDate: '2027-05-23',
    recurrence: 'Roughly biennial, May',
    url: 'https://www.westover.afrc.af.mil/',
    source: {
      name: 'U.S. Navy Blue Angels 2027 show schedule (PDF)',
      url: 'https://www.blueangels.navy.mil/assets/docs/schedules/show-2027.pdf',
      checkedOn: ResearchCheckedOn,
    },
    note: 'An airshow: visitors usually come by road; check with the organiser before flying in. A military airfield: allow military airfields to fly there.',
  },
  {
    id: 'dayton-air-show-2027',
    name: 'Dayton Air Show',
    ident: 'KDAY',
    startDate: '2027-06-26',
    endDate: '2027-06-27',
    recurrence: 'Annually, late June weekend',
    url: 'https://www.daytonairshow.com/',
    source: {
      name: 'Dayton Air Show official site',
      url: 'https://www.daytonairshow.com/',
      checkedOn: ResearchCheckedOn,
    },
    note: 'An airshow: visitors usually come by road; check with the organiser before flying in.',
  },
  {
    id: 'wings-over-shellharbour-2027',
    name: 'Wings Over Shellharbour (formerly Wings Over Illawarra)',
    ident: 'YWOL',
    startDate: '2027-05-22',
    endDate: '2027-05-23',
    recurrence: 'Annually, autumn weekend (March-May)',
    url: 'https://wingsovershellharbour.com.au/',
    source: {
      name: 'Wings Over Shellharbour official site',
      url: 'https://wingsovershellharbour.com.au/',
      checkedOn: ResearchCheckedOn,
    },
    note: 'An airshow: visitors usually come by road; check with the organiser before flying in.',
  },
  {
    id: 'aero-india',
    name: 'Aero India',
    ident: 'VOYK',
    recurrence: 'Every odd year, February',
    url: 'https://aeroindia.gov.in/',
    source: null,
    note: 'An airshow: visitors usually come by road; check with the organiser before flying in. A military airfield: allow military airfields to fly there.',
  },
  {
    id: 'antidotum-airshow-leszno',
    name: 'Antidotum Airshow Leszno',
    ident: 'EPLS',
    recurrence: 'Annually, a June weekend',
    url: 'https://antidotumairshow.pl/en',
    source: null,
    note: 'An airshow: visitors usually come by road; check with the organiser before flying in.',
  },
  {
    id: 'dittinger-flugtage',
    name: 'Dittinger Flugtage',
    ident: 'LSPD',
    recurrence: 'Irregular, typically every few years, August',
    url: 'https://www.aerotelegraph.com/ticker/schweizer-flugshow-dittinger-flugtage-finden-im-august-2027-statt/nj4e5t4',
    source: null,
    note: 'No fly-in: the organiser says arriving by plane is not possible. Fly to a nearby airfield instead.',
  },
  {
    id: 'sola-airshow',
    name: 'Sola Airshow',
    ident: 'ENZV',
    recurrence:
      "Annually, last weekend of May (larger edition in 2027 for Sola Airport's 90th anniversary)",
    url: 'https://www.solaairshow.no/en',
    source: null,
    note: 'An airshow: visitors usually come by road; check with the organiser before flying in.',
  },
  {
    id: 'sleapkosh',
    name: 'SleapKosh',
    ident: 'EGCV',
    startDate: '2027-07-08',
    endDate: '2027-07-11',
    recurrence: 'Annually, mid-July (from 2027 Thursday to Sunday)',
    url: 'https://sleapkosh.co.uk/',
    source: {
      name: 'Shropshire Aero Club, SleapKosh 2027',
      url: 'https://www.shropshireaeroclub.com/sleapkosh2027',
      checkedOn: FlyInsCheckedOn,
    },
    arrivalUrl: 'https://www.shropshireaeroclub.com/sleapkosh2027',
    arrivalCheckedOn: FlyInsCheckedOn,
    note: 'A fly-in for visiting pilots: PPR and wristbands are booked on the linked page once open (the 2027 process is announced there).',
  },
  {
    id: 'national-championship-air-races',
    name: 'National Championship Air Races (Reno air races, now in Roswell)',
    ident: 'KROW',
    recurrence: 'Annually, mid-September (2026: 16-20 Sep)',
    url: 'https://airrace.org/',
    source: null,
    note: "An airshow and fly-in: pilots may arrive in their own aircraft; read the organiser's arrival page first.",
  },
  {
    id: 'sentimental-journey-fly-in',
    name: 'Sentimental Journey Fly-In (Piper Cub)',
    ident: 'KLHV',
    recurrence: 'Annually, mid-June week (2026: 9-14 June)',
    url: 'https://sj.clubexpress.com/',
    source: null,
    note: "A fly-in: pilots arrive in their own aircraft; read the organiser's arrival page first.",
  },
  {
    id: 'blakesburg-homecoming-fly-in',
    name: 'Antique Airplane Association Homecoming Fly-In (Blakesburg)',
    ident: 'IA27',
    startDate: '2027-09-01',
    endDate: '2027-09-05',
    recurrence: 'Annually, the days leading up to Labor Day',
    url: 'https://antiqueairfield.com/',
    source: {
      name: 'Antique Airfield, Homecoming Fly-In page',
      url: 'https://antiqueairfield.com/fly-in/',
      checkedOn: FlyInsCheckedOn,
    },
    arrivalUrl: 'https://antiqueairfield.com/about/airfield-rules/',
    arrivalCheckedOn: FlyInsCheckedOn,
    alternates: ['KOTM', 'KOOA', '4C8', 'KTVK', '4K6'],
    note: "A fly-in for members of the Antique Airplane Association and their guests: no radio, a flagman at the runway, carry fuel for several attempts. The airfield rules name Ottumwa, Oskaloosa, Albia, Centerville and Bloomfield as diversions: the last leg's first alternates.",
  },
  {
    id: 'iruma-air-show',
    name: 'Iruma Air Show (JASDF Iruma Air Base)',
    ident: 'RJTJ',
    recurrence: 'Annually, 3 November (Culture Day)',
    url: 'https://www.mod.go.jp/asdf/iruma/',
    source: null,
    note: 'An airshow: visitors usually come by road; check with the organiser before flying in. A military airfield: allow military airfields to fly there.',
  },
  {
    id: 'misawa-air-fest',
    name: 'Misawa Air Fest',
    ident: 'RJSM',
    recurrence: 'Annually, September (2026: 20 Sep)',
    url: 'https://www.misawa.af.mil/Misawa-Air-Fest',
    source: null,
    note: 'An airshow: visitors usually come by road; check with the organiser before flying in. A military airfield: allow military airfields to fly there.',
  },
  {
    id: 'domingo-aereo-afa',
    name: 'Domingo Aéreo - Academia da Força Aérea',
    ident: 'SBYS',
    recurrence: 'Annually, date varies (2026: 1 Nov)',
    url: 'https://www.fab.mil.br/',
    source: null,
    note: 'An airshow: visitors usually come by road; check with the organiser before flying in. A military airfield: allow military airfields to fly there.',
  },
  {
    id: 'f-air-colombia',
    name: 'F-AIR Colombia',
    ident: 'SKRG',
    recurrence: 'Every odd year, July',
    url: 'https://www.f-aircolombia.com.co/',
    source: null,
    note: 'An airshow: visitors usually come by road; check with the organiser before flying in.',
  },
  {
    id: 'seoul-adex',
    name: 'Seoul ADEX',
    ident: 'RKSM',
    recurrence: 'Every odd year, October',
    url: 'https://www.seouladex.com/',
    source: null,
    note: 'An airshow: visitors usually come by road; check with the organiser before flying in. A military airfield: allow military airfields to fly there.',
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
        'arlington-fly-in',
        'Arlington Fly-In',
        'KAWO',
        'Every July',
        'https://www.arlingtonflyin.org/',
      ],
      [
        'copperstate',
        'Copperstate Fly-In',
        'KCGZ',
        'Every October',
        'https://www.copperstate.org/',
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
