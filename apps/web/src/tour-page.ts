/**
 * The two pages of an open tour: the overview (what the tour is, how to fly
 * it) and the edit page (every form that changes it).
 */
export const TourPage = {
  info: 'info',
  edit: 'edit',
} as const;
export type TourPage = (typeof TourPage)[keyof typeof TourPage];

/** In the order of the tabs. */
export const TourPages: readonly TourPage[] = [TourPage.info, TourPage.edit];

/** The tab an arrow, Home or End key moves to; undefined for any other key. */
export function tourPageAfterKey(page: TourPage, key: string): TourPage | undefined {
  const index = TourPages.indexOf(page);
  const last = TourPages.length - 1;
  switch (key) {
    case 'ArrowRight':
      return TourPages[index === last ? 0 : index + 1];
    case 'ArrowLeft':
      return TourPages[index === 0 ? last : index - 1];
    case 'Home':
      return TourPages[0];
    case 'End':
      return TourPages[last];
    default:
      return undefined;
  }
}

/** The parts of the edit page, as tabs. */
export const EditPart = {
  route: 'route',
  rules: 'rules',
  look: 'look',
  publish: 'publish',
} as const;
export type EditPart = (typeof EditPart)[keyof typeof EditPart];

/** Whether the details typed are being saved or were saved. */
export const SaveState = { saving: 'saving', saved: 'saved', failed: 'failed' } as const;
export type SaveState = (typeof SaveState)[keyof typeof SaveState];
