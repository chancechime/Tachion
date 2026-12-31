import type { FieldMap } from './fields';
import { formatSalary, type FormValues } from './map';
import { matchOption, WORK_TYPES } from './schema';

export const DEFAULT_CLAUDE_MODEL = 'claude-haiku-5-5';
export const ANTHROPIC_VERSION = '2026-10-21';

/** Always api.anthropic.com, except in the e2e build where WXT_ANTHROPIC_BASE points at a local mock. */
export function anthropicBase(): string {
  const override = (import.meta as { env?: Record<string, string | undefined> }).env
    ?.WXT_ANTHROPIC_BASE;
  return override || 'https://api.anthropic.com';
}

/** Enough for a full posting; keeps each call cheap. */
export const PAGE_TEXT_LIMIT = 15_000;
const NOTES_LIMIT = 800;
const TEXT_LIMIT = 150;
const UNKNOWN = 'Unknown';
/** Chrome stops the background worker when an answer takes over 30 s; give up before that. */
export const CLAUDE_TIMEOUT_MS = 25_000;

/**
 * Drops halves of emoji (a cut can split one, and some pages contain them): Anthropic and
 * Notion both refuse the whole request over one.
 */
const wellFormed = (text: string) => text.replace(/\p{Surrogate}/gu, '');

/** What the extension already knows plus the option lists Claude should reuse. */
export interface ClaudeContext {
  url: string;
  pageText: string;
  roleOptions: string[];
  cityOptions: string[];
  baseOptions: string[];
}

/** Validated output. Missing means Claude didn't find it (or returned something unusable). */
export interface ClaudeSuggestion {
  company?: string;
  /** Exact existing option name when Claude picked one, else the title from the page. */
  role?: string;
  city?: string;
  workType?: string;
  /** Yearly USD, lower end of a range. */
  salary?: number;
  /** Exact Base option name. */
  base?: string;
  notes?: string;
}

const SYSTEM = `You read job postings and fill in a job-application tracker.
Rules:
- Use only facts stated on the page. Never guess. Use "" (or 0, or "${UNKNOWN}") when the page doesn't say.
- company: the hiring company, not the job board or staffing site.
- role: if one of the EXISTING ROLES names the same job (ignoring small wording or typo differences), return that option exactly as written. Otherwise return the job title as written on the page.
- city: if one of the EXISTING CITIES is the job's city, return it exactly as written. Otherwise return the city name only (no state or country). "" for fully remote jobs with no city.
- work_type: Hybrid, Remote or On-site only if the page says so.
- salary_yearly: lowest yearly base pay in USD. 0 if pay is hourly, monthly, not in USD, or not stated.
- base: which of the user's resume versions (the allowed values) fits the role, judged by what each name means. Names vary: buckets like ADMIN, DATA, PRODUCT, SUPPORT, GENERAL, or anything else ("Data CV", "PM resume", "Tech"). Typical buckets: office, administrative, coordinator; data or business analyst, reporting, BI, data engineering; product manager, product ops, project or program roles; customer, technical or IT support, help desk, customer success; a general one for anything else. "${UNKNOWN}" if no value clearly fits.
- notes: short lines in this form, leaving out any line the page doesn't cover:
  Pay: ...
  Benefits: ...
  Schedule: ...
  Must-haves: ...
  Keep it under 600 characters.`;

/** JSON schema for output_config.format. All fields required, so no union types are needed. */
export function outputSchema(baseOptions: string[]) {
  // No repeats: "DATA" and "DATA " are the same choice, and an option may itself be "Unknown".
  const bases = [...new Set(baseOptions.map((b) => wellFormed(b).trim()))].filter(
    (b) => b && b !== UNKNOWN,
  );
  return {
    type: 'object',
    properties: {
      company: { type: 'string' },
      role: { type: 'string' },
      city: { type: 'string' },
      work_type: { type: 'string', enum: [...WORK_TYPES, UNKNOWN] },
      salary_yearly: { type: 'number' },
      base: bases.length ? { type: 'string', enum: [...bases, UNKNOWN] } : { type: 'string' },
      notes: { type: 'string' },
    },
    required: ['company', 'role', 'city', 'work_type', 'salary_yearly', 'base', 'notes'],
    additionalProperties: false,
  } as const;
}

/** Collapses whitespace and caps length so a huge page can't blow up the request. */
export function cleanPageText(text: string): string {
  return text
    .replace(/[ \t\f\v]+/g, ' ')
    .replace(/[ \t\f\v]*\n[ \t\f\v]*/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, PAGE_TEXT_LIMIT);
}

/** The address without its query and #part, which can hold personal or tracking codes. */
function plainUrl(url: string): string {
  return url.replace(/[?#].*$/s, '');
}

export function buildRequest(ctx: ClaudeContext, model: string) {
  const list = (xs: string[]) =>
    xs
      .map((x) => x.trim())
      .filter(Boolean)
      .join('\n') || '(none)';
  const user = [
    `URL: ${plainUrl(ctx.url)}`,
    `EXISTING ROLES:\n${list(ctx.roleOptions)}`,
    `EXISTING CITIES:\n${list(ctx.cityOptions)}`,
    `PAGE TEXT:\n${cleanPageText(ctx.pageText)}`,
  ].join('\n\n');
  return {
    model,
    // Haiku 5.5 thinks by default and thinking counts toward max_tokens; only used tokens are billed.
    max_tokens: 4096,
    system: SYSTEM,
    messages: [{ role: 'user', content: wellFormed(user) }],
    output_config: { format: { type: 'json_schema', schema: outputSchema(ctx.baseOptions) } },
  };
}

const str = (v: unknown, limit = TEXT_LIMIT): string | undefined => {
  if (typeof v !== 'string') return undefined;
  const t = v.replace(/\s+/g, ' ').trim();
  if (!t || t.toLowerCase() === UNKNOWN.toLowerCase()) return undefined;
  return wellFormed(t.slice(0, limit)).trim();
};

/**
 * Checks Claude's JSON against what the form can accept. Anything wrong is dropped,
 * never guessed: the field just stays empty for the user to fill in.
 */
export function parseSuggestion(
  text: string,
  ctx: Omit<ClaudeContext, 'url' | 'pageText'>,
): ClaudeSuggestion {
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(text) as Record<string, unknown>;
  } catch {
    throw new Error('Claude returned something that isn’t valid JSON.');
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Claude returned something that isn’t valid JSON.');
  }

  const out: ClaudeSuggestion = {};
  const company = str(raw.company);
  if (company) out.company = company;

  const role = str(raw.role);
  if (role) out.role = matchOption(ctx.roleOptions, role) ?? role;

  const city = str(raw.city, 60);
  if (city) out.city = matchOption(ctx.cityOptions, city) ?? city;

  // Enum casing isn't guaranteed, so compare loosely and store the canonical name.
  const workType = str(raw.work_type);
  if (workType) {
    const wt = matchOption(WORK_TYPES, workType);
    if (wt) out.workType = wt;
  }

  const salary = raw.salary_yearly;
  if (
    typeof salary === 'number' &&
    Number.isFinite(salary) &&
    salary >= 1_000 &&
    salary < 10_000_000
  ) {
    out.salary = Math.round(salary * 100) / 100;
  }

  const base = str(raw.base);
  if (base) {
    const b = matchOption(ctx.baseOptions, base);
    if (b) out.base = b;
  }

  const notes = typeof raw.notes === 'string' ? raw.notes.trim() : '';
  if (notes && notes.toLowerCase() !== UNKNOWN.toLowerCase())
    out.notes = wellFormed(notes.slice(0, NOTES_LIMIT)).trim();

  return out;
}

export class ClaudeError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = 'ClaudeError';
  }
}

/** Headers for Anthropic. A key pasted with stray characters would make fetch itself fail. */
function headers(apiKey: string): Record<string, string> {
  if (!/^[\x21-\x7e]+$/.test(apiKey))
    throw new ClaudeError('That API key has a space or symbol keys don’t have. Paste it again.');
  return {
    'x-api-key': apiKey,
    'anthropic-version': ANTHROPIC_VERSION,
    // Requests from an extension carry a chrome-extension:// Origin header.
    'anthropic-dangerous-direct-browser-access': 'true',
  };
}

/** Sends a request and reads its JSON, with a time limit and messages people can act on. */
async function request(
  path: string,
  init: RequestInit,
  fetchImpl: typeof fetch = fetch,
): Promise<{ res: Response; body: MessagesResponse }> {
  const signal = AbortSignal.timeout(CLAUDE_TIMEOUT_MS);
  try {
    const res = await fetchImpl(`${anthropicBase()}${path}`, { ...init, signal });
    const body = (await res.json().catch((err: unknown) => {
      if (signal.aborted) throw err;
      return null;
    })) as MessagesResponse | null;
    return { res, body: body ?? {} };
  } catch {
    throw new ClaudeError(
      signal.aborted
        ? 'Claude took too long to answer. Try again.'
        : 'Couldn’t reach Anthropic. Check your connection and try again.',
    );
  }
}

interface MessagesResponse {
  content?: { type: string; text?: string }[];
  stop_reason?: string;
  error?: { message?: string };
}

/**
 * Checks an Anthropic API key with a free request (list models, no tokens billed).
 * Throws ClaudeError with a message for the user when the key doesn't work.
 */
export async function checkClaudeKey(apiKey: string, fetchImpl?: typeof fetch): Promise<void> {
  if (!apiKey) throw new ClaudeError('Paste the key first.');
  const { res } = await request('/v1/models?limit=1', { headers: headers(apiKey) }, fetchImpl);
  if (res.ok) return;
  if (res.status === 401 || res.status === 403)
    throw new ClaudeError('Anthropic rejected the API key.', res.status);
  throw new ClaudeError(`Couldn’t check the key (${res.status}). Try again.`, res.status);
}

export async function callClaude(
  ctx: ClaudeContext,
  opts: { apiKey: string; model?: string; fetchImpl?: typeof fetch },
): Promise<ClaudeSuggestion> {
  if (!opts.apiKey) throw new ClaudeError('Add your Anthropic API key on the options page.');
  if (!ctx.pageText.trim()) throw new ClaudeError('Couldn’t read any text on this page.');
  const model = opts.model || DEFAULT_CLAUDE_MODEL;
  const { res, body } = await request(
    '/v1/messages',
    {
      method: 'POST',
      headers: { ...headers(opts.apiKey), 'content-type': 'application/json' },
      body: JSON.stringify(buildRequest(ctx, model)),
    },
    opts.fetchImpl,
  );
  if (!res.ok) {
    const detail = body.error?.message ?? res.statusText;
    if (res.status === 401)
      throw new ClaudeError('Anthropic rejected the API key. Check it on the options page.', 401);
    if (res.status === 429)
      throw new ClaudeError('Anthropic rate limit hit. Try again in a minute.', 429);
    if (res.status === 402)
      throw new ClaudeError(
        'Your Anthropic account has a billing problem. Check its credits.',
        402,
      );
    if (res.status === 404)
      throw new ClaudeError(
        `Anthropic doesn’t know the model “${model}”. Check it on the options page.`,
        404,
      );
    if (res.status >= 500)
      throw new ClaudeError('Claude is busy or down right now. Try again in a minute.', res.status);
    throw new ClaudeError(`Claude request failed (${res.status}): ${detail}`, res.status);
  }
  if (body.stop_reason === 'refusal') throw new ClaudeError('Claude declined to read this page.');
  if (body.stop_reason === 'max_tokens') throw new ClaudeError('Claude’s answer was cut off.');
  if (body.stop_reason === 'schema_enforcement_failed')
    throw new ClaudeError('Claude’s answer didn’t fit the form. Try again.');
  // Thinking can come first, so the answer is the last text block.
  const text = body.content?.findLast((c) => c.type === 'text')?.text ?? '';
  return parseSuggestion(text, ctx);
}

/**
 * Merges a suggestion into the form without overwriting the user's work:
 * - company, salary, work type: only when empty
 * - notes: when empty or still the prefilled notes from the page (Claude's are fuller)
 * - role, city: when empty, or when the current value is new and Claude found an existing option
 * - base: when the user hasn't changed it from the prefilled default
 * - fields that aren't in the form (`shown`): never
 * Returns the new values and the fields Claude filled.
 */
export function applySuggestion(
  values: FormValues,
  initial: FormValues | null,
  suggestion: ClaudeSuggestion,
  options: { roleOptions: string[]; cityOptions: string[]; shown?: FieldMap },
): { values: FormValues; filled: (keyof FormValues)[] } {
  const { shown } = options;
  const s: ClaudeSuggestion = { ...suggestion };
  if (shown)
    for (const key of ['role', 'city', 'workType', 'salary', 'base', 'notes'] as const)
      if (!shown[key]) delete s[key];
  const v: FormValues = { ...values, roles: [...values.roles], cities: [...values.cities] };
  const filled: (keyof FormValues)[] = [];

  if (s.company && !v.company.trim()) {
    v.company = s.company;
    filled.push('company');
  }

  const upgrade = (current: string[], next: string | undefined, opts: string[]) => {
    if (!next) return null;
    if (current.length === 0) return [next];
    const nextIsExisting = !!matchOption(opts, next);
    if (current.length === 1 && nextIsExisting && !matchOption(opts, current[0]!)) return [next];
    return null;
  };
  const roles = upgrade(v.roles, s.role, options.roleOptions);
  if (roles) {
    v.roles = roles;
    filled.push('roles');
  }
  const cities = upgrade(v.cities, s.city, options.cityOptions);
  if (cities) {
    v.cities = cities;
    filled.push('cities');
  }

  if (s.workType && !v.workType) {
    v.workType = s.workType;
    filled.push('workType');
  }
  if (s.salary && !v.salary.trim()) {
    v.salary = formatSalary(String(s.salary));
    filled.push('salary');
  }
  if (s.base && v.base === (initial?.base ?? '') && v.base !== s.base) {
    v.base = s.base;
    filled.push('base');
  }
  if (s.notes && (!v.notes.trim() || v.notes === (initial?.notes ?? '')) && v.notes !== s.notes) {
    v.notes = s.notes;
    filled.push('notes');
  }
  return { values: v, filled };
}
