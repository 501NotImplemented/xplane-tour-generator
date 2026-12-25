export const SceneryFolderLimit = {
  /** How deep below the chosen folder packs and archives are looked for. */
  maxDepth: 6,
  /** apt.dat files read from one archive (an archive may bring several packs). */
  maxPacksPerFile: 8,
} as const;
