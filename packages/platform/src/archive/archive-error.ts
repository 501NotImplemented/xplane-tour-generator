import type { ArchiveProblem } from './archive.constants';

/** Why an archive could not be read, for the pilot to see. */
export class ArchiveError extends Error {
  constructor(
    readonly problem: ArchiveProblem,
    message: string,
  ) {
    super(message);
  }
}
