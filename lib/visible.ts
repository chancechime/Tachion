/**
 * Which part of this frame's viewport is on screen in the top-level page.
 *
 * Used when the circle runs inside an embedded job board (an iframe on a company site).
 * Embeds are usually resized to their full content height and never scroll, so
 * `position: fixed` would pin the circle to the bottom of a 3,000px frame, off screen.
 * The parent page is cross-origin and can't be read, but IntersectionObserver still
 * reports how each strip of the frame intersects the browser viewport.
 */

export interface Area {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

const STRIP_PX = 100;
const THRESHOLDS = Array.from({ length: 21 }, (_, i) => i / 20);

/** Union of the visible parts of the strips, or null when none is on screen. */
export function unionOfVisible(rects: (Area | null)[]): Area | null {
  let out: Area | null = null;
  for (const r of rects) {
    if (!r || r.bottom <= r.top || r.right <= r.left) continue;
    out = out
      ? {
          top: Math.min(out.top, r.top),
          bottom: Math.max(out.bottom, r.bottom),
          left: Math.min(out.left, r.left),
          right: Math.max(out.right, r.right),
        }
      : { ...r };
  }
  return out;
}

/**
 * Calls `onChange` with the visible area (in this frame's viewport coordinates) whenever it
 * moves by a few pixels. `container` must be a node the strips can be added to
 * (e.g. the circle's shadow root). Returns a function that stops watching.
 */
export function watchVisibleArea(
  container: ShadowRoot | HTMLElement,
  onChange: (area: Area | null) => void,
): () => void {
  const layer = document.createElement('div');
  layer.setAttribute('aria-hidden', 'true');
  layer.style.cssText =
    'position:fixed;inset:0;pointer-events:none;opacity:0;z-index:-1;overflow:hidden;';
  container.append(layer);

  let visible: (Area | null)[] = [];
  let observer: IntersectionObserver | null = null;
  let last = '';

  const report = () => {
    const area = unionOfVisible(visible);
    const key = area ? `${area.top}|${area.bottom}|${area.left}|${area.right}` : '';
    if (key === last) return;
    last = key;
    onChange(area);
  };

  const build = () => {
    observer?.disconnect();
    layer.replaceChildren();
    const count = Math.max(1, Math.ceil(window.innerHeight / STRIP_PX));
    visible = new Array<Area | null>(count).fill(null);
    observer = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          const i = Number((e.target as HTMLElement).dataset.i);
          const r = e.intersectionRect;
          visible[i] = e.isIntersecting
            ? { top: r.top, bottom: r.bottom, left: r.left, right: r.right }
            : null;
        }
        report();
      },
      { threshold: THRESHOLDS },
    );
    for (let i = 0; i < count; i++) {
      const strip = document.createElement('div');
      strip.dataset.i = String(i);
      strip.style.cssText = `position:absolute;left:0;right:0;top:${i * STRIP_PX}px;height:${STRIP_PX}px;`;
      layer.append(strip);
      observer.observe(strip);
    }
  };

  // Embeds resize the iframe to fit their content, which resizes this window.
  let pending = 0;
  const onResize = () => {
    clearTimeout(pending);
    pending = window.setTimeout(build, 100);
  };
  window.addEventListener('resize', onResize);
  build();

  return () => {
    window.removeEventListener('resize', onResize);
    clearTimeout(pending);
    observer?.disconnect();
    layer.remove();
  };
}
