// Pure scroll-anchor math. Virtuoso prepends by shifting `firstItemIndex`;
// background sync must not rebuild the prefix while the reader is up-thread.
export const INITIAL_FIRST_INDEX = 1_000_000;

export function computeFirstIndex(prevIndex: number, prevIds: string[], nextIds: string[]): number {
  if (nextIds.length === 0) return INITIAL_FIRST_INDEX;
  if (prevIds.length === 0 || prevIds[0] === nextIds[0]) return prevIndex;
  const prepended = nextIds.indexOf(prevIds[0]);
  if (prepended > 0) return prevIndex - prepended;
  const removed = prevIds.indexOf(nextIds[0]);
  if (removed > 0) return prevIndex + removed;
  return INITIAL_FIRST_INDEX;
}

function sameRow(a: object, b: object): boolean {
  if (a === b) return true;
  return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * Merge a fresh latest-page into history the user is still reading.
 * Keeps the prefix, updates rows in place, drops deletions inside the fresh
 * window, and appends new ids by timestamp. Returns `prev` when nothing changed.
 */
export function mergeWhileReading<T extends { id: string; timestamp: number }>(prev: T[], fresh: T[]): T[] {
  if (fresh.length === 0) return prev;

  const freshById = new Map<string, T>();
  let minTs = Infinity;
  let maxTs = -Infinity;
  for (const row of fresh) {
    freshById.set(row.id, row);
    if (row.timestamp < minTs) minTs = row.timestamp;
    if (row.timestamp > maxTs) maxTs = row.timestamp;
  }

  let changed = false;
  const kept: T[] = [];
  const seen = new Set<string>();

  for (const row of prev) {
    const updated = freshById.get(row.id);
    if (updated) {
      seen.add(row.id);
      if (sameRow(row, updated)) kept.push(row);
      else {
        kept.push(updated);
        changed = true;
      }
      continue;
    }
    if (!row.id.startsWith("opt-") && row.timestamp >= minTs && row.timestamp <= maxTs) {
      changed = true;
      continue;
    }
    kept.push(row);
  }

  const extras: T[] = [];
  for (const row of fresh) {
    if (!seen.has(row.id)) extras.push(row);
  }
  if (!changed && extras.length === 0) return prev;
  if (extras.length === 0) return kept;

  const prefix: T[] = [];
  const rest: T[] = [];
  for (const row of kept) {
    if (row.timestamp < minTs && !row.id.startsWith("opt-")) prefix.push(row);
    else rest.push(row);
  }
  rest.push(...extras);
  rest.sort((a, b) => a.timestamp - b.timestamp || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return prefix.concat(rest);
}
