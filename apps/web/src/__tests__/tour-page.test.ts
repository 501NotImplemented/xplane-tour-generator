import { describe, expect, it } from 'vitest';
import { TourPage, tourPageAfterKey } from '../tour-page';

describe('tourPageAfterKey', () => {
  it('moves between the overview and the edit page with the arrows, round the end', () => {
    expect(tourPageAfterKey(TourPage.info, 'ArrowRight')).toBe(TourPage.edit);
    expect(tourPageAfterKey(TourPage.edit, 'ArrowRight')).toBe(TourPage.info);
    expect(tourPageAfterKey(TourPage.info, 'ArrowLeft')).toBe(TourPage.edit);
    expect(tourPageAfterKey(TourPage.edit, 'ArrowLeft')).toBe(TourPage.info);
  });

  it('goes to the first or last page with Home and End and ignores other keys', () => {
    expect(tourPageAfterKey(TourPage.edit, 'Home')).toBe(TourPage.info);
    expect(tourPageAfterKey(TourPage.info, 'End')).toBe(TourPage.edit);
    expect(tourPageAfterKey(TourPage.info, 'Enter')).toBeUndefined();
  });
});
