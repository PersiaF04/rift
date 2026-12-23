/** A member's tally in a per-id record, 0 when the id has none yet. */
export const tally = (r: Readonly<Record<string, number>>, id: string): number => r[id] ?? 0;

/** Adds `by` to a member's tally in place. */
export function addTo(r: Record<string, number>, id: string, by: number): void {
  r[id] = tally(r, id) + by;
}
