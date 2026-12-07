/**
 * The IFR cruise level of a leg (plan, section 22, "IFR tours"): the
 * semicircular rule by magnetic track (000–179° odd thousands, 180–359°
 * even), at most the class's ceiling and low enough to climb and descend
 * on the leg, at least `IfrLevel.clearanceFeet` above both airports.
 *
 * Only the airports are known, not the terrain or the minimum enroute
 * altitudes between them: a start for planning.
 */
import { AircraftClassId } from '../generator/generator.constants';
import { fliesOddThousands } from '../tour/vfr-altitude';
import { IfrLevel } from './navdata.constants';

/** The highest level each class is planned at: editable defaults, not aircraft data. */
export const IfrCeilingFeet: Readonly<Record<AircraftClassId, number>> = {
  [AircraftClassId.ultralight]: 8000,
  [AircraftClassId.stol]: 10_000,
  [AircraftClassId.lightPiston]: 12_000,
  [AircraftClassId.turboprop]: 25_000,
  [AircraftClassId.regionalTurboprop]: 25_000,
  [AircraftClassId.jet]: 39_000,
  [AircraftClassId.seaplane]: 10_000,
  [AircraftClassId.helicopter]: 8000,
};

const Thousand = 1000;
const Parity = 2;

export function ifrCruiseFeet(
  classId: AircraftClassId,
  distanceNm: number,
  courseMagnetic: number,
  elevations: readonly (number | null | undefined)[],
): number {
  const known = elevations.filter((value): value is number => typeof value === 'number');
  const floor = Math.max(IfrLevel.minimumFeet, Math.max(0, ...known) + IfrLevel.clearanceFeet);
  const ceiling = Math.max(
    floor,
    Math.min(IfrCeilingFeet[classId], distanceNm * IfrLevel.feetPerLegNm),
  );
  const odd = fliesOddThousands(courseMagnetic);
  const fits = (thousands: number): boolean => (thousands % Parity === 1) === odd;
  // The highest fitting level up to the ceiling, else the lowest above the floor.
  for (
    let thousands = Math.floor(ceiling / Thousand);
    thousands * Thousand >= floor;
    thousands -= 1
  ) {
    if (fits(thousands)) return thousands * Thousand;
  }
  let thousands = Math.ceil(floor / Thousand);
  while (!fits(thousands)) thousands += 1;
  return thousands * Thousand;
}
