import { describe, expect, it } from 'vitest';
import { loadBaseMap, parseBaseMap, saveBaseMap } from '../base-map-choice';
import { BaseMap, DefaultBaseMap } from '../map.constants';

describe('base map choice', () => {
  it('reads back a stored choice', () => {
    expect(parseBaseMap(BaseMap.simple)).toBe(BaseMap.simple);
    expect(parseBaseMap(BaseMap.topographic)).toBe(BaseMap.topographic);
  });

  it('falls back to the default for nothing or an unknown value', () => {
    expect(parseBaseMap(null)).toBe(DefaultBaseMap);
    expect(parseBaseMap('satellite')).toBe(DefaultBaseMap);
  });

  it('saves and loads through the given storage', () => {
    const items = new Map<string, string>();
    const storage = {
      getItem: (key: string) => items.get(key) ?? null,
      setItem: (key: string, value: string) => void items.set(key, value),
    };
    saveBaseMap(BaseMap.simple, storage);
    expect(loadBaseMap(storage)).toBe(BaseMap.simple);
  });
});
