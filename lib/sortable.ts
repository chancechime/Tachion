/** Pure helpers behind the drag handles (components/Sortable.tsx). */

/** A copy of `list` with the item at `from` moved to `to` (both clamped to the list). */
export function move<T>(list: readonly T[], from: number, to: number): T[] {
  const out = [...list];
  if (from < 0 || from >= out.length) return out;
  const target = Math.max(0, Math.min(out.length - 1, to));
  const [item] = out.splice(from, 1);
  out.splice(target, 0, item as T);
  return out;
}

export type KeyAction =
  { type: 'grab' } | { type: 'drop' } | { type: 'cancel' } | { type: 'move'; to: number };

/**
 * What a key press on a drag handle does: Space or Enter picks the row up and drops it,
 * ↑/↓ move a picked-up row one place, Home/End to the ends, Esc puts it back.
 * Returns null for keys the handle leaves alone.
 */
export function keyAction(
  key: string,
  grabbed: boolean,
  index: number,
  length: number,
): KeyAction | null {
  if (key === ' ' || key === 'Enter') return { type: grabbed ? 'drop' : 'grab' };
  if (!grabbed) return null;
  if (key === 'Escape') return { type: 'cancel' };
  const to =
    key === 'ArrowUp'
      ? index - 1
      : key === 'ArrowDown'
        ? index + 1
        : key === 'Home'
          ? 0
          : key === 'End'
            ? length - 1
            : null;
  if (to === null || to < 0 || to >= length || to === index) return null;
  return { type: 'move', to };
}

/** Index to drop at, from the pointer's y and each row's vertical middle. */
export function dropIndex(pointerY: number, middles: number[], from: number): number {
  let to = middles.findIndex((m) => pointerY < m);
  if (to === -1) to = middles.length;
  // Rows below the dragged one shift up by one once it leaves its place.
  return to > from ? to - 1 : to;
}
