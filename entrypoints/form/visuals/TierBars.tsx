/** Most bars drawn, however many tiers there are. */
const MAX = 5;

/** Rising bars, more of them filled for a higher tier. The tier's name is always beside them. */
export function TierBars({ filled, count }: { filled: number; count: number }) {
  const bars = Math.min(count, MAX);
  const on = Math.ceil((filled / Math.max(count, 1)) * bars);
  return (
    <span className="tier-bars" aria-hidden="true">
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
