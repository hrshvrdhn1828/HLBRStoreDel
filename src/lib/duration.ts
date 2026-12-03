/** A delivery time in words, e.g. "4 min 12 s". The same file in every Sperdy panel: keep the copies alike. */
export function formatDuration(seconds: number): string {
  const total = Math.round(seconds);
  return `${Math.floor(total / 60)} min ${String(total % 60).padStart(2, '0')} s`;
}
