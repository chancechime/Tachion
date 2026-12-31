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
import { drawnOffset, play, reducedMotion } from './motion';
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
/** Size of a tile while it's held. */
const LIFT = 1.03;
/** Pull past the largest size before the corner shows that there's no more. */
const PAST = 18;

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

/** Where a tile was last drawn, in grid coordinates. */
interface Drawn {
  left: number;
  top: number;
  width: number;
  height: number;
  size: TileSize;
}

/** Script animations on the element itself, entering edit mode included. */
const scripted = (el: Element) => el.getAnimations().filter((a) => !(a instanceof CSSTransition));

/** How the next change of places plays, when it isn't the usual slide. */
interface NextFlow {
  /** Jump to the final places (arrow keys held down). */
  skip?: boolean;
  /** Wait for something leaving first (a hidden tile fades). */
  delay?: number;
}

/**
 * Moving and resizing tiles with the pointer. A tile follows the pointer while the others make
 * room; a corner snaps between sizes. Listens on the window, because reordering moves the pressed
 * tile in the page, which would end a pointer capture. Also animates every change of place and
 * size, whatever caused it, starting from where each tile is drawn at that moment.
 */
export function useTileDrag(options: Options) {
  const latest = useRef(options);
  latest.current = options;
  const [draft, setDraft] = useState<LayoutDraft | null>(null);
  const [dragging, setDragging] = useState<FieldKey | null>(null);
  /** The running drag: where its tile is drawn, and how to stop it. */
  const running = useRef<{
    key: FieldKey;
    /** Moved by the pointer right now, so it must not be animated. */
    held: () => boolean;
    place: () => void;
    stop: () => void;
  } | null>(null);
  const drawn = useRef(new Map<FieldKey, Drawn>());
  /** Running slides by tile, so a new change can take over from them. */
  const slides = useRef(new Map<FieldKey, Animation[]>());
  /** A tile let go of (or cancelled), still drawn where it was held. */
  const landing = useRef<{ key: FieldKey; kept: boolean } | null>(null);
  /** Set by a change made here. Without it (another tracker's layout loads) nothing plays. */
  const nextFlow = useRef<NextFlow | null>(null);
  /** Spaces beside lone Half tiles, by the tile they follow. */
  const rooms = useRef(new Set<string>());

  useEffect(() => () => running.current?.stop(), []);

  useLayoutEffect(() => {
    const before = drawn.current;
    const flow = nextFlow.current;
    const landed = landing.current;
    const now = new Map<FieldKey, Drawn>();
    for (const [key, el] of options.tiles.current)
      now.set(key, {
        left: el.offsetLeft,
        top: el.offsetTop,
        width: el.offsetWidth,
        height: el.offsetHeight,
        size: sizeOf(key, draft?.sizes ?? options.sizes),
      });
    drawn.current = now;

    for (const [key, el] of options.tiles.current) {
      const at = now.get(key)!;
      const was = before.get(key);
      const landingHere = landed?.key === key;
      if (!flow || flow.skip || (running.current?.key === key && running.current.held())) continue;
      if (!was) {
        play(
          el,
          [
            { opacity: 0, transform: 'scale(0.95)' },
            { opacity: 1, transform: 'none' },
          ],
          200,
        );
        continue;
      }
      const resized = was.width !== at.width || was.height !== at.height;
      if (was.left === at.left && was.top === at.top && !resized && !landingHere) continue;

      // Start from what's on screen, which a running slide may have put somewhere else.
      const old = [...(slides.current.get(key) ?? []), ...scripted(el)];
      const live = old.some((a) => a.playState === 'running');
      const from = live ? drawnOffset(el) : { x: 0, y: 0 };
      const bg = el.querySelector('.tile-bg');
      const stretch = live && bg ? drawnOffset(bg) : { sx: 1, sy: 1 };
      for (const a of old) a.cancel();
      const started: (Animation | undefined)[] = [];
      const x = was.left + from.x - at.left;
      const y = was.top + from.y - at.top;
      const lift = landingHere && !reducedMotion() ? ` scale(${LIFT})` : '';
      if (x || y || lift) {
        started.push(
          play(
            el,
            [{ transform: `translate(${x}px, ${y}px)${lift}` }, { transform: 'none' }],
            landingHere && landed.kept ? 240 : 'base',
            { ease: landingHere && landed.kept ? 'settle' : 'out', delay: flow.delay },
          ),
        );
        if (landingHere && started[0]) {
          // Above its neighbors until it has landed.
          el.style.zIndex = '3';
          const drop = () => (el.style.zIndex = '');
          void started[0].finished.then(drop, drop);
        }
      }
      if (resized) {
        const sx = (was.width * stretch.sx) / at.width;
        const sy = (was.height * stretch.sy) / at.height;
        const frames = [{ transform: `scale(${sx}, ${sy})` }, { transform: 'none' }];
        started.push(
          play(bg, frames, 'base'),
          play(el.querySelector('.tile-ring'), frames, 'base'),
        );
        started.push(
          play(el.querySelector('.tile-preview'), [{ opacity: 0 }, { opacity: 1 }], 160, {
            delay: 50,
          }),
        );
        if (was.size === 'half' && at.size !== 'half')
          started.push(
            play(
              el.querySelector('.pay-fill'),
              [{ transform: 'scaleX(0.2)' }, { transform: 'none' }],
              260,
              { delay: 60 },
            ),
          );
      }
      slides.current.set(
        key,
        started.filter((a) => a !== undefined),
      );
    }
    const spaces = [...(options.grid.current?.querySelectorAll<HTMLElement>('.tile-room') ?? [])];
    for (const el of spaces)
      if (flow && !flow.skip && !rooms.current.has(el.dataset.after!))
        play(el, [{ opacity: 0 }, { opacity: 1 }], 'fast');
    rooms.current = new Set(spaces.map((el) => el.dataset.after!));
    nextFlow.current = null;
    landing.current = null;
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
    const pressedY = e.clientY;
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
    let lift: Animation | undefined;
    /** The corner has been pulled past the largest size, and has shown it. */
    let past = false;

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
      const last = drawn.current.get(key);
      if (last) drawn.current.set(key, { ...last, left, top });
    };

    /** The corner gives a little when there's no bigger size, once per pull. */
    const resist = (p: { x: number; y: number }) => {
      const el = latest.current.tiles.current.get(key);
      if (!el || nowSize !== sizesFor(key).at(-1)) return;
      const beyond =
        p.y - (el.offsetTop + el.offsetHeight) > PAST ||
        p.x - (el.offsetLeft + el.offsetWidth) > PAST;
      if (beyond && !past)
        play(
          el.querySelector('.tile-corner'),
          [
            { transform: 'none' },
            { transform: 'translate(7px, 7px)', offset: 0.4 },
            { transform: 'none' },
          ],
          360,
        );
      past = beyond;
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
        if (size === nowSize) {
          resist(p);
          return;
        }
        nowSize = size;
        nextFlow.current = {};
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
      nextFlow.current = {};
      flushSync(() => setDraft({ fieldOrder: nowOrder }));
    };

    /**
     * Scrolls while the pointer is held near the top or bottom of the visible tiles, but only
     * the way it was dragged: a corner pulled down from the top edge must not scroll up.
     */
    const scroll = () => {
      frame = requestAnimationFrame(scroll);
      const form = grid.closest('form');
      const scroller =
        form && form.scrollHeight > form.clientHeight ? form : document.scrollingElement;
      if (!scroller) return;
      const top = scroller === form ? form.getBoundingClientRect().top : 0;
      const bottom = latest.current.panel.current?.getBoundingClientRect().top ?? innerHeight;
      const up = point.y < pressedY && point.y < top + EDGE;
      const down = point.y > pressedY && point.y > bottom - EDGE;
      const by = up ? -8 : down ? 8 : 0;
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
        const el = latest.current.tiles.current.get(key);
        if (el && !resizing) {
          // Taken mid-slide, it's held where it is drawn, not where it was going.
          const at = drawnOffset(el);
          box.left = el.offsetLeft + at.x;
          box.top = el.offsetTop + at.y;
          for (const a of [...(slides.current.get(key) ?? []), ...scripted(el)]) a.cancel();
          slides.current.delete(key);
          if (!reducedMotion()) {
            // Added on top of the pointer's own transform, which stays exact.
            lift = el.animate([{ transform: 'scale(1)' }, { transform: `scale(${LIFT})` }], {
              duration: 150,
              easing: 'ease-out',
              fill: 'forwards',
              composite: 'add',
            });
          }
        }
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
      lift?.cancel();
      if (!resizing) landing.current = { key, kept: keep };
      const changed = resizing ? nowSize !== sizeOf(key, sizes) : nowOrder.join() !== order.join();
      nextFlow.current = {};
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

    running.current = { key, held: () => active && !resizing, place, stop };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    window.addEventListener('keydown', onKey, true);
  };

  /** Sets how the next change of places plays; it's used up by that change. */
  const flowNext = (flow: NextFlow) => {
    nextFlow.current = flow;
  };

  return { draft, dragging, startDrag, flowNext };
}
