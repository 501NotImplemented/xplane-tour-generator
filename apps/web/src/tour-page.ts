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
