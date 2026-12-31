import { useLayoutEffect, useRef } from 'react';
import { play } from './motion';

const DRAW = [{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }];

/**
 * The check on the Saved screen. `full`: the ring and check draw themselves and the heading after
 * it rises; otherwise the finished check fades in. Nothing waits for it.
 */
export function SavedMark({ full }: { full: boolean }) {
  const ref = useRef<SVGSVGElement>(null);
  useLayoutEffect(() => {
    const svg = ref.current;
    if (!full) {
      play(svg, [{ opacity: 0 }, { opacity: 1 }], 'fast');
      return;
    }
    play(svg?.querySelector('circle'), DRAW, 260);
    play(svg?.querySelector('path'), DRAW, 220, { delay: 160 });
    play(
      svg?.nextElementSibling,
      [
        { opacity: 0, transform: 'translateY(6px)' },
        { opacity: 1, transform: 'none' },
      ],
      220,
      { delay: 200 },
    );
  }, []);
  return (
    <svg
      ref={ref}
      className={`saved-mark${full ? ' full' : ''}`}
      viewBox="0 0 40 40"
      width="48"
      height="48"
      aria-hidden="true"
    >
      <circle cx="20" cy="20" r="17" pathLength="1" strokeDasharray="1" />
      <path d="M12 21l6 6 11-13" pathLength="1" strokeDasharray="1" />
    </svg>
  );
}
