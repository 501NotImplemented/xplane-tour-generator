/**
 * The profile form's text fields and the profile they make. An empty or
 * unreadable number stays missing (null): nothing is guessed.
 */
import {
  FuelUnit,
  PerformanceSource,
  type AircraftClassId,
  type AircraftPerformance,
} from '@xtour/core';

export interface ProfileDraft {
  readonly name: string;
  readonly aircraftType: string;
  readonly fuelUnit: FuelUnit;
  readonly jetFuel: boolean;
  readonly usableFuel: string;
  readonly taxiFuel: string;
  readonly cruiseSpeed: string;
  readonly cruiseFuelFlow: string;
  /** The class the pilot set; '': guessed from the fuel and the speed. */
  readonly aircraftClass: AircraftClassId | '';
  /** What the form does not show, kept as it was (an imported profile's climb, descent). */
  readonly rest: Pick<
    AircraftPerformance,
    'source' | 'fileName' | 'climb' | 'descent' | 'minRunwayFeet'
  >;
}

const shown = (value: number | null): string => (value === null ? '' : String(value));

/** A number above 0, else missing. Accepts a decimal comma. */
export function draftNumber(text: string): number | null {
  const trimmed = text.trim().replace(',', '.');
  if (trimmed === '') return null;
  const number = Number(trimmed);
  return Number.isFinite(number) && number > 0 ? number : null;
}

export function emptyProfileDraft(): ProfileDraft {
  const unset = { speedKts: null, fuelFlowPerHour: null, verticalSpeedFpm: null };
  return {
    name: '',
    aircraftType: '',
    fuelUnit: FuelUnit.pounds,
    jetFuel: false,
    usableFuel: '',
    taxiFuel: '',
    cruiseSpeed: '',
    cruiseFuelFlow: '',
    aircraftClass: '',
    rest: {
      source: PerformanceSource.manual,
      fileName: null,
      climb: unset,
      descent: unset,
      minRunwayFeet: null,
    },
  };
}

export function profileDraft(profile: AircraftPerformance): ProfileDraft {
  return {
    name: profile.name,
    aircraftType: profile.aircraftType ?? '',
    fuelUnit: profile.fuelUnit,
    jetFuel: profile.jetFuel,
    usableFuel: shown(profile.usableFuel),
    taxiFuel: shown(profile.taxiFuel),
    cruiseSpeed: shown(profile.cruise.speedKts),
    cruiseFuelFlow: shown(profile.cruise.fuelFlowPerHour),
    aircraftClass: profile.aircraftClass ?? '',
    rest: {
      source: profile.source,
      fileName: profile.fileName,
      climb: profile.climb,
      descent: profile.descent,
      minRunwayFeet: profile.minRunwayFeet,
    },
  };
}

export function profileFromDraft(draft: ProfileDraft): AircraftPerformance {
  const type = draft.aircraftType.trim().toUpperCase();
  return {
    ...draft.rest,
    name: draft.name.trim(),
    aircraftType: type === '' ? null : type,
    fuelUnit: draft.fuelUnit,
    jetFuel: draft.jetFuel,
    usableFuel: draftNumber(draft.usableFuel),
    taxiFuel: draftNumber(draft.taxiFuel),
    cruise: {
      speedKts: draftNumber(draft.cruiseSpeed),
      fuelFlowPerHour: draftNumber(draft.cruiseFuelFlow),
    },
    aircraftClass: draft.aircraftClass === '' ? null : draft.aircraftClass,
  };
}
