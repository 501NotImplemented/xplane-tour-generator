/**
 * The pilot's sight density, shared by every opened leg: read once from
 * the server, changed from any leg, and every leg looks its sights up
 * again (plan, section 22, ideas from AiROGUIDE, item 2).
 */
import { useSyncExternalStore } from 'react';
import { SightDensity } from '@xtour/core';
import { api } from './api-client';

let current: SightDensity = SightDensity.normal;
let loaded = false;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((listener) => listener());

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (!loaded) {
    loaded = true;
    api.sightDensity().then(
      (density) => {
        if (density === current) return;
        current = density;
        tell();
      },
      () => undefined,
    );
  }
  return () => listeners.delete(listener);
}

export function useSightDensity(): SightDensity {
  return useSyncExternalStore(subscribe, () => current);
}

/** Keeps the choice on the server; every leg shown looks again. */
export async function chooseSightDensity(density: SightDensity): Promise<void> {
  current = await api.setSightDensity(density);
  tell();
}
