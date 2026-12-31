/** Applications logged today (local date) and in all. Stored only on this device. */
export interface Tally {
  /** Local date of the last save, YYYY-MM-DD; '' before the first one. */
  date: string;
  /** Saves on `date`. */
  count: number;
  /** Saves ever. */
  total: number;
}

const EMPTY: Tally = { date: '', count: 0, total: 0 };

const isCount = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0;

/** Turns whatever is stored into a tally; anything malformed reads as empty. */
export function normalizeTally(v: unknown): Tally {
  if (!v || typeof v !== 'object') return { ...EMPTY };
  const { date, count, total } = v as Record<string, unknown>;
  if (typeof date !== 'string' || !isCount(count) || !isCount(total)) return { ...EMPTY };
  return { date, count, total };
}

/** One more save on `day`; a new day starts today's count over. */
export function bumpTally(t: Tally, day: string): Tally {
  return { date: day, count: (t.date === day ? t.count : 0) + 1, total: t.total + 1 };
}

/** Takes back one save made on `day` (Undo). */
export function unbumpTally(t: Tally, day: string): Tally {
  return {
    date: t.date,
    count: t.date === day ? Math.max(0, t.count - 1) : t.count,
    total: Math.max(0, t.total - 1),
  };
}

export function countToday(t: Tally, day: string): number {
  return t.date === day ? t.count : 0;
}

/** Encouragement for the Saved screen; '' when nothing has been saved today. */
export function cheer(n: number): string {
  if (n <= 0) return '';
  if (n === 1) return 'First one today. Nice start!';
  if (n < 5) return `Good job! ${n} today.`;
  if (n < 10) return `${n} today. You're on a roll!`;
  return `${n} today. On fire!`;
}

/** Saves of the day that get the full Saved animation: where the cheer line changes. */
export function celebrates(n: number): boolean {
  return n === 1 || n === 5 || n === 10;
}

const applications = (n: number) => `${n} ${n === 1 ? 'application' : 'applications'}`;

/** All-time total for the Saved screen; '' at zero. */
export function totalLine(total: number): string {
  return total > 0 ? `${applications(total)} in all` : '';
}

/** Tooltip of the header's "N today" chip; '' when nothing has been saved today. */
export function todayTitle(today: number, total: number): string {
  return today > 0 ? `${applications(today)} logged today, ${total} in all` : '';
}
