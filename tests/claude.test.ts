import { describe, expect, it, vi } from 'vitest';
import {
  checkClaudeKey,
  applySuggestion,
  buildRequest,
  callClaude,
  cleanPageText,
  outputSchema,
  CLAUDE_TIMEOUT_MS,
  PAGE_TEXT_LIMIT,
  parseSuggestion,
  type ClaudeContext,
} from '@/lib/claude';
import { EMPTY_FORM, type FormValues } from '@/lib/map';

const opts = {
  roleOptions: ['Associate Product Manager', 'Product Support Specialist', 'Data Analyst I'],
  cityOptions: ['Los Angeles', 'El Segundo', 'San Francisco'],
  baseOptions: ['ADMIN', 'DATA', 'PRODUCT', 'SUPPORT', 'GENERAL'],
};
const ctx: ClaudeContext = {
  url: 'https://jobs.lever.co/acme/1',
  pageText: 'Acme is hiring',
  ...opts,
};

const form = (patch: Partial<FormValues> = {}): FormValues => ({
  ...EMPTY_FORM,
  roles: [],
  cities: [],
  ...patch,
});

const reply = (obj: unknown, init: Partial<{ status: number; stop_reason: string }> = {}) =>
  vi.fn(
    async () =>
      new Response(
        JSON.stringify(
          init.status && init.status >= 400
            ? { error: { message: 'nope' } }
            : {
                content: [{ type: 'text', text: JSON.stringify(obj) }],
                stop_reason: init.stop_reason ?? 'end_turn',
              },
        ),
        { status: init.status ?? 200 },
      ),
  );

describe('outputSchema', () => {
  it('requires every field and allows no extras', () => {
    const s = outputSchema(opts.baseOptions);
    expect(s.additionalProperties).toBe(false);
    expect([...s.required].sort()).toEqual(Object.keys(s.properties).sort());
    expect(s.properties.base).toEqual({
      type: 'string',
      enum: ['ADMIN', 'DATA', 'PRODUCT', 'SUPPORT', 'GENERAL', 'Unknown'],
    });
  });

  it('trims option names with trailing spaces', () => {
    expect(outputSchema(['ADMIN ', ' DATA']).properties.base).toMatchObject({
      enum: ['ADMIN', 'DATA', 'Unknown'],
    });
  });
});

describe('buildRequest', () => {
  it('sends the option lists and caps page text', () => {
    const body = buildRequest({ ...ctx, pageText: 'x'.repeat(PAGE_TEXT_LIMIT + 500) }, 'm');
    const user = body.messages[0]!.content;
    expect(body.model).toBe('m');
    expect(body.output_config.format.type).toBe('json_schema');
    expect(user).toContain('Associate Product Manager');
    expect(user).toContain('El Segundo');
    expect(user.length).toBeLessThan(PAGE_TEXT_LIMIT + 400);
  });

  it('cleanPageText collapses whitespace', () => {
    expect(cleanPageText('  a   b \n\n\n\n c  ')).toBe('a b\n\nc');
  });
});

describe('what is sent', () => {
  const user = (patch: Partial<ClaudeContext>) =>
    buildRequest({ ...ctx, ...patch }, 'm').messages[0]!.content;

  it('sends only fields the 2026-10-21 API accepts', () => {
    expect(Object.keys(buildRequest(ctx, 'm')).sort()).toEqual([
      'max_tokens',
      'messages',
      'model',
      'output_config',
      'system',
    ]);
  });

  it('never sends half an emoji, which Anthropic refuses', () => {
    const cut = user({ pageText: 'x'.repeat(PAGE_TEXT_LIMIT - 1) + '🚀 more' });
    expect(cut).not.toMatch(/\p{Surrogate}/u);
    expect(user({ pageText: 'Hi \ud83d there 🚀' })).toContain('there 🚀');
    expect(user({ pageText: 'Hi \ud83d there' })).not.toMatch(/\p{Surrogate}/u);
  });

  it('leaves the query and #part out of the address', () => {
    expect(user({ url: 'https://a.example/job/1?email=me@x.example&t=abc#top' })).toContain(
      'URL: https://a.example/job/1\n',
    );
  });

  it('lists each resume once', () => {
    expect(outputSchema(['DATA', 'DATA ', 'Unknown']).properties.base).toEqual({
      type: 'string',
      enum: ['DATA', 'Unknown'],
    });
  });
});

describe('parseSuggestion', () => {
  it('maps role, city and base to existing options', () => {
    const s = parseSuggestion(
      JSON.stringify({
        company: 'Acme',
        role: 'associate product manager',
        city: 'el segundo',
        work_type: 'hybrid',
        salary_yearly: 95000.5,
        base: 'product',
        notes: 'Pay: $95k',
      }),
      opts,
    );
    expect(s).toEqual({
      company: 'Acme',
      role: 'Associate Product Manager',
      city: 'El Segundo',
      workType: 'Hybrid',
      salary: 95000.5,
      base: 'PRODUCT',
      notes: 'Pay: $95k',
    });
  });

  it('keeps a new role as written and drops unknowns and bad values', () => {
    const s = parseSuggestion(
      JSON.stringify({
        company: '',
        role: 'Solutions Engineer',
        city: 'Unknown',
        work_type: 'Unknown',
        salary_yearly: 23.13,
        base: 'MARKETING',
        notes: '',
      }),
      opts,
    );
    expect(s).toEqual({ role: 'Solutions Engineer' });
  });

  it('ignores wrong types', () => {
    expect(
      parseSuggestion(JSON.stringify({ company: 5, salary_yearly: '90000', notes: [] }), opts),
    ).toEqual({});
  });

  it('throws on invalid JSON', () => {
    expect(() => parseSuggestion('not json', opts)).toThrow(/valid JSON/);
    expect(() => parseSuggestion('[1]', opts)).toThrow(/valid JSON/);
  });

  it('never cuts an emoji in half', () => {
    const s = parseSuggestion(JSON.stringify({ notes: 'a'.repeat(799) + '🚀' }), opts);
    expect(s.notes).toBe('a'.repeat(799));
  });

  it('caps notes length', () => {
    const s = parseSuggestion(JSON.stringify({ notes: 'a'.repeat(5000) }), opts);
    expect(s.notes!.length).toBe(800);
  });
});

describe('callClaude', () => {
  it('sends the key and version headers and parses the reply', async () => {
    const fetchImpl = reply({
      company: 'Acme',
      role: '',
      city: '',
      work_type: 'Remote',
      salary_yearly: 0,
      base: 'DATA',
      notes: '',
    });
    const s = await callClaude(ctx, { apiKey: 'k', fetchImpl });
    expect(s).toEqual({ company: 'Acme', workType: 'Remote', base: 'DATA' });
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.anthropic.com/v1/messages');
    const headers = init.headers as Record<string, string>;
    expect(headers['x-api-key']).toBe('k');
    expect(headers['anthropic-version']).toBeTruthy();
    expect(headers['anthropic-dangerous-direct-browser-access']).toBe('true');
  });

  it('explains a rejected key', async () => {
    await expect(
      callClaude(ctx, { apiKey: 'bad', fetchImpl: reply({}, { status: 401 }) }),
    ).rejects.toThrow(/rejected the API key/);
  });

  it('fails clearly on a cut-off answer', async () => {
    await expect(
      callClaude(ctx, { apiKey: 'k', fetchImpl: reply({}, { stop_reason: 'max_tokens' }) }),
    ).rejects.toThrow(/cut off/);
  });

  it('reads the answer after any thinking', async () => {
    const answer = JSON.stringify({ company: 'Acme' });
    const content = [
      { type: 'thinking', thinking: '', signature: 'x' },
      { type: 'text', text: answer },
    ];
    const fetchImpl = async () =>
      new Response(JSON.stringify({ content, stop_reason: 'end_turn' }), { status: 200 });
    expect(await callClaude(ctx, { apiKey: 'k', fetchImpl })).toEqual({ company: 'Acme' });
  });

  it.each([
    [402, /billing/],
    [404, /model “m”/],
    [429, /rate limit/],
    [500, /busy or down/],
    [529, /busy or down/],
    [400, /\(400\): nope/],
  ])('explains a %i', async (status, message) => {
    await expect(
      callClaude(ctx, { apiKey: 'k', model: 'm', fetchImpl: reply({}, { status }) }),
    ).rejects.toThrow(message);
  });

  it.each([
    ['refusal', /declined/],
    ['schema_enforcement_failed', /didn’t fit/],
  ])('drops an answer that stopped with %s', async (stop_reason, message) => {
    const fetchImpl = reply({ company: 'Acme' }, { stop_reason });
    await expect(callClaude(ctx, { apiKey: 'k', fetchImpl })).rejects.toThrow(message);
  });

  it('survives an answer that is empty, null or a web page', async () => {
    for (const body of ['', 'null', '<html>'])
      await expect(
        callClaude(ctx, { apiKey: 'k', fetchImpl: async () => new Response(body) }),
      ).rejects.toThrow(/valid JSON/);
  });

  it('says when Anthropic can’t be reached, and never shows the key', async () => {
    const fetchImpl = async () => Promise.reject(new TypeError('Failed to fetch'));
    await expect(callClaude(ctx, { apiKey: 'k', fetchImpl })).rejects.toThrow(/connection/);
    const sent = vi.fn();
    const bad = callClaude(ctx, { apiKey: 'sk-ant-“x”', fetchImpl: sent });
    await expect(bad).rejects.toThrow(/Paste it again/);
    await expect(bad).rejects.not.toThrow(/sk-ant/);
    expect(sent).not.toHaveBeenCalled();
  });

  it('gives up before Chrome stops the background worker at 30 s', async () => {
    expect(CLAUDE_TIMEOUT_MS).toBeLessThan(30_000);
    const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(AbortSignal.abort());
    const fetchImpl = async (_: unknown, init?: RequestInit) => {
      init!.signal!.throwIfAborted();
      return new Response('{}');
    };
    await expect(callClaude(ctx, { apiKey: 'k', fetchImpl })).rejects.toThrow(/too long/);
    expect(timeout).toHaveBeenCalledWith(CLAUDE_TIMEOUT_MS);
    timeout.mockRestore();
  });

  it('needs a key and page text before calling', async () => {
    const fetchImpl = reply({});
    await expect(callClaude(ctx, { apiKey: '', fetchImpl })).rejects.toThrow(/API key/);
    await expect(
      callClaude({ ...ctx, pageText: '  ' }, { apiKey: 'k', fetchImpl }),
    ).rejects.toThrow(/text/);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe('applySuggestion', () => {
  const o = { roleOptions: opts.roleOptions, cityOptions: opts.cityOptions };
  const s = {
    company: 'Acme',
    role: 'Associate Product Manager',
    city: 'El Segundo',
    workType: 'Hybrid',
    salary: 95000,
    base: 'PRODUCT',
    notes: 'Pay: $95k',
  };

  it('fills empty fields', () => {
    const initial = form({ base: 'SUPPORT' });
    const { values, filled } = applySuggestion(form({ base: 'SUPPORT' }), initial, s, o);
    expect(values).toMatchObject({
      company: 'Acme',
      roles: ['Associate Product Manager'],
      cities: ['El Segundo'],
      workType: 'Hybrid',
      salary: '$95,000',
      base: 'PRODUCT',
      notes: 'Pay: $95k',
    });
    expect(filled.sort()).toEqual(
      ['base', 'cities', 'company', 'notes', 'roles', 'salary', 'workType'].sort(),
    );
  });

  it('replaces notes prefilled from the page, but not notes the user edited', () => {
    const initial = form({ notes: 'Pay: $24–$28/hour' });
    expect(applySuggestion(initial, initial, s, o).values.notes).toBe('Pay: $95k');
    const edited = form({ notes: 'Pay: $24–$28/hour, referral from Sam' });
    const r = applySuggestion(edited, initial, s, o);
    expect(r.values.notes).toBe('Pay: $24–$28/hour, referral from Sam');
    expect(r.filled).not.toContain('notes');
  });

  it('never overwrites what the user typed', () => {
    const initial = form({ base: 'SUPPORT' });
    const typed = form({
      company: 'Acme Corp',
      roles: ['Product Support Specialist'],
      cities: ['Los Angeles'],
      workType: 'Remote ',
      salary: '$80,000',
      base: 'DATA',
      notes: 'mine',
    });
    const { values, filled } = applySuggestion(typed, initial, s, o);
    expect(values).toEqual(typed);
    expect(filled).toEqual([]);
  });

  it('swaps a new role for the matching existing option', () => {
    const v = form({ roles: ['APM'] });
    const { values, filled } = applySuggestion(v, v, { role: 'Associate Product Manager' }, o);
    expect(values.roles).toEqual(['Associate Product Manager']);
    expect(filled).toEqual(['roles']);
  });

  it('leaves fields that aren’t in the form alone', () => {
    const shown = { role: 'Position/Role', notes: 'Notes' };
    const { values, filled } = applySuggestion(form(), form(), s, { ...o, shown });
    expect(filled.sort()).toEqual(['company', 'notes', 'roles']);
    expect(values.salary).toBe('');
  });

  it('does not swap when Claude also returns a new role', () => {
    const v = form({ roles: ['APM'] });
    expect(applySuggestion(v, v, { role: 'Assoc PM' }, o).values.roles).toEqual(['APM']);
  });
});

describe('checkClaudeKey', () => {
  const reply = (status: number) =>
    vi.fn(async () => new Response('{}', { status })) as unknown as typeof fetch;

  it('lists models with the key (a free request) and passes when Anthropic accepts it', async () => {
    const f = reply(200);
    await expect(checkClaudeKey('sk-ant-x', f)).resolves.toBeUndefined();
    const [url, init] = (f as unknown as ReturnType<typeof vi.fn>).mock.calls[0]!;
    expect(String(url)).toBe('https://api.anthropic.com/v1/models?limit=1');
    expect((init as RequestInit).headers).toMatchObject({ 'x-api-key': 'sk-ant-x' });
  });

  it('explains a rejected key and other failures', async () => {
    await expect(checkClaudeKey('bad', reply(401))).rejects.toThrow('rejected the API key');
    await expect(checkClaudeKey('k', reply(500))).rejects.toThrow('Couldn’t check the key (500)');
    await expect(checkClaudeKey('', reply(200))).rejects.toThrow('Paste the key first');
  });
});
