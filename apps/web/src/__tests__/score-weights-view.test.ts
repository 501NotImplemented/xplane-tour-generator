import { describe, expect, it } from 'vitest';
import { anyPartOn, isBalanced, weightDraft, weightsToSave } from '../score-weights-view';

describe('score weights form', () => {
  it('shows the balanced weight for every part not saved', () => {
    const draft = weightDraft({ scenery: 3 });
    expect(draft.scenery).toBe(3);
    expect(draft.legFit).toBe(1);
    expect(draft.daylight).toBe(1);
  });

  it('saves only the parts that differ from balanced', () => {
    expect(weightsToSave({ ...weightDraft(undefined), scenery: 2.5, spread: 0 })).toEqual({
      scenery: 2.5,
      spread: 0,
    });
    expect(weightsToSave(weightDraft({}))).toEqual({});
  });

  it('knows a balanced draft and one with every part off', () => {
    expect(isBalanced(weightDraft(undefined))).toBe(true);
    expect(isBalanced(weightDraft({ variety: 0 }))).toBe(false);
    const off = weightDraft({
      legFit: 0,
      variety: 0,
      scenery: 0,
      gaSuitability: 0,
      alternates: 0,
      spread: 0,
      daylight: 0,
    });
    expect(anyPartOn(off)).toBe(false);
    expect(anyPartOn(weightDraft({ legFit: 0 }))).toBe(true);
  });
});
