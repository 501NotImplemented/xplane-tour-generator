/**
 * The aircraft type field of the planning, grand tour, series and import
 * forms: grouped options with typical types, and under them what the
 * generator does with the chosen class.
 */
import { useTranslation } from 'react-i18next';
import { CommonKey, type AircraftClassId } from '@xtour/core';
import { aircraftClassGroups, aircraftClassSummary } from './aircraft-class-view';
import { useLengthUnit } from './length-unit';

export function AircraftClassSelect({
  value,
  onChange,
  className,
  hint,
}: {
  readonly value: AircraftClassId;
  readonly onChange: (id: AircraftClassId) => void;
  readonly className?: string | undefined;
  /** Replaces what the generator does with the class (the ferry planner uses it for runways only). */
  readonly hint?: string;
}) {
  const { t } = useTranslation();
  const { unit } = useLengthUnit();
  return (
    <label className={['aircraft-field', className].filter(Boolean).join(' ')}>
      {t(CommonKey.generatorAircraft)}{' '}
      <select value={value} onChange={(event) => onChange(event.target.value as AircraftClassId)}>
        {aircraftClassGroups(t).map((group) => (
          <optgroup key={group.label} label={group.label}>
            {group.options.map((option) => (
              <option key={option.id} value={option.id}>
                {option.text}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
      <span className="field-hint">{hint ?? aircraftClassSummary(value, unit, t)}</span>
    </label>
  );
}
