import { describe, expect, it } from 'vitest';
import { foldForSearch, searchWords } from '../search-text';

describe('foldForSearch', () => {
  it('removes accents and maps letters Unicode does not decompose', () => {
    expect(foldForSearch('Málaga')).toBe('malaga');
    expect(foldForSearch('RØRVIK Ryum')).toBe('rorvik ryum');
    expect(foldForSearch('Łódź')).toBe('lodz');
    expect(foldForSearch('Straße')).toBe('strasse');
    expect(foldForSearch('Ærø')).toBe('aero');
  });

  it('keeps Cyrillic, only lower-cased', () => {
    expect(foldForSearch('Київ Жуляни')).toBe('київ жуляни');
    expect(foldForSearch('ЙОШКАР Їжакевичі')).toBe('йошкар їжакевичі');
  });
});

describe('searchWords', () => {
  it('splits on anything that is not a letter or digit', () => {
    expect(searchWords('Kiev - Boryspil (UKBB)')).toEqual(['kiev', 'boryspil', 'ukbb']);
    expect(searchWords('  ')).toEqual([]);
  });
});
