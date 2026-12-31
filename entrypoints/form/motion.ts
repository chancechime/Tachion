/**
 * Script-driven motion for things CSS can't follow, like tiles that change place. Durations and
 * curves are the --motion-* and --ease-* tokens in form.css.
 */

type Token = 'press' | 'fast' | 'base' | 'panel-in' | 'panel-out' | 'draw';
type Ease = 'out' | 'move' | 'settle';

/** Longest fade when the device asks for less motion. */
const REDUCED_MS = 120;

export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

const token = (name: string) =>
  getComputedStyle(document.documentElement).getPropertyValue(name).trim();

/** A duration token in ms (the build may shorten "220ms" to ".22s"). */
function duration(name: Token): number {
  const value = token(`--motion-${name}`);
  return parseFloat(value) * (value.endsWith('ms') ? 1 : 1000);
}

/**
 * Plays keyframes once. Under reduced motion only their opacity plays, for 120 ms at most and
 * without a delay; keyframes without opacity don't play at all.
 */
export function play(
  el: Element | null | undefined,
  frames: Keyframe[],
  time: Token | number,
  { ease = 'out', delay = 0 }: { ease?: Ease; delay?: number } = {},
): Animation | undefined {
  if (!el) return undefined;
  const ms = typeof time === 'number' ? time : duration(time);
  if (reducedMotion()) {
    if (frames.some((f) => f.opacity === undefined)) return undefined;
    return el.animate(
      frames.map((f) => ({ opacity: f.opacity })),
      { duration: Math.min(ms, REDUCED_MS), easing: 'ease-out' },
    );
  }
  return el.animate(frames, {
    duration: ms,
    delay,
    easing: token(`--ease-${ease}`),
    fill: 'backwards',
  });
}

/** How an element is drawn right now compared with its place in the page. */
export function drawnOffset(el: Element): { x: number; y: number; sx: number; sy: number } {
  const value = getComputedStyle(el).transform;
  if (!value || value === 'none') return { x: 0, y: 0, sx: 1, sy: 1 };
  const m = new DOMMatrixReadOnly(value);
  return { x: m.m41, y: m.m42, sx: m.a, sy: m.d };
}

/** A copy of an element that's leaving, for show only: no focus, no clicks, no names. */
export function ghost(el: HTMLElement): HTMLElement {
  const copy = el.cloneNode(true) as HTMLElement;
  for (const node of [copy, ...copy.querySelectorAll('*')])
    for (const name of ['id', 'data-field', 'for', 'aria-describedby']) node.removeAttribute(name);
  copy.inert = true;
  copy.setAttribute('aria-hidden', 'true');
  copy.style.pointerEvents = 'none';
  copy.style.margin = '0';
  return copy;
}

/** Plays the ghost's exit, then removes it. Removes it at once when nothing plays. */
export function leave(copy: HTMLElement, frames: Keyframe[], time: Token): void {
  const animation = play(copy, frames, time);
  if (!animation) copy.remove();
  else
    void animation.finished.then(
      () => copy.remove(),
      () => copy.remove(),
    );
}

/** Fades in values Claude just filled, 30 ms apart in form order; each sparkle grows once. */
export function revealFilled(keys: string[]): void {
  keys
    .flatMap((key) => {
      const el = document.querySelector(`.field[data-field="${key}"]`);
      return el ? [el] : [];
    })
    .forEach((el, i) => {
      const delay = i * 30;
      for (const child of el.children)
        if (!child.classList.contains('label'))
          play(child, [{ opacity: 0 }, { opacity: 1 }], 150, { delay });
      play(
        el.querySelector('.ai-badge'),
        [
          { opacity: 0, transform: 'scale(0.8)' },
          { opacity: 1, transform: 'none' },
        ],
        200,
        { ease: 'settle', delay },
      );
    });
}

/**
 * Leaving edit mode. Call before the change; the returned function plays after it. The panel
 * drops away as a copy, so the form below it works at once, and the fields slide from where
 * their tiles were.
 */
export function leaveEditor(): () => void {
  const panel = document.querySelector<HTMLElement>('.layout-panel');
  const tops = new Map<string, DOMRect>();
  for (const el of document.querySelectorAll<HTMLElement>('.tile[data-field]'))
    tops.set(el.dataset.field!, el.getBoundingClientRect());
  const box = panel?.getBoundingClientRect();
  const copy = panel && ghost(panel);
  return () => {
    if (copy && box) {
      Object.assign(copy.style, {
        position: 'fixed',
        left: `${box.left}px`,
        top: `${box.top}px`,
        bottom: 'auto',
        width: `${box.width}px`,
        zIndex: '6',
      });
      document.querySelector('.shell')?.append(copy);
      leave(
        copy,
        [
          { opacity: 1, transform: 'none' },
          { opacity: 0, transform: 'translateY(40px)' },
        ],
        'panel-out',
      );
    }
    for (const el of document.querySelectorAll<HTMLElement>('.fields > [data-field]')) {
      const was = tops.get(el.dataset.field!);
      if (!was) continue;
      const now = el.getBoundingClientRect();
      const x = was.left - now.left;
      const y = was.top - now.top;
      if (x || y)
        play(el, [{ transform: `translate(${x}px, ${y}px)` }, { transform: 'none' }], 'base');
    }
  };
}
