import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from 'react';
import { dropIndex, keyAction, move } from '@/lib/sortable';

/** Six dots (2 × 3): the drag handle. */
export function GripIcon() {
  return (
    <svg width="10" height="16" viewBox="0 0 10 16" aria-hidden="true">
      {[3, 8, 13].map((y) =>
        [2.5, 7.5].map((x) => (
          <circle key={`${x}-${y}`} cx={x} cy={y} r="1.4" fill="currentColor" />
        )),
      )}
    </svg>
  );
}

interface Props<T> {
  items: T[];
  itemKey: (item: T) => string;
  /** Spoken name of an item ("Salary"). */
  itemLabel: (item: T) => string;
  onReorder: (items: T[]) => void;
  renderItem: (item: T) => ReactNode;
  /** Name of the list for screen readers ("Form fields"). */
  label: string;
  /** Rows that are greyed out (e.g. fields not used). */
  dim?: (item: T) => boolean;
}

/**
 * A list reordered by its six-dot handles: drag with the mouse or a finger, or focus a handle,
 * press Space, move with ↑/↓ and press Space again (Esc puts the row back).
 */
export function SortableList<T>({
  items,
  itemKey,
  itemLabel,
  onReorder,
  renderItem,
  label,
  dim,
}: Props<T>) {
  const rows = useRef(new Map<string, HTMLLIElement>());
  const handles = useRef(new Map<string, HTMLButtonElement>());
  const [grabbed, setGrabbed] = useState<string | null>(null);
  const original = useRef<T[] | null>(null);
  const [drag, setDrag] = useState<{
    key: string;
    from: number;
    startY: number;
    dy: number;
    to: number;
  } | null>(null);
  const [announce, setAnnounce] = useState('');

  // Keep the keyboard focus on the handle of the row being moved.
  useEffect(() => {
    if (grabbed) handles.current.get(grabbed)?.focus();
  }, [items, grabbed]);

  const position = (key: string) => items.findIndex((i) => itemKey(i) === key) + 1;

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>, item: T, index: number) => {
    const key = itemKey(item);
    const action = keyAction(e.key, grabbed === key, index, items.length);
    if (!action) return;
    e.preventDefault();
    e.stopPropagation();
    const name = itemLabel(item);
    switch (action.type) {
      case 'grab':
        original.current = items;
        setGrabbed(key);
        setAnnounce(
          `${name} picked up, position ${index + 1} of ${items.length}. Use the arrow keys to move, Space to drop.`,
        );
        break;
      case 'move':
        onReorder(move(items, index, action.to));
        setAnnounce(`${name} moved to position ${action.to + 1} of ${items.length}.`);
        break;
      case 'drop':
        setGrabbed(null);
        original.current = null;
        setAnnounce(`${name} dropped at position ${index + 1} of ${items.length}.`);
        break;
      case 'cancel':
        if (original.current) onReorder(original.current);
        setGrabbed(null);
        setAnnounce(`${name} put back at position ${position(key)}.`);
        original.current = null;
        break;
    }
  };

  const middles = () =>
    items.map((i) => {
      const r = rows.current.get(itemKey(i))?.getBoundingClientRect();
      return r ? r.top + r.height / 2 : 0;
    });

  const onPointerDown = (e: PointerEvent<HTMLButtonElement>, item: T, index: number) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrag({ key: itemKey(item), from: index, startY: e.clientY, dy: 0, to: index });
  };

  const onPointerMove = (e: PointerEvent<HTMLButtonElement>) => {
    if (!drag) return;
    setDrag({
      ...drag,
      dy: e.clientY - drag.startY,
      to: dropIndex(e.clientY, middles(), drag.from),
    });
  };

  const onPointerUp = () => {
    if (!drag) return;
    const item = items[drag.from];
    if (drag.to !== drag.from && item !== undefined) {
      onReorder(move(items, drag.from, drag.to));
      setAnnounce(`${itemLabel(item)} moved to position ${drag.to + 1} of ${items.length}.`);
    }
    setDrag(null);
  };

  return (
    <>
      <ul className="sortable" aria-label={label}>
        {items.map((item, index) => {
          const key = itemKey(item);
          const dragging = drag?.key === key;
          // Line where the dragged row will land: above the target, or below it when moving down.
          const dropMark =
            drag && !dragging && index === drag.to
              ? drag.to > drag.from
                ? ' drop-after'
                : ' drop-before'
              : '';
          return (
            <li
              key={key}
              ref={(el) => {
                if (el) rows.current.set(key, el);
                else rows.current.delete(key);
              }}
              className={`sortable-row${dragging ? ' dragging' : ''}${grabbed === key ? ' grabbed' : ''}${dim?.(item) ? ' dim' : ''}${dropMark}`}
              style={dragging ? { transform: `translateY(${drag.dy}px)` } : undefined}
            >
              <button
                type="button"
                className="drag-handle"
                aria-label={`Move ${itemLabel(item)}`}
                aria-pressed={grabbed === key}
                title="Drag to reorder (or focus and press Space, then ↑/↓)"
                ref={(el) => {
                  if (el) handles.current.set(key, el);
                  else handles.current.delete(key);
                }}
                onKeyDown={(e) => onKeyDown(e, item, index)}
                onBlur={(e) => {
                  // Moving the row re-inserts it, which blurs the handle for a moment; only a
                  // real focus change (Tab, click elsewhere) drops it.
                  const el = e.currentTarget;
                  setTimeout(() => {
                    if (grabbed === key && document.activeElement !== el) {
                      setGrabbed((g) => (g === key ? null : g));
                      original.current = null;
                    }
                  }, 0);
                }}
                onPointerDown={(e) => onPointerDown(e, item, index)}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerUp}
                onPointerCancel={() => setDrag(null)}
              >
                <GripIcon />
              </button>
              <div className="sortable-body">{renderItem(item)}</div>
            </li>
          );
        })}
      </ul>
      <span className="sr-only" role="status" aria-live="assertive">
        {announce}
      </span>
    </>
  );
}
