import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';

const OPEN_MS = 5000;

/**
 * "Salary hidden · Undo", for 5 seconds. Time stops while the pointer is on it or the keyboard
 * focus is in it, and starts over afterwards.
 */
export function UndoToast({
  text,
  onUndo,
  onClose,
  takeFocus,
}: {
  text: string;
  onUndo: () => void;
  onClose: () => void;
  /** Move the focus to Undo: the button that led here is gone. */
  takeFocus?: boolean;
}) {
  const textId = useId();
  const button = useRef<HTMLButtonElement>(null);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const close = useRef(onClose);
  close.current = onClose;

  useLayoutEffect(() => {
    if (takeFocus) button.current?.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    if (hovered || focused) return;
    const timer = setTimeout(() => close.current(), OPEN_MS);
    return () => clearTimeout(timer);
  }, [hovered, focused, text]);

  return (
    <span
      className="undo-toast"
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      // Only a visible focus holds it: after a mouse click the person isn't "on" the button.
      onFocus={(e) => setFocused(e.target.matches(':focus-visible'))}
      onBlur={() => setFocused(false)}
    >
      <span id={textId}>{text}</span>
      <button
        ref={button}
        type="button"
        className="link-button"
        aria-describedby={textId}
        onClick={onUndo}
      >
        Undo
      </button>
    </span>
  );
}
