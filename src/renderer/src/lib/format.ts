export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 1024) return `${Math.max(0, bytes)} B`;
  const units = ["KB", "MB", "GB"];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  const size = units[unit] ?? "KB";
  return `${value < 10 ? value.toFixed(1) : Math.round(value)} ${size}`;
}

/** The start of a hash, enough to tell two files apart on screen. The full value stays in the log. */
export function shortHash(hash: string | null | undefined): string {
  return hash ? hash.slice(0, 16) : "Not available";
}

export function formatDate(iso: string | undefined): string {
  if (!iso) return "Not checked yet";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "Not checked yet";
  return date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

export function plural(count: number, singular: string, pluralWord = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : pluralWord}`;
}

/** The end of a long path: the part that tells one folder from another. */
export function tailOf(path: string, segments = 3): string {
  const parts = path.split(/[\\/]/).filter(Boolean);
  const tail = parts.slice(-segments).join("\\");
  return parts.length > segments ? `…\\${tail}` : tail;
}
