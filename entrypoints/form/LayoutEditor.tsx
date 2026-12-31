import {
  Fragment,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import {
  DEFAULT_ORDER,
  fieldColors,
  fieldOptions,
  isColumnGone,
  locationOptions,
  normalizeOrder,
  shownMap,
  stageGroups,
  type FieldKey,
  type FieldMap,
} from '@/lib/fields';
import type { FormValues } from '@/lib/map';
import type { NormalizedSchema } from '@/lib/schema';
import type { TrackerDb } from '@/lib/storage';
import {
  addText,
  defaultLayout,
  fieldLabel,
  freeColumns,
  loneHalves,
  moveShown,
  shownFields,
  SIZE_NAMES,
  sizeOf,
  sizesFor,
  type TileSize,
} from '@/lib/tiles';
import { GripIcon } from '@/components/Sortable';
import { UndoToast } from '@/components/UndoToast';
import { ghost, leave, play } from './motion';
import { TilePreview } from './TilePreview';
import { useTileDrag } from './useTileDrag';

/** A change to one database's layout. Stored right away; Notion is never touched. */
export type LayoutPatch = Partial<Pick<TrackerDb, 'map' | 'fieldOrder' | 'hidden' | 'sizes'>>;

const SIZE_KEYS: Record<string, TileSize> = { '1': 'half', '2': 'full', '3': 'tall' };
const MOVE_KEYS: Record<string, number> = {
  ArrowUp: -1,
  ArrowLeft: -1,
  ArrowDown: 1,
  ArrowRight: 1,
};

interface Props {
  db: TrackerDb;
  /** Every matched column, hidden fields included. */
  map: FieldMap;
  schema: NormalizedSchema | null;
  values: FormValues;
  onChange: (patch: LayoutPatch) => void;
  /** The last Hide or Reset, while it can be undone. */
  undo: LayoutUndo | null;
  onUndoable: (undo: LayoutUndo | null) => void;
  /** Edit layout was just pressed: tiles settle and the panel rises. */
  entering: boolean;
}

const UNDO_KEYS = navigator.platform.startsWith('Mac') ? 'Command Z' : 'Control Z';

/** A layout change that can be taken back for a few seconds. */
export interface LayoutUndo {
  text: string;
  /** What to change to take it back, given the layout at that time. */
  patch: (db: TrackerDb) => LayoutPatch;
  /** The field that was hidden: later changes to other fields don't end the Undo. */
  hid?: FieldKey;
}

/**
 * Edit mode: the form's fields as read-only tiles, and a panel to change the selected one.
 * No inputs, so arranging can't change a value. Company stays pinned above, outside of this.
 */
export function LayoutEditor({
  db,
  map,
  schema,
  values,
  onChange,
  undo,
  onUndoable,
  entering,
}: Props) {
  const hintId = useId();
  const columnId = useId();
  const visible = shownMap(map, db.hidden);
  const [picked, setPicked] = useState<FieldKey | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const tiles = useRef(new Map<FieldKey, HTMLButtonElement>());
  /** Tile to focus after the next render: moving one in the page drops its focus. */
  const focusNext = useRef<FieldKey | null>(null);
  const grid = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLElement>(null);

  const { draft, dragging, startDrag, flowNext } = useTileDrag({
    tiles,
    grid,
    panel,
    order: normalizeOrder(db.fieldOrder),
    shown: shownFields(db.fieldOrder, visible),
    sizes: db.sizes,
    onStart: setPicked,
    onEnd: (key, next) => {
      focusNext.current = key;
      if (!next) return;
      const place = shownFields(next.fieldOrder ?? db.fieldOrder, visible).indexOf(key) + 1;
      setAnnouncement(
        next.sizes
          ? `${label(key)}, ${SIZE_NAMES[sizeOf(key, next.sizes)]}`
          : `${label(key)} moved to position ${place} of ${shown.length}`,
      );
      onChange(next);
    },
  });
  /** What's on screen: the stored layout, or the one being dragged into shape. */
  const sizes = draft?.sizes ?? db.sizes;
  const shown = shownFields(draft?.fieldOrder ?? db.fieldOrder, visible);
  const selected = picked && shown.includes(picked) ? picked : shown[0];
  const lone = loneHalves(shown, sizes);
  const hidden = DEFAULT_ORDER.filter((k) => map[k] && !shown.includes(k));

  useLayoutEffect(() => {
    const key = focusNext.current;
    if (!key) return;
    const el = tiles.current.get(key);
    if (!el) return;
    focusNext.current = null;
    el.focus();
  });
  // Start on the first tile, unless the focus is elsewhere (switching trackers in the header).
  useLayoutEffect(() => {
    if (document.activeElement === document.body && shown[0]) tiles.current.get(shown[0])?.focus();
  }, []);

  useLayoutEffect(() => {
    if (!entering) return;
    play(
      panel.current,
      [
        { opacity: 0, transform: 'translateY(40px)' },
        { opacity: 1, transform: 'none' },
      ],
      'panel-in',
    );
    shown.forEach((key, i) => {
      const el = tiles.current.get(key);
      const frames = [{ transform: 'scale(0.97)' }, { transform: 'none' }];
      play(el, frames, 'base', { delay: Math.min(i * 20, 120) });
      for (const handle of el?.querySelectorAll('.tile-grip, .tile-corner') ?? [])
        play(handle, [{ opacity: 0 }, { opacity: 1 }], 'fast');
    });
  }, []);
  // Another tile selected: its size previews fade in over the last one's place.
  const lastSelected = useRef(selected);
  useLayoutEffect(() => {
    if (lastSelected.current === selected) return;
    lastSelected.current = selected;
    for (const el of panel.current?.querySelectorAll('.size-options .tile-preview') ?? [])
      play(el, [{ opacity: 0 }, { opacity: 1 }], 'fast');
  }, [selected]);

  /** A change made here, which plays; layouts that arrive from elsewhere just appear. */
  const change = (patch: LayoutPatch, flow: Parameters<typeof flowNext>[0] = {}) => {
    flowNext(flow);
    onChange(patch);
  };

  const location = useMemo(() => locationOptions(schema, map), [schema, map]);
  const optionsFor = (key: FieldKey) =>
    key === 'workType'
      ? location.workTypes
      : key === 'city'
        ? location.cities
        : fieldOptions(schema, map, key);
  const label = (key: FieldKey) => fieldLabel(key, map);
  const look = (key: FieldKey) => ({
    colors: fieldColors(schema, map, key),
    groups: stageGroups(schema, map),
    empty: addText(key, map),
    gone: isColumnGone(schema, map, key),
  });

  const resize = (key: FieldKey, size: TileSize) => {
    setPicked(key);
    if (!sizesFor(key).includes(size)) {
      setAnnouncement(`${label(key)} has no ${SIZE_NAMES[size]} size`);
      return;
    }
    if (size !== sizeOf(key, db.sizes)) change({ sizes: { ...db.sizes, [key]: size } });
    setAnnouncement(`${label(key)}, ${SIZE_NAMES[size]}`);
  };

  const moveTo = (key: FieldKey, to: number, skip: boolean) => {
    setPicked(key);
    const at = Math.max(0, Math.min(shown.length - 1, to));
    if (at !== shown.indexOf(key))
      change({ fieldOrder: moveShown(normalizeOrder(db.fieldOrder), shown, key, at) }, { skip });
    setAnnouncement(`${label(key)} moved to position ${at + 1} of ${shown.length}`);
  };

  const hide = (key: FieldKey) => {
    const at = shown.indexOf(key);
    const next = shown[at + 1] ?? shown[at - 1] ?? null;
    setPicked(next);
    focusNext.current = next;
    const el = tiles.current.get(key);
    if (el && grid.current) {
      // It fades where it was.
      const copy = ghost(el);
      Object.assign(copy.style, {
        position: 'absolute',
        left: `${el.offsetLeft}px`,
        top: `${el.offsetTop}px`,
        width: `${el.offsetWidth}px`,
        height: `${el.offsetHeight}px`,
      });
      grid.current.append(copy);
      leave(
        copy,
        [
          { opacity: 1, transform: 'none' },
          { opacity: 0, transform: 'scale(0.95)' },
        ],
        'fast',
      );
    }
    // The others close up once it has faded.
    change({ hidden: [...db.hidden.filter((k) => k !== key), key] }, { delay: 120 });
    onUndoable({
      text: `${label(key)} hidden`,
      patch: (now) => ({ hidden: now.hidden.filter((k) => k !== key) }),
      hid: key,
    });
    setAnnouncement(`${label(key)} hidden. Undo with ${UNDO_KEYS}`);
  };

  const add = (key: FieldKey) => {
    setPicked(key);
    focusNext.current = key;
    change({ hidden: db.hidden.filter((k) => k !== key) });
    setAnnouncement(`${label(key)} added`);
  };

  const setColumn = (key: FieldKey, column: string) => {
    change({ map: { ...map, [key]: column } });
    setAnnouncement(`${label(key)} writes to ${column.trim()}`);
  };

  const reset = () => {
    const { fieldOrder, sizes, hidden } = db;
    const next = defaultLayout();
    const same =
      hidden.length === 0 &&
      normalizeOrder(fieldOrder).join() === next.fieldOrder.join() &&
      DEFAULT_ORDER.every((k) => sizeOf(k, sizes) === sizeOf(k, next.sizes));
    // Nothing to do, and nothing that should end the Undo of an earlier Reset.
    if (same) {
      setAnnouncement('This is the default layout');
      return;
    }
    change(next);
    onUndoable({ text: 'Layout reset', patch: () => ({ fieldOrder, sizes, hidden }) });
    setAnnouncement(`Default layout restored. Undo with ${UNDO_KEYS}`);
  };

  const takeBack = () => {
    if (!undo) return;
    const key = undo.hid ?? selected;
    if (key) {
      setPicked(key);
      focusNext.current = key;
    }
    change(undo.patch(db));
    onUndoable(null);
    setAnnouncement('Undone');
  };

  /** Arrows move and 1–3 resize the focused tile, or the selected one from the panel. */
  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    const target = e.target as HTMLElement;
    if (undo && (e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      takeBack();
      return;
    }
    if (e.metaKey || e.ctrlKey || e.altKey || target.tagName === 'SELECT') return;
    const focused = target.closest<HTMLElement>('[data-field]')?.dataset.field as
      FieldKey | undefined;
    const key = focused ?? selected;
    if (!key) return;
    const size = SIZE_KEYS[e.key];
    const step = MOVE_KEYS[e.key];
    if (!size && !step) return;
    e.preventDefault();
    if (focused) focusNext.current = key;
    if (size) resize(key, size);
    // Held down, moves come faster than they could play.
    else moveTo(key, shown.indexOf(key) + step!, e.repeat);
  };

  const columns = selected ? freeColumns(selected, map, schema) : [];
  const column = selected ? map[selected]! : '';

  return (
    <div className="layout-editor" onKeyDown={onKeyDown}>
      {/* "application": screen readers pass the arrow and number keys through to the tiles. */}
      <div ref={grid} className="tile-grid" role="application" aria-label="Form fields">
        {shown.map((key) => {
          const size = sizeOf(key, sizes);
          return (
            <Fragment key={key}>
              <button
                type="button"
                className={`tile ${size}${dragging === key ? ' dragging' : ''}`}
                data-field={key}
                aria-label={`${label(key)}, ${SIZE_NAMES[size]}`}
                aria-pressed={key === selected}
                aria-describedby={hintId}
                ref={(el) => {
                  if (el) tiles.current.set(key, el);
                  else tiles.current.delete(key);
                }}
                onPointerDown={(e) => startDrag(e, key)}
                onClick={() => setPicked(key)}
              >
                <span className="tile-shadow" />
                <span className="tile-bg" />
                <TilePreview
                  fieldKey={key}
                  size={size}
                  values={values}
                  label={label(key)}
                  options={optionsFor(key)}
                  {...look(key)}
                />
                <span className="tile-ring" />
                <span className="tile-grip">
                  <GripIcon />
                </span>
                <span className="tile-corner" />
              </button>
              {lone.has(key) && (
                <span className="tile-room" data-after={key}>
                  Room for a small tile
                </span>
              )}
            </Fragment>
          );
        })}
      </div>

      <section ref={panel} className="layout-panel" aria-label="Layout">
        {selected && (
          <>
            <h2>How should {label(selected)} look?</h2>
            <div className="size-options">
              {sizesFor(selected).map((size) => (
                <button
                  key={size}
                  type="button"
                  aria-label={SIZE_NAMES[size]}
                  aria-pressed={size === sizeOf(selected, sizes)}
                  onClick={() => resize(selected, size)}
                >
                  <TilePreview
                    fieldKey={selected}
                    size={size}
                    values={values}
                    label={label(selected)}
                    options={optionsFor(selected)}
                    {...look(selected)}
                    mini
                  />
                  <span className="size-name">{SIZE_NAMES[size]}</span>
                </button>
              ))}
            </div>
            <div className="column-row">
              <label htmlFor={columnId}>Writes to Notion column</label>
              <select
                id={columnId}
                value={column}
                onChange={(e) => setColumn(selected, e.target.value)}
              >
                {!columns.includes(column) && (
                  <option value={column}>{column.trim()} (missing)</option>
                )}
                {columns.map((c) => (
                  <option key={c} value={c}>
                    {c.trim()}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="ghost"
                aria-label={`Hide ${label(selected)}`}
                onClick={() => hide(selected)}
              >
                Hide
              </button>
            </div>
          </>
        )}
        {hidden.length > 0 && (
          <div className="hidden-fields" role="group" aria-label="Hidden fields">
            <span className="muted">Hidden</span>
            {hidden.map((key) => (
              <button
                key={key}
                type="button"
                className="pick"
                aria-label={`Add ${label(key)}`}
                onClick={() => add(key)}
              >
                + {label(key)}
              </button>
            ))}
          </div>
        )}
        <div className="layout-foot">
          {undo && (
            <UndoToast text={undo.text} onUndo={takeBack} onClose={() => onUndoable(null)} />
          )}
          <span id={hintId} className={undo ? 'sr-only' : 'muted'}>
            Drag tiles or their corners, or use arrows and 1–3
          </span>
          <button type="button" className="link-button" onClick={reset}>
            Reset layout
          </button>
        </div>
      </section>
      <span className="sr-only" aria-live="polite">
        {announcement}
      </span>
    </div>
  );
}
