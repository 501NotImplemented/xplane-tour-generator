/**
 * The user's choice of base map, kept in the browser's local storage: it is a
 * view preference of this window, not a setting the server needs.
 */
import { BaseMap, DefaultBaseMap } from './map.constants';

const StorageKey = 'xtour.baseMap';

/** A stored value back to a base map; anything unknown gives the default. */
export function parseBaseMap(value: string | null): BaseMap {
  return (Object.values(BaseMap) as string[]).includes(value ?? '')
    ? (value as BaseMap)
    : DefaultBaseMap;
}

export function loadBaseMap(storage: Pick<Storage, 'getItem'> = localStorage): BaseMap {
  return parseBaseMap(storage.getItem(StorageKey));
}

export function saveBaseMap(
  baseMap: BaseMap,
  storage: Pick<Storage, 'setItem'> = localStorage,
): void {
  storage.setItem(StorageKey, baseMap);
}
