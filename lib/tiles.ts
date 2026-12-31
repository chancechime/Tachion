import {
  columnsFor,
  DEFAULT_ORDER,
  FIELD_BY_KEY,
  normalizeOrder,
  type FieldKey,
  type FieldMap,
} from './fields';
import { addDays } from './dates';
import type { FormValues } from './map';
import { closestOptions, optionKey, type NormalizedSchema } from './schema';
import { move } from './sortable';
import { payRange, writePay, type PayRange } from './visuals';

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

/** Sizes a new database starts with, and Reset goes back to: pay, stage and follow-up drawn. */
export const VISUAL_SIZES: TileSizes = { salary: 'full', stage: 'full', followUp: 'tall' };

/** Order, sizes and hidden fields of a new database. Column matches aren't part of it. */
export function defaultLayout(): { fieldOrder: FieldKey[]; hidden: FieldKey[]; sizes: TileSizes } {
  return { fieldOrder: [...DEFAULT_ORDER], hidden: [], sizes: { ...VISUAL_SIZES } };
}

/** Fields drawn in the form, in the user's order (`shown` is the map without hidden fields). */
export function shownFields(order: FieldKey[] | undefined, shown: FieldMap): FieldKey[] {
  return normalizeOrder(order).filter((k) => shown[k]);
}

/**
 * The field's name in the form. The resume field goes by its column's own name ("CV", "Track"),
 * except that a column called Base shows as Resume.
 */
export function fieldLabel(key: FieldKey, map: FieldMap): string {
  const own = key === 'base' ? map.base?.trim() : '';
  return own && own.toLowerCase() !== 'base' ? own : FIELD_BY_KEY[key].label;
}

/** What an empty tile says: "Add salary". */
export function addText(key: FieldKey, map: FieldMap): string {
  if (key === 'role') return 'Add role';
  const label = fieldLabel(key, map);
  // A column's own name ("CV") keeps its capitals.
  return `Add ${label === FIELD_BY_KEY[key].label ? label.toLowerCase() : label}`;
}

type Fact = 'pay' | 'benefits' | 'schedule';

/** The Pay, Benefits and Schedule lines of the notes (the first of each), and the other lines. */
function splitNotes(notes: string): { facts: Partial<Record<Fact, string>>; rest: string[] } {
  const facts: Partial<Record<Fact, string>> = {};
  const rest: string[] = [];
  for (const line of notes.split('\n')) {
    const m = line.match(/^\s*(pay|benefits|schedule):\s*(.*\S)/i);
    const name = m?.[1]!.toLowerCase() as Fact | undefined;
    if (name && !facts[name]) facts[name] = m![2]!;
    else rest.push(line);
  }
  return { facts, rest };
}

export function notesLines(notes: string): Partial<Record<Fact, string>> {
  return splitNotes(notes).facts;
}

/** Notes at Tall: the facts as chips, then the lines they weren't taken from. */
export function noteChips(notes: string): { chips: string[]; rest: string } {
  const { facts, rest } = splitNotes(notes);
  const { pay, benefits, schedule } = facts;
  return {
    chips: [pay, benefits, schedule].filter((t) => t !== undefined),
    rest: rest.join('\n'),
  };
}

/** "4 lines" for notes a one-line tile can't show in full. */
export function linesNote(notes: string): string | undefined {
  const count = notes.trimEnd().split('\n').length;
  return count > 1 ? `${count} lines` : undefined;
}

/** What the Salary tile draws from the notes. `range` is null unless the pay is yearly dollars. */
export function payFacts(notes: string): { range: PayRange | null; pay?: string; chips: string[] } {
  const { pay, benefits, schedule } = notesLines(notes);
  return {
    range: pay ? payRange(pay) : null,
    ...(pay && { pay }),
    chips: [benefits, schedule].filter((t) => t !== undefined),
  };
}

/** Changes the yearly amounts in the notes' Pay line. */
export function editPay(notes: string, range: PayRange): string {
  return notes.replace(
    /^([^\S\n]*pay:\s*)(.*\S)/im,
    (_line, label: string, pay: string) => label + writePay(pay, range),
  );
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
  // Stage at Full row is a track; stages it can't show are picked from a dropdown.
  if (size === 'half' || key === 'source' || key === 'base' || key === 'stage') return 'dropdown';
  return count > ROW_OPTIONS ? 'dropdown' : 'buttons';
}

/** What a tile shows beyond its control and visual: read-only lines, and values to pick with one click. */
export interface TileExtra {
  lines: string[];
  picks: { label: string; value: string }[];
}

/** "Thursday" for 2026-12-31; empty for no (or half-typed) date. */
function weekday(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return '';
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { weekday: 'long' });
}

export function tileExtras(
  key: FieldKey,
  size: TileSize,
  values: FormValues,
  options: string[],
  today: string,
): TileExtra {
  const out: TileExtra = { lines: [], picks: [] };
  if (size === 'half') return out;
  const tall = size === 'tall';
  const closest = (current: string, taken: string[]) => {
    const skip = new Set(taken.map(optionKey));
    const free = options.filter((o) => !skip.has(optionKey(o)));
    return closestOptions(free, current).map((value) => ({ label: value.trim(), value }));
  };
  const inDays = (label: string, days: number) => ({ label, value: addDays(today, days) });

  if (key === 'dateApplied' || key === 'followUp') {
    if (!tall) {
      const text = weekday(values[key]);
      if (text) out.lines.push(text);
    } else if (key === 'dateApplied') out.picks = [inDays('Today', 0), inDays('Yesterday', -1)];
    else out.picks = [3, 7, 14].map((n) => inDays(`In ${n} days`, n));
  } else if (tall && key === 'role') out.picks = closest(values.roles[0] ?? '', values.roles);
  else if (tall && key === 'city') out.picks = closest(values.cities.at(-1) ?? '', values.cities);
  return out;
}

/** The size a corner dragged to `width` x `height` stands for. */
export function sizeFromDrag(
  width: number,
  height: number,
  grid: { width: number; row: number; gap: number },
  allowed: TileSize[],
): TileSize {
  if (allowed.includes('tall') && height > grid.row * 1.5 + grid.gap) return 'tall';
  return width > grid.width * 0.75 ? 'full' : 'half';
}

/** Where a tile sits in the grid. */
export interface TileBox {
  key: FieldKey;
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * New position (among `boxes`, in form order) of a tile dragged to x, y; null to leave it. It
 * trades places only past the middle of the tile under the pointer, so tiles of different sizes
 * don't flip back and forth.
 */
export function dragTarget(boxes: TileBox[], key: FieldKey, x: number, y: number): number | null {
  const from = boxes.findIndex((b) => b.key === key);
  const to = boxes.findIndex(
    (b) => x >= b.left && x <= b.left + b.width && y >= b.top && y <= b.top + b.height,
  );
  const a = boxes[from];
  const b = boxes[to];
  if (!a || !b || to === from) return null;
  const past = a.top === b.top ? x - (b.left + b.width / 2) : y - (b.top + b.height / 2);
  return (to > from ? past > 0 : past < 0) ? to : null;
}
