import {
  columnsFor,
  DEFAULT_ORDER,
  FIELD_BY_KEY,
  normalizeOrder,
  type FieldKey,
  type FieldMap,
} from './fields';
import type { NormalizedSchema } from './schema';
import { move } from './sortable';

/** How much room a field takes in the form: half a row, the full row, or the full row and more. */
export type TileSize = 'half' | 'full' | 'tall';

/** Sizes the user chose. A missing key means the field's default. */
export type TileSizes = Partial<Record<FieldKey, TileSize>>;

export const SIZE_NAMES: Record<TileSize, string> = {
  half: 'Half',
  full: 'Full row',
  tall: 'Tall',
};

/** Fields with nothing more to show at Tall. */
const NO_TALL: FieldKey[] = ['website', 'contact'];

/** Sizes offered for a field. */
export function sizesFor(key: FieldKey): TileSize[] {
  return NO_TALL.includes(key) ? ['half', 'full'] : ['half', 'full', 'tall'];
}

/** The stored size, or the default (the form as it was before tiles) when there's no valid one. */
export function sizeOf(key: FieldKey, sizes?: TileSizes): TileSize {
  const stored = sizes?.[key];
  if (stored && sizesFor(key).includes(stored)) return stored;
  if (key === 'notes') return 'tall';
  return FIELD_BY_KEY[key].wide ? 'full' : 'half';
}

/** Half tiles without another Half beside them. */
export function loneHalves(order: FieldKey[], sizes?: TileSizes): Set<FieldKey> {
  const lone = new Set<FieldKey>();
  for (let i = 0; i < order.length; i++) {
    const key = order[i]!;
    if (sizeOf(key, sizes) !== 'half') continue;
    const next = order[i + 1];
    if (next && sizeOf(next, sizes) === 'half')
      i++; // pairs with the next one
    else lone.add(key);
  }
  return lone;
}

/**
 * Fields that take the full row in the form: every size but Half, and a Half left without a
 * partner beside it (e.g. Salary when Base is ticked off), so no row has an empty half.
 */
export function fullRowFields(order: FieldKey[], sizes?: TileSizes): Set<FieldKey> {
  const lone = loneHalves(order, sizes);
  return new Set(order.filter((k) => sizeOf(k, sizes) !== 'half' || lone.has(k)));
}

/**
 * The full order after moving a shown field to position `to` among the shown ones. It lands
 * right beside the field it passed, so hidden fields in between keep their place.
 */
export function moveShown(
  order: FieldKey[],
  shown: FieldKey[],
  key: FieldKey,
  to: number,
): FieldKey[] {
  const from = shown.indexOf(key);
  const next = move(shown, from, to);
  const at = next.indexOf(key);
  if (from === -1 || at === from) return [...order];
  const rest = order.filter((k) => k !== key);
  // Moving down: right after the field it passed. Moving up: right before it.
  const index = at > from ? rest.indexOf(next[at - 1]!) + 1 : rest.indexOf(next[at + 1]!);
  return [...rest.slice(0, index), key, ...rest.slice(index)];
}

/** Columns this field can be written to: the right type, and not used by another field. */
export function freeColumns(
  key: FieldKey,
  map: FieldMap,
  schema: NormalizedSchema | null,
): string[] {
  const mayShare = (other: FieldKey) =>
    (key === 'workType' && other === 'city') || (key === 'city' && other === 'workType');
  const taken = new Set(
    (Object.keys(map) as FieldKey[]).filter((k) => k !== key && !mayShare(k)).map((k) => map[k]),
  );
  return columnsFor(key, schema).filter((c) => !taken.has(c));
}

/** Order, sizes and hidden fields of a new database. Column matches aren't part of it. */
export function defaultLayout(): { fieldOrder: FieldKey[]; hidden: FieldKey[]; sizes: TileSizes } {
  return { fieldOrder: [...DEFAULT_ORDER], hidden: [], sizes: {} };
}

/** Fields drawn in the form, in the user's order (`shown` is the map without hidden fields). */
export function shownFields(order: FieldKey[] | undefined, shown: FieldMap): FieldKey[] {
  return normalizeOrder(order).filter((k) => shown[k]);
}

/** The Pay, Benefits and Schedule lines of the notes, for the Salary tile. */
export function notesLines(notes: string): { pay?: string; benefits?: string; schedule?: string } {
  const out: { pay?: string; benefits?: string; schedule?: string } = {};
  for (const line of notes.split('\n')) {
    const m = line.match(/^\s*(pay|benefits|schedule):\s*(.*\S)/i);
    if (!m) continue;
    const name = m[1]!.toLowerCase() as keyof typeof out;
    out[name] ??= m[2]!;
  }
  return out;
}

/** Replaces the first line of the notes (all a one-line Notes tile shows) and keeps the rest. */
export function editFirstLine(notes: string, line: string): string {
  return [line, ...notes.split('\n').slice(1)].join('\n');
}

/** Fields with one value out of a list of options. */
export const CHOICE_FIELDS: FieldKey[] = ['workType', 'tier', 'stage', 'source', 'base'];

/** Most options shown as buttons in a single row. */
const ROW_OPTIONS = 4;

/** How a choice field is drawn at a size. */
export function choiceStyle(key: FieldKey, size: TileSize, count: number): 'dropdown' | 'buttons' {
  if (size === 'tall') return 'buttons';
  if (size === 'half' || key === 'source' || key === 'base') return 'dropdown';
  return count > ROW_OPTIONS ? 'dropdown' : 'buttons';
}
