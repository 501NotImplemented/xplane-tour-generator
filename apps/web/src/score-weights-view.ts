/**
 * The score weights form (section 4): every part's weight as the form shows
 * it, and what is saved — {} when every part is balanced, so the settings
 * and the requests stay short.
 */
import {
  ScoreParts,
  ScoreWeight,
  scoreWeightsOf,
  type ScorePart,
  type ScoreWeights,
} from '@xtour/core';

export type WeightDraft = Readonly<Record<ScorePart, number>>;

export function weightDraft(saved: ScoreWeights | undefined): WeightDraft {
  return scoreWeightsOf(saved);
}

/** Only the parts that differ from the balanced weight. */
export function weightsToSave(draft: WeightDraft): ScoreWeights {
  return Object.fromEntries(
    ScoreParts.filter((part) => draft[part] !== ScoreWeight[part]).map((part) => [
      part,
      draft[part],
    ]),
  );
}

export function isBalanced(draft: WeightDraft): boolean {
  return Object.keys(weightsToSave(draft)).length === 0;
}

export function anyPartOn(draft: WeightDraft): boolean {
  return ScoreParts.some((part) => draft[part] > 0);
}
