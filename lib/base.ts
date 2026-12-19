import { matchOption } from './schema';

/**
 * Which resume version fits a job title, without Claude. Same buckets as the Claude prompt.
 * Order matters: "Product Support Specialist" is SUPPORT, "Data Coordinator" is DATA.
 * The column can be called anything (Base, Resume, CV…) and so can its options: a bucket picks
 * the option named after it (DATA), else the first option with one of its words ("Data CV",
 * "Analyst resume").
 */
const RULES: [base: string, pattern: RegExp][] = [
  [
    'SUPPORT',
    /\bsupport\b|help\s?desk|service\s?desk|customer (success|service|experience|care)|\bit (specialist|technician)\b|\btechnician\b|\btech support\b/i,
  ],
  [
    'PRODUCT',
    /\bproduct (manager|owner|management|operations|ops|lead|specialist)\b|\bproduct engineer\b|\b(program|project) (manager|coordinator|lead|associate|analyst)\b|\bscrum master\b|\b(apm|tpm)\b/i,
  ],
  [
    'DATA',
    /\bdata\b|\banalyst\b|\banalytics\b|business intelligence|\bbi (developer|engineer|analyst)\b|\breporting\b|\bsql\b/i,
  ],
  [
    'ADMIN',
    /\badmin(istrative|istrator)?\b|\bcoordinator\b|\b(office|executive|operations|personal) assistant\b|\breceptionist\b|\boffice manager\b|\bfront desk\b|\bclerk\b/i,
  ],
];

/** Words in an option name that point to each bucket. */
const OPTION_WORDS: Record<string, string[]> = {
  SUPPORT: [
    'support',
    'helpdesk',
    'help desk',
    'it',
    'customer',
    'service',
    'technical',
    'tech',
    'cx',
  ],
  PRODUCT: ['product', 'pm', 'apm', 'tpm', 'program', 'project', 'scrum'],
  DATA: ['data', 'analyst', 'analytics', 'analysis', 'bi', 'sql', 'reporting'],
  ADMIN: [
    'admin',
    'administrative',
    'administration',
    'office',
    'assistant',
    'coordinator',
    'clerical',
  ],
};

const words = (s: string) =>
  ` ${s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()} `;

/** The option for a bucket: named exactly after it, else the first whose name has one of its words. */
export function optionForBucket(bucket: string, options: string[]): string | undefined {
  const exact = matchOption(options, bucket);
  if (exact) return exact;
  const keys = OPTION_WORDS[bucket] ?? [];
  return options.find((o) => keys.some((k) => words(o).includes(` ${k} `)));
}

/**
 * Base for the first title that matches a rule, as the exact option name when `options` is
 * given (undefined if that option doesn't exist). Undefined when no rule matches.
 */
export function baseFromTitle(titles: string[], options?: string[]): string | undefined {
  for (const title of titles) {
    for (const [base, pattern] of RULES) {
      if (!pattern.test(title)) continue;
      if (!options || options.length === 0) return base;
      return optionForBucket(base, options);
    }
  }
  return undefined;
}

/**
 * Base to show after the roles change, or undefined to leave it alone. Base only follows the
 * roles while it still holds a value Tachion chose (`autoBase`); once the user picks one, it stays.
 * With no rule match it goes back to `fallback` (the prefilled Base).
 */
export function baseForRoles(
  roles: string[],
  current: string,
  autoBase: string,
  fallback: string,
  options: string[],
): string | undefined {
  if (current !== autoBase) return undefined;
  const next = baseFromTitle(roles, options) || fallback;
  return next && next !== current ? next : undefined;
}
