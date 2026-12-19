export interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Left ~2/3 for the browser window, right ~1/3 for the form. */
export function computeSplitBounds(workArea: Rect, ratio = 2 / 3): { left: Rect; right: Rect } {
  const leftWidth = Math.round(workArea.width * ratio);
  return {
    left: { left: workArea.left, top: workArea.top, width: leftWidth, height: workArea.height },
    right: {
      left: workArea.left + leftWidth,
      top: workArea.top,
      width: workArea.width - leftWidth,
      height: workArea.height,
    },
  };
}

/** Picks the display whose bounds contain the window's center (falls back to the first). */
export function pickDisplay<T extends { bounds: Rect; workArea: Rect }>(
  displays: T[],
  win: Partial<Rect>,
): T | undefined {
  const cx = (win.left ?? 0) + (win.width ?? 0) / 2;
  const cy = (win.top ?? 0) + (win.height ?? 0) / 2;
  return (
    displays.find(
      (d) =>
        cx >= d.bounds.left &&
        cx < d.bounds.left + d.bounds.width &&
        cy >= d.bounds.top &&
        cy < d.bounds.top + d.bounds.height,
    ) ?? displays[0]
  );
}
