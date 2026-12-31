import { useLayoutEffect, useRef, type KeyboardEvent } from 'react';
import type { StageTrack } from '@/lib/visuals';
import { play } from '../motion';

const STEP_KEYS: Record<string, number> = {
  ArrowLeft: -1,
  ArrowUp: -1,
  ArrowRight: 1,
  ArrowDown: 1,
};

/**
 * The stages as steps on a line, filled up to the current one; gray when the application ended.
 * With `onPick` the steps are radio buttons; without it plain shapes, so it can sit in a button.
 */
export function StageTrackView({
  track,
  current,
  onPick,
  pointerOnly,
  named,
}: {
  track: StageTrack;
  /** The stage's name, shown when it isn't a step of its own (Rejected, a new stage, a group). */
  current: string;
  onPick?: (stage: string) => void;
  /** The same choice has buttons below, so keyboards and screen readers skip the steps. */
  pointerOnly?: boolean;
  /** Always name the stage below, for sizes too small for step labels. */
  named?: boolean;
}) {
  const { steps, at, ended } = track;
  const last = steps.length - 1;
  const root = useRef<HTMLSpanElement>(null);
  const was = useRef(at);
  useLayoutEffect(() => {
    if (was.current === at) return;
    was.current = at;
    // The line fills (CSS), then the new step pops.
    play(
      root.current?.querySelector('.now .node'),
      [{ transform: 'scale(0.8)' }, { transform: 'none' }],
      200,
      { ease: 'settle', delay: 90 },
    );
  }, [at]);
  const pickable = !!onPick && track.kind === 'steps';
  const half = `${50 / steps.length}%`;

  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    const by = STEP_KEYS[e.key];
    if (!pickable || !by) return;
    e.preventDefault();
    const radios = [...e.currentTarget.querySelectorAll<HTMLElement>('[role=radio]')];
    const from = radios.indexOf(e.target as HTMLElement);
    const to = (from + by + steps.length) % steps.length;
    radios[to]?.focus();
    onPick(steps[to]!.value!);
  };

  // In the form, groups come with a dropdown that names the stage.
  const inDropdown = !!onPick && track.kind === 'groups';
  const showName =
    current && !inDropdown && (named || ended || at === -1 || track.kind === 'groups');
  return (
    <span className="stage-track" ref={root}>
      <span
        className={`track${ended ? ' ended' : ''}`}
        style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}
        onKeyDown={onKeyDown}
        {...(pickable && !pointerOnly && { role: 'radiogroup', 'aria-label': 'Stage' })}
        {...(pointerOnly && { 'aria-hidden': true })}
      >
        <span className="track-line" style={{ left: half, right: half }}>
          <span className="track-fill" style={{ transform: `scaleX(${at > 0 ? at / last : 0})` }} />
        </span>
        {steps.map((step, i) => {
          const state = `step${i <= at ? ' done' : ''}${i === at ? ' now' : ''}`;
          const inside = (
            <>
              <span className="node" />
              <span>{step.label}</span>
            </>
          );
          if (!pickable)
            return (
              <span key={step.label} className={state}>
                {inside}
              </span>
            );
          return (
            <button
              key={step.value}
              type="button"
              className={state}
              onClick={() => onPick(i === at ? '' : step.value!)}
              {...(pointerOnly
                ? { tabIndex: -1 }
                : {
                    role: 'radio',
                    'aria-checked': i === at,
                    // One Tab stop: the current step, or the first.
                    tabIndex: i === Math.max(at, 0) ? 0 : -1,
                  })}
            >
              {inside}
            </button>
          );
        })}
      </span>
      {showName && <span className="track-current">{current.trim()}</span>}
    </span>
  );
}
