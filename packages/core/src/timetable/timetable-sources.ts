/**
 * Where a pilot finds timetables to read in (plan, section 22.1,
 * "To discover", explored 2026-12-08). Links only: the app never fetches
 * or keeps their pages or scans; the pilot opens them and reads a page in
 * with the timetable screen. Neither site grants reuse of its data.
 */
export const TimetableSourceId = {
  timetableImages: 'timetable-images',
  avitta: 'avitta',
} as const;
export type TimetableSourceId = (typeof TimetableSourceId)[keyof typeof TimetableSourceId];

export interface TimetableSource {
  readonly id: TimetableSourceId;
  readonly name: string;
  /** Who keeps it, as the site says. */
  readonly by: string;
  readonly url: string;
  /** Pages worth opening first. */
  readonly links: readonly { readonly label: string; readonly url: string }[];
}

export const TimetableSources: readonly TimetableSource[] = [
  {
    id: TimetableSourceId.timetableImages,
    name: 'Airline Timetable Images',
    by: 'Björn Larsson and David Zekria',
    url: 'https://www.timetableimages.com/',
    links: [
      {
        label: 'Complete timetables',
        url: 'https://www.timetableimages.com/ttimages/complete/complete.htm',
      },
      { label: 'Aeroflot', url: 'https://www.timetableimages.com/ttimages/su.htm' },
    ],
  },
  {
    id: TimetableSourceId.avitta,
    name: 'Flight Schedule Archive (avitta.site)',
    by: 'avitta.site',
    url: 'https://avitta.site/en/',
    links: [
      { label: 'Operators', url: 'https://avitta.site/en/operators/' },
      {
        label: 'Soviet Union operators',
        url: 'https://avitta.site/en/territories/operators/su',
      },
    ],
  },
];
