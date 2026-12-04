/**
 * Reproducible randomness (plan, section 3.4): the same seed gives the same
 * candidates. Mulberry32 is small, fast and good enough for choosing stops;
 * it is not for anything secret.
 */

const Uint32 = 0x1_0000_0000;
const MulberryIncrement = 0x6d2b79f5;
const ShiftA = 15;
const ShiftB = 7;
const ShiftC = 14;
const OrA = 1;
const OrB = 61;
/** FNV-1a, 32 bit. */
const FnvOffset = 0x811c9dc5;
const FnvPrime = 0x01000193;

export type Random = () => number;

/** A generator of numbers in [0, 1) from a seed. */
export function seededRandom(seed: number): Random {
  let state = seed >>> 0;
  return () => {
    state = (state + MulberryIncrement) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> ShiftA), t | OrA);
    t ^= t + Math.imul(t ^ (t >>> ShiftB), t | OrB);
    return ((t ^ (t >>> ShiftC)) >>> 0) / Uint32;
  };
}

/** A text seed ("alaska-2026") as a number. */
export function seedFromText(text: string): number {
  let hash = FnvOffset;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, FnvPrime);
  }
  return hash >>> 0;
}

/** Picks one item; weights need not sum to 1. Undefined for an empty list. */
export function weightedPick<T>(
  items: readonly T[],
  weight: (item: T) => number,
  random: Random,
): T | undefined {
  let total = 0;
  for (const item of items) total += weight(item);
  if (total <= 0) return undefined;
  let left = random() * total;
  for (const item of items) {
    left -= weight(item);
    if (left < 0) return item;
  }
  return items.at(-1);
}
