/**
 * A lookup for the companion's current leg: started once per key and
 * never waited for, so the state the tablet polls stays quick. Until it
 * answers there is nothing; when it fails, the fallback.
 */
export function latestLookup<T>(
  fallback: T,
): (key: string, start: () => Promise<T>) => T | undefined {
  let latest: { key: string; value: T | undefined } | undefined;
  return (key, start) => {
    if (latest?.key !== key) {
      const entry: { key: string; value: T | undefined } = { key, value: undefined };
      latest = entry;
      start().then(
        (value) => {
          entry.value = value;
        },
        () => {
          entry.value = fallback;
        },
      );
    }
    return latest.value;
  };
}
