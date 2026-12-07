/**
 * How a grand tour shows a region: its OurAirports name ("Lviv Oblast")
 * rather than the bare ISO 3166-2 code ("UA-46"), which stays in a tooltip.
 * OurAirports files airports with no known region under "<country>-U-A".
 */
import { CommonKey } from '@xtour/core';
import type { TFunction } from 'i18next';

export interface LabelledRegion {
  readonly code: string;
  readonly name?: string | undefined;
}

const UnassignedSuffix = '-U-A';

export function regionLabel(region: LabelledRegion, t: TFunction): string {
  if (region.code.endsWith(UnassignedSuffix)) return t(CommonKey.grandRegionUnknown);
  return region.name ?? region.code;
}

/** Regions by their label, the unknown region last. */
export function byRegionLabel<Region extends LabelledRegion>(
  regions: readonly Region[],
  t: TFunction,
  language: string,
): Region[] {
  const collator = new Intl.Collator(language);
  const unknown = (region: Region) => region.code.endsWith(UnassignedSuffix);
  return [...regions].sort(
    (a, b) =>
      Number(unknown(a)) - Number(unknown(b)) ||
      collator.compare(regionLabel(a, t), regionLabel(b, t)),
  );
}
