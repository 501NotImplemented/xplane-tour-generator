/**
 * The popup of a sight on the map: its name linked to its source, and on
 * a saved tour's opened leg a button that makes it a mandatory waypoint of
 * that leg (or takes it away), one per leg when several pass it.
 */
import type { TFunction } from 'i18next';
import { CommonKey, type Sight } from '@xtour/core';
import type { SightWaypointAction } from '../sight-waypoint';

export interface SightLegAction {
  readonly sight: Sight;
  /** "EDFE–EDOU". */
  readonly leg: string;
  readonly action: SightWaypointAction;
}

export function sightPopupElement(
  sight: Sight,
  legs: readonly SightLegAction[],
  t: TFunction,
  close: () => void,
): HTMLElement {
  const element = document.createElement('div');
  element.className = 'airport-info sight-popup';
  const title = document.createElement('strong');
  const link = document.createElement('a');
  link.href = sight.url;
  link.target = '_blank';
  link.rel = 'noreferrer';
  link.textContent = sight.name;
  title.append(link);
  element.append(title);
  for (const { sight: onLeg, leg, action } of legs) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'popup-action';
    button.disabled = action.busy === true;
    const key = action.isWaypoint(onLeg)
      ? CommonKey.sightsWaypointRemove
      : CommonKey.sightsWaypointAdd;
    button.textContent = legs.length > 1 ? `${t(key)} · ${leg}` : t(key);
    button.addEventListener('click', () => {
      close();
      action.toggle(onLeg);
    });
    element.append(button);
  }
  return element;
}
