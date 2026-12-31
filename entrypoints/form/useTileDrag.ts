import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from 'react';
import { flushSync } from 'react-dom';
import type { FieldKey } from '@/lib/fields';
import {
  dragTarget,
  moveShown,
  sizeFromDrag,
  sizeOf,
  sizesFor,
  type TileSize,
  type TileSizes,
} from '@/lib/tiles';

/** Row height and gap of the grid, as in form.css. */
const ROW = 60;
const GAP = 8;
/** Movement before a press counts as a drag, so a click still selects. */
const SLOP = 4;
/** Distance from the edge of the visible tiles where dragging scrolls them. */
const EDGE = 36;
const MOVE_MS = 180;

export interface LayoutDraft {
  fieldOrder?: FieldKey[];
  sizes?: TileSizes;
}

interface Options {
  tiles: RefObject<Map<FieldKey, HTMLButtonElement>>;
  grid: RefObject<HTMLDivElement | null>;
  /** The panel under the tiles: where the visible part of the grid ends. */
  panel: RefObject<HTMLElement | null>;
  /** Every field in order, hidden ones included. */
  order: FieldKey[];
  shown: FieldKey[];
  sizes: TileSizes;
  onStart: (key: FieldKey) => void;
  /** The change to store, once, on release; null when nothing changed or the drag was cancelled. */
  onEnd: (key: FieldKey, change: LayoutDraft | null) => void;
}

/**
 * Moving and resizing tiles with the pointer. A tile follows the pointer while the others make
 * room; a corner snaps between sizes. Listens on the window, because reordering moves the pressed
 * tile in the page, which would end a pointer capture. Also slides tiles to their new places,
 * whatever moved them (not under prefers-reduced-motion).
 */
export function useTileDrag(options: Options) {
  const latest = useRef(options);
  latest.current = options;
  const [draft, setDraft] = useState<LayoutDraft | null>(null);
  const [dragging, setDragging] = useState<FieldKey | null>(null);
  /** The running drag: where its tile is drawn, and how to stop it. */
  const running = useRef<{ key: FieldKey; place: () => void; stop: () => void } | null>(null);
  /** Where each tile was last drawn, in grid coordinates. */
  const drawn = useRef(new Map<FieldKey, { left: number; top: number }>());

  useEffect(() => () => running.current?.stop(), []);

  useLayoutEffect(() => {
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const before = drawn.current;
    drawn.current = new Map();
    for (const [key, el] of options.tiles.current) {
      const now = { left: el.offsetLeft, top: el.offsetTop };
      drawn.current.set(key, now);
      const was = before.get(key);
      if (still || !was || running.current?.key === key) continue;
      const dx = was.left - now.left;
      const dy = was.top - now.top;
      if (dx || dy)
        el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], {
          duration: MOVE_MS,
          easing: 'ease-out',
        });
    }
    running.current?.place();
  });

  const startDrag = (e: ReactPointerEvent<HTMLButtonElement>, key: FieldKey) => {
    const grid = options.grid.current;
    const tile = options.tiles.current.get(key);
    if (e.button !== 0 || running.current || !grid || !tile) return;
    const target = e.target as Element;
    const resizing = !!target.closest('.tile-corner');
    // A finger scrolls the tiles, unless it's on the dots or a corner.
    if (e.pointerType !== 'mouse' && !resizing && !target.closest('.tile-grip')) return;

    const { order, shown, sizes } = options;
    const pointerId = e.pointerId;
    const point = { x: e.clientX, y: e.clientY };
    /** The pointer in grid coordinates, which scrolling doesn't change. */
    const inGrid = () => {
      const r = grid.getBoundingClientRect();
      return { x: point.x - r.left, y: point.y - r.top };
    };
    const start = inGrid();
    const box = {
      left: tile.offsetLeft,
      top: tile.offsetTop,
      width: tile.offsetWidth,
      height: sizeOf(key, sizes) === 'tall' ? Math.max(tile.offsetHeight, 2 * ROW + GAP) : ROW,
    };
    // A tile in the right column has no room to its right, so a short pull has to do.
    const reach = box.left > 0 ? 4 : 1;
    const isShown = new Set(shown);
    let nowOrder = order;
    let nowSize: TileSize = sizeOf(key, sizes);
    let active = false;
    let frame = 0;

    /** Keeps the moving tile under the pointer, wherever its place in the grid is now. */
    const place = () => {
      if (!active || resizing) return;
      const p = inGrid();
      const el = latest.current.tiles.current.get(key);
      if (!el) return;
      const left = box.left + p.x - start.x;
      const top = box.top + p.y - start.y;
      el.style.transform = `translate(${left - el.offsetLeft}px, ${top - el.offsetTop}px)`;
      // Released here, it slides from under the pointer into its place.
      drawn.current.set(key, { left, top });
    };

    const update = () => {
      const p = inGrid();
      if (resizing) {
        const size = sizeFromDrag(
          box.width + (p.x - start.x) * reach,
          box.height + p.y - start.y,
          { width: grid.clientWidth, row: ROW, gap: GAP },
          sizesFor(key),
        );
        if (size === nowSize) return;
        nowSize = size;
        flushSync(() => setDraft({ sizes: { ...sizes, [key]: size } }));
        return;
      }
      const current = nowOrder.filter((k) => isShown.has(k));
      const from = current.indexOf(key);
      const boxes = current.flatMap((k) => {
        const el = latest.current.tiles.current.get(k);
        return el
          ? [
              {
                key: k,
                left: el.offsetLeft,
                top: el.offsetTop,
                width: el.offsetWidth,
                height: el.offsetHeight,
              },
            ]
          : [];
      });
      let to = dragTarget(boxes, key, p.x, p.y);
      // Over a "Room for a small tile" space: right after the tile it belongs to.
      for (const room of grid.querySelectorAll<HTMLElement>('.tile-room')) {
        const after = current.indexOf(room.dataset.after as FieldKey);
        const inside =
          p.x >= room.offsetLeft &&
          p.x <= room.offsetLeft + room.offsetWidth &&
          p.y >= room.offsetTop &&
          p.y <= room.offsetTop + room.offsetHeight;
        if (inside && after !== from) to = from < after ? after : after + 1;
      }
      if (to === null || to === from) {
        place();
        return;
      }
      nowOrder = moveShown(nowOrder, current, key, to);
      flushSync(() => setDraft({ fieldOrder: nowOrder }));
    };

    /** Scrolls while the pointer is held near the top or bottom of the visible tiles. */
    const scroll = () => {
      frame = requestAnimationFrame(scroll);
      const form = grid.closest('form');
      const scroller =
        form && form.scrollHeight > form.clientHeight ? form : document.scrollingElement;
      if (!scroller) return;
      const top = scroller === form ? form.getBoundingClientRect().top : 0;
      const bottom = latest.current.panel.current?.getBoundingClientRect().top ?? innerHeight;
      const by = point.y < top + EDGE ? -8 : point.y > bottom - EDGE ? 8 : 0;
      if (!by) return;
      const was = scroller.scrollTop;
      scroller.scrollTop += by;
      if (scroller.scrollTop !== was) update();
    };

    const onMove = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      const dx = ev.clientX - point.x;
      const dy = ev.clientY - point.y;
      if (!active) {
        if (Math.hypot(dx, dy) < SLOP) return;
        active = true;
        frame = requestAnimationFrame(scroll);
        flushSync(() => {
          setDragging(key);
          latest.current.onStart(key);
        });
      }
      point.x = ev.clientX;
      point.y = ev.clientY;
      update();
    };

    const end = (keep: boolean) => {
      stop();
      if (!active) return;
      const el = latest.current.tiles.current.get(key);
      if (el) el.style.transform = '';
      const changed = resizing ? nowSize !== sizeOf(key, sizes) : nowOrder.join() !== order.join();
      setDraft(null);
      setDragging(null);
      latest.current.onEnd(
        key,
        keep && changed
          ? resizing
            ? { sizes: { ...sizes, [key]: nowSize } }
            : { fieldOrder: nowOrder }
          : null,
      );
    };
    const onUp = (ev: PointerEvent) => {
      if (ev.pointerId === pointerId) end(true);
    };
    const onCancel = (ev: PointerEvent) => {
      if (ev.pointerId === pointerId) end(false);
    };
    // Esc puts the tile back and stays in edit mode; other keys wait until the drag is over.
    const onKey = (ev: KeyboardEvent) => {
      if (!active) return;
      ev.preventDefault();
      ev.stopPropagation();
      if (ev.key === 'Escape') end(false);
    };
    const stop = () => {
      running.current = null;
      cancelAnimationFrame(frame);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      window.removeEventListener('keydown', onKey, true);
    };

    running.current = { key, place, stop };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    window.addEventListener('keydown', onKey, true);
  };

  return { draft, dragging, startDrag };
}
