import { optionKey } from './schema';

/** Drawing data for the tiles: pure functions from form values to positions, steps and text. */

export interface PayRange {
  min: number;
  max: number;
}

const FOREIGN_MONEY =
  /[€£¥₹₩]|\b(?:CAD|AUD|NZD|SGD|HKD|EUR|GBP|INR|JPY|CHF|MXN|BRL|SEK|NOK|DKK|PLN|ILS|KRW|CNY)\b|(?:^|[^A-Z])(?:CA|AU|NZ|SG|HK|MX|C|A|R)\$/i;
const SHORT_UNIT =
  /(?:\/|\bper|\ban?)\s*(?:hour|hr|h|day|week|wk|month|mo)\b|\b(?:hourly|daily|weekly|monthly)\b/i;
const NUMBER = String.raw`(\d[\d,]*(?:\.\d+)?)\s*(k)?(?![\w%])`;
const PER_YEAR = String.raw`(?:\s*(?:usd|\/\s*(?:yr|year)|(?:per|a)\s+year|annually))?`;
const MAX_PAY = 10_000_000;

/** The yearly US amounts in a Pay line, and where they're written. */
function findPay(text: string) {
  if (FOREIGN_MONEY.test(text) || SHORT_UNIT.test(text)) return null;
  const between = /\bbetween\b/i.test(text) ? '|and' : '';
  const amounts = (sign: string) =>
    new RegExp(
      `(${sign}${NUMBER})(${PER_YEAR})(?:(\\s*(?:-|–|—|to${between})\\s*)\\$?\\s*${NUMBER})?`,
      'i',
    );
  const signed = text.includes('$');
  const m = text.match(amounts(signed ? String.raw`\$\s*` : String.raw`(?<![\w.,])`));
  if (!m) return null;
  const amount = (digits: string, k: boolean) => Number(digits.replace(/,/g, '')) * (k ? 1000 : 1);
  const second = m[6] ? amount(m[6], !!m[7]) : 0;
  let first = amount(m[2]!, !!m[3]);
  // "$95-120k": the k counts for both.
  if (first < 1000 && m[7]) first *= 1000;
  // Without a dollar sign a small number is more likely a year or a count.
  if (first < (signed ? 1000 : 10_000) || first > MAX_PAY) return null;
  const pair = second >= 1000 && second <= MAX_PAY;
  const other = pair ? second : first;
  const one = m[1]!.trimEnd();
  const start = m.index!;
  return {
    range: { min: Math.min(first, other), max: Math.max(first, other) },
    start,
    end: start + (pair ? m[0].trimEnd() : one).length,
    /** What's written between the two amounts. */
    between: pair ? m[1]!.slice(one.length) + m[4] + m[5] : '–',
  };
}

/** Yearly US pay in a Pay line ("$95k-$120k"); null for other units, currencies or no amount. */
export function payRange(text: string): PayRange | null {
  return findPay(text)?.range ?? null;
}

/** "$95,000". */
export const dollars = (n: number) => `$${Math.round(n).toLocaleString('en-US')}`;

/** Whether a yearly amount is one the pay bar and the Pay line can hold. */
export const isYearlyPay = (n: number | null): n is number =>
  n !== null && n >= 1000 && n <= MAX_PAY;

/** Writes other amounts into a Pay line that has yearly pay, and keeps the rest of its words. */
export function writePay(text: string, { min, max }: PayRange): string {
  const pay = findPay(text);
  if (!pay) return text;
  const one = min === max;
  const before = text.slice(0, pay.start);
  return (
    (one ? before.replace(/\bbetween\s*$/i, '') : before) +
    (one ? dollars(min) : dollars(min) + pay.between + dollars(max)) +
    text.slice(pay.end)
  );
}

const oneDecimal = (n: number) => Math.round(n * 10) / 10;

/** Round distances for the ends of the pay bar. */
const PAY_STEPS = [5_000, 25_000, 50_000, 100_000, 250_000, 500_000, 1_000_000, 5_000_000];

/**
 * Where the range sits, in percent, on a bar between the round amounts just outside it: $72k to
 * $73k is drawn from $70k to $75k. `width` is 0 for one amount. `mark` is where your own yearly
 * amount sits; the bar grows to fit it.
 */
export function payBar(
  { min, max }: PayRange,
  amount?: number | null,
): { start: number; end: number; left: number; width: number; mark?: number } {
  // Far below the range is an amount still being typed.
  const yours = amount && amount >= min / 4 && amount <= MAX_PAY ? amount : null;
  const step = PAY_STEPS.find((s) => s >= max - min) ?? MAX_PAY;
  const start = Math.max(0, (Math.ceil(Math.min(min, yours ?? min) / step) - 1) * step);
  const end = (Math.floor(Math.max(max, yours ?? max) / step) + 1) * step;
  const at = (n: number) => oneDecimal(((n - start) / (end - start)) * 100);
  return {
    start,
    end,
    left: at(min),
    width: oneDecimal(((max - min) / (end - start)) * 100),
    ...(yours !== null && { mark: at(yours) }),
  };
}

/** "$95k", "$72.5k", "$1.2M". */
export function shortMoney(n: number): string {
  if (n < 1000) return `$${Math.round(n)}`;
  const k = oneDecimal(n / 1000);
  return k < 1000 ? `$${k}k` : `$${oneDecimal(n / 1_000_000)}M`;
}

/** "$95k to $120k", or one amount. */
export function rangeText({ min, max }: PayRange): string {
  return min === max ? shortMoney(min) : `${shortMoney(min)} to ${shortMoney(max)}`;
}

/** A real YYYY-MM-DD date as a day number (clock changes don't count); null while half typed. */
function dayNumber(iso: string): number | null {
  const m = iso.match(/^([1-9]\d{3})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const date = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== iso) return null;
  return date.getTime() / 86_400_000;
}

/** Calendar days from `today` to `iso`; negative in the past, null without a full date. */
export function daysFrom(iso: string, today: string): number | null {
  const a = dayNumber(iso);
  const b = dayNumber(today);
  return a === null || b === null ? null : a - b;
}

export function relativeDay(days: number): string {
  if (days === 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  if (days === -1) return 'Yesterday';
  return days > 0 ? `In ${days} days` : `${-days} days ago`;
}

export interface StageTrack {
  /** A step per stage, a step per Notion status group, or no track to draw. */
  kind: 'steps' | 'groups' | 'none';
  /** `value` is the exact option name; groups have none and can't be picked. */
  steps: { label: string; value?: string }[];
  /** Index of the current step; -1 when the stage is empty, new or Rejected. */
  at: number;
  /** The application is over. */
  ended: boolean;
}

const MAX_STEPS = 5;

/** Only this stage ends an application; it isn't a step on the way to an offer. */
const isRejected = (stage: string) => optionKey(stage) === 'rejected';

export function stageTrack(
  stage: string,
  options: string[],
  groups?: { name: string; options: string[] }[],
): StageTrack {
  const ended = isRejected(stage);
  const stages = options.filter((o) => !isRejected(o));
  if (stages.length > 0 && stages.length <= MAX_STEPS)
    return {
      kind: 'steps',
      steps: stages.map((value) => ({ label: value.trim(), value })),
      at: stages.indexOf(stage),
      ended,
    };
  if (stages.length && groups?.length)
    return {
      kind: 'groups',
      steps: groups.map((g) => ({ label: g.name.trim() })),
      at: ended ? -1 : groups.findIndex((g) => g.options.includes(stage)),
      ended,
    };
  return { kind: 'none', steps: [], at: -1, ended };
}

/** Bars filled for the tier at `index`: the first tier fills all of them. */
export function tierBars(index: number, count: number): number {
  return index < 0 ? 0 : Math.max(0, count - index);
}
