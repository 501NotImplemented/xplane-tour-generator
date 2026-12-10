/**
 * What a picked file is, for the one Import of Tours: a grand tour package,
 * a tour package, or a flight plan.
 */
import { PlanFileExtensions } from '@xtour/core';

export const PickedKind = {
  grandTour: 'grand-tour',
  tour: 'tour',
  plan: 'plan',
  other: 'other',
} as const;
export type PickedKind = (typeof PickedKind)[keyof typeof PickedKind];

const PackageExtension = '.xtour';
/**
 * The file a grand tour package holds (GrandPackageFile in the api
 * package). A zip keeps its file names uncompressed, so the name is found
 * in the bytes without unpacking.
 */
const GrandTourEntry = 'grand-tour.json';

function extension(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot === -1 ? '' : name.slice(dot).toLowerCase();
}

/** Whether the bytes hold the ASCII text anywhere. */
export function holdsText(bytes: Uint8Array, text: string): boolean {
  const wanted = [...text].map((char) => char.charCodeAt(0));
  const first = wanted[0];
  if (first === undefined) return true;
  for (let at = bytes.indexOf(first); at !== -1; at = bytes.indexOf(first, at + 1)) {
    if (wanted.every((code, offset) => bytes[at + offset] === code)) return true;
  }
  return false;
}

export async function pickedKind(file: File): Promise<PickedKind> {
  const ext = extension(file.name);
  if (ext === PackageExtension) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    return holdsText(bytes, GrandTourEntry) ? PickedKind.grandTour : PickedKind.tour;
  }
  return PlanFileExtensions.includes(ext) ? PickedKind.plan : PickedKind.other;
}

/** What the file input offers. */
export const ImportAccept = [PackageExtension, ...PlanFileExtensions].join(',');
