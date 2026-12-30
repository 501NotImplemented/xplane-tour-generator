/**
 * Airports whose scenery waits in a scenery folder (scenery-folder.ts), as
 * the generator sees them. The pilot downloaded those packs to fly there,
 * so by default a route goes to them wherever the aircraft, the leg range
 * and the pilot's rules let it; airports X-Plane does not have yet may be
 * stops too, but never what a flight falls back on (alternates, customs,
 * fuel): those must be there on the day.
 */
import { FolderScenery } from '../airports/scenery-folder';
import { FolderSceneryShare } from './generator.constants';
import type { GeneratorAirport } from './generator-types';

/** The airports X-Plane has: all that may be an alternate or a connecting stop. */
export function airportsInXPlane(pool: readonly GeneratorAirport[]): readonly GeneratorAirport[] {
  return pool.some((airport) => airport.notInXPlane === true)
    ? pool.filter((airport) => airport.notInXPlane !== true)
    : pool;
}

/** The pool a request plans with: told to ignore the folders, it knows nothing of them. */
export function folderSceneryPool(
  pool: readonly GeneratorAirport[],
  choice: FolderScenery | undefined,
): readonly GeneratorAirport[] {
  if (choice !== FolderScenery.ignore) return pool;
  return airportsInXPlane(pool).map((airport) => {
    if (airport.sceneryFolder === undefined) return airport;
    const plain: { -readonly [Key in keyof GeneratorAirport]: GeneratorAirport[Key] } = {
      ...airport,
    };
    delete plain.sceneryFolder;
    return plain;
  });
}

/** Whether the scenery a request asks for allows an airport as a stop. */
export function sceneryAllows(
  airport: GeneratorAirport,
  installedOnly: boolean,
  choice: FolderScenery | undefined,
): boolean {
  const folderOnly = choice === FolderScenery.only;
  if (!installedOnly && !folderOnly) return true;
  return (
    (installedOnly && airport.installedScenery) || (folderOnly && airport.sceneryFolder === true)
  );
}

/**
 * Weights for a random choice in which the airports of a scenery folder,
 * when there are any, hold together at least `FolderSceneryShare` of the
 * chance, however many others are in range. With none, the weights are
 * `weight` as it is, so routes without a folder come out as before.
 */
export function folderWeights<T>(
  choices: readonly T[],
  airportOf: (choice: T) => GeneratorAirport,
  weight: (choice: T) => number,
): (choice: T) => number {
  let folder = 0;
  let others = 0;
  for (const choice of choices) {
    if (airportOf(choice).sceneryFolder === true) folder += weight(choice);
    else others += weight(choice);
  }
  if (folder === 0 || others === 0) return weight;
  const boost = Math.max(1, ((FolderSceneryShare / (1 - FolderSceneryShare)) * others) / folder);
  return (choice) => weight(choice) * (airportOf(choice).sceneryFolder === true ? boost : 1);
}
