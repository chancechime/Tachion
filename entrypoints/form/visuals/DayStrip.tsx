/** Days the strip shows after today. */
const DAYS = 14;

/**
 * Two weeks from today as dots, with a marker on the chosen day; nothing for other dates.
 * The text beside it says the same, so screen readers skip it.
 */
export function DayStrip({ days }: { days: number | null }) {
  if (days === null || days < 0 || days > DAYS) return null;
  return (
    <span className="day-strip" aria-hidden="true">
      <span className="days">
        {Array.from({ length: DAYS + 1 }, (_, i) => (
          <span key={i} className="day" />
        ))}
        <span className="day-marker" style={{ transform: `translateX(${days * 100}%)` }} />
      </span>
      <span className="pay-ends">
        <span>Today</span>
        <span>2 weeks</span>
      </span>
    </span>
  );
}
