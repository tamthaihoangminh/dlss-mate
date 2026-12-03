/** Compares two version numbers such as "310.9.16", "2.14.16.0" or "26.1025.0009".
 * Returns a negative number when the first is older, 0 when they are the same, positive when it is newer.
 * Parts are compared as numbers where they are numbers, and as text otherwise. */
export function compareVersions(first: string, second: string): number {
  const left = first.split(/[.,;_-\s]+/).filter((part) => part !== "");
  const right = second.split(/[.,;_-\s]+/).filter((part) => part !== "");
  const count = Math.max(left.length, right.length);
  for (let index = 0; index < count; index += 1) {
    const a = left[index] ?? "0";
    const b = right[index] ?? "0";
    if (a === b) continue;
    const numeric = /^\d+$/.test(a) && /^\d+$/.test(b);
    if (numeric) return Number(a) !== Number(b) ? (Number(a) < Number(b) ? -1 : 1) : 0;
    return a < b ? -1 : 1;
  }
  return 0;
}

/** The newest of a list of items that each carry a version, or undefined when there is none. */
export function newest<T>(items: T[], versionOf: (item: T) => string | null | undefined): T | undefined {
  let best: T | undefined;
  for (const item of items) {
    const version = versionOf(item);
    if (!version) continue;
    if (best === undefined || compareVersions(version, versionOf(best) ?? "") > 0) best = item;
  }
  return best;
}
