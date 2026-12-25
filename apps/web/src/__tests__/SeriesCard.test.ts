import { describe, expect, it } from 'vitest';
import { SeriesPresets } from '@xtour/core';
import { EmptyForm, presetForm, templateOf } from '../SeriesCard';

describe('series templates shipped as presets', () => {
  it('fill the form so that it gives the preset template back', () => {
    for (const preset of SeriesPresets) {
      const form = { ...EmptyForm, ...presetForm(preset, preset.template.name) };
      expect(templateOf(form)).toEqual({ ...preset.template, folderScenery: 'prefer' });
    }
  });
});
