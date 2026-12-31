import { useLayoutEffect, useRef } from 'react';
import { play } from '../motion';

/** Most bars drawn, however many tiers there are. */
const MAX = 5;

/** Rising bars, more of them filled for a higher tier. The tier's name is always beside them. */
export function TierBars({ filled, count }: { filled: number; count: number }) {
  const bars = Math.min(count, MAX);
  const on = Math.ceil((filled / Math.max(count, 1)) * bars);
  const root = useRef<HTMLSpanElement>(null);
  const was = useRef(on);
  useLayoutEffect(() => {
    if (was.current === on) return;
    was.current = on;
    [...(root.current?.children ?? [])].forEach((bar, i) =>
      play(bar, [{ opacity: 0 }, { opacity: getComputedStyle(bar).opacity }], 'fast', {
        delay: i * 30,
      }),
    );
  }, [on]);
  return (
    <span ref={root} className="tier-bars" aria-hidden="true">
      {Array.from({ length: bars }, (_, i) => (
        <span
          key={i}
          className={i < on ? 'on' : undefined}
          style={{ height: `${Math.round(((i + 1) / bars) * 100)}%` }}
        />
      ))}
    </span>
  );
}
