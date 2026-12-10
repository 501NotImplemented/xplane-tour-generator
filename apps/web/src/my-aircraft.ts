/**
 * "My aircraft": the one aircraft the pilot flies, picked once and used by
 * the planning form, the ferry planner and the tour list. A profile carries
 * its class; without a profile only a class is kept.
 */
import {
  AircraftClassId,
  profileClass,
  type AircraftProfile,
  type RequiredPerformance,
} from '@xtour/core';

export type ListedProfile = AircraftProfile & {
  readonly missing: readonly RequiredPerformance[];
};

export interface MyAircraft {
  /** The chosen profile; null: a class alone. */
  readonly profileId: string | null;
  /** The class kept with no profile, or the profile's when it was picked. */
  readonly aircraftClass: AircraftClassId;
}

export const NoMyAircraft: MyAircraft = {
  profileId: null,
  aircraftClass: AircraftClassId.lightPiston,
};

const StorageKey = 'xtour.myAircraft';
/** Sent on the window when the choice changes, so every picker follows. */
export const MyAircraftEvent = 'xtour-my-aircraft';

const classes: readonly string[] = Object.values(AircraftClassId);

export function loadMyAircraft(): MyAircraft {
  try {
    const stored = JSON.parse(localStorage.getItem(StorageKey) ?? 'null') as unknown;
    if (typeof stored !== 'object' || stored === null) return NoMyAircraft;
    const { profileId, aircraftClass } = stored as Record<string, unknown>;
    if (typeof aircraftClass !== 'string' || !classes.includes(aircraftClass)) return NoMyAircraft;
    return {
      profileId: typeof profileId === 'string' ? profileId : null,
      aircraftClass: aircraftClass as AircraftClassId,
    };
  } catch {
    return NoMyAircraft;
  }
}

/** Whether the pilot has picked their aircraft at all (else NoMyAircraft stands in). */
export function myAircraftChosen(): boolean {
  try {
    return localStorage.getItem(StorageKey) !== null;
  } catch {
    return false;
  }
}

export function saveMyAircraft(next: MyAircraft): void {
  try {
    localStorage.setItem(StorageKey, JSON.stringify(next));
  } catch {
    // Storage refused (private window): the choice lasts this page only.
  }
  window.dispatchEvent(new CustomEvent(MyAircraftEvent));
}

export interface ResolvedAircraft {
  /** The chosen profile, when it is still there. */
  readonly profile: ListedProfile | undefined;
  readonly aircraftClass: AircraftClassId;
}

/** The choice against today's profiles: a profile's class follows its edits. */
export function resolveMyAircraft(
  choice: MyAircraft,
  profiles: readonly ListedProfile[],
): ResolvedAircraft {
  const profile =
    choice.profileId === null
      ? undefined
      : profiles.find((candidate) => candidate.id === choice.profileId);
  return {
    profile,
    aircraftClass: profile === undefined ? choice.aircraftClass : profileClass(profile),
  };
}

/** The select's value: "profile:<id>" or "class:<id>". */
export function choiceValue(choice: MyAircraft, resolved: ResolvedAircraft): string {
  return resolved.profile === undefined
    ? `class:${choice.aircraftClass}`
    : `profile:${resolved.profile.id}`;
}

/** The choice a select value names; undefined for an unknown value. */
export function choiceFromValue(
  value: string,
  profiles: readonly ListedProfile[],
): MyAircraft | undefined {
  const [kind, id = ''] = value.split(/:(.*)/s);
  if (kind === 'class' && classes.includes(id))
    return { profileId: null, aircraftClass: id as AircraftClassId };
  const profile = profiles.find((candidate) => candidate.id === id);
  if (kind === 'profile' && profile !== undefined)
    return { profileId: profile.id, aircraftClass: profileClass(profile) };
  return undefined;
}
