import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppliedView } from '@/lib/applied';
import { APPLIED_COLORS, cardContent, createAppliedCard } from '@/lib/applied-ui';

function contrast(a: string, b: string): number {
  const lum = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    }) as [number, number, number];
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

describe('colors', () => {
  it.each(Object.entries(APPLIED_COLORS))('%s text is at least 4.5:1', (_name, c) => {
    for (const color of [c.text, c.muted, c.accent, c.error])
      expect(contrast(color, c.bg)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(c.onAccent, c.accent)).toBeGreaterThanOrEqual(4.5);
  });
});

const job = { company: 'Acme', role: 'Analyst' };

describe('cardContent', () => {
  const actions = (v: AppliedView) => cardContent(v)?.actions.map((a) => a.id);
  it('has the right buttons for each view', () => {
    expect(cardContent({ kind: 'none' })).toBeNull();
    expect(actions({ kind: 'ask', ...job })).toEqual(['save', 'form']);
    expect(actions({ kind: 'form', ...job, reason: 'x' })).toEqual(['form']);
    expect(actions({ kind: 'already', ...job })).toEqual(['open']);
    expect(actions({ kind: 'saved', ...job })).toEqual(['open']);
    expect(actions({ kind: 'logged', ...job })).toEqual(['undo', 'open']);
    expect(actions({ kind: 'undone', ...job })).toEqual([]);
  });

  it('names the job, and copes when parts are missing', () => {
    expect(cardContent({ kind: 'ask', ...job })?.job).toBe('Analyst · Acme');
    expect(cardContent({ kind: 'form', company: '', role: 'Analyst', reason: 'x' })?.job).toBe(
      'Analyst',
    );
    expect(cardContent({ kind: 'already', ...job, date: '2026-12-16' })?.note).toContain('16');
  });
});

describe('createAppliedCard', () => {
  let root: ShadowRoot;
  const onAction = vi.fn();
  const click = (el: Element, trusted: boolean) => {
    const e = new MouseEvent('click', { bubbles: true });
    Object.defineProperty(e, 'isTrusted', { value: trusted });
    el.dispatchEvent(e);
  };
  beforeEach(() => {
    onAction.mockReset();
    const host = document.createElement('div');
    document.body.replaceChildren(host);
    root = host.attachShadow({ mode: 'open' });
  });

  it('ignores clicks made by the page and accepts the user’s', () => {
    const card = createAppliedCard(root, onAction);
    card.show({ kind: 'ask', ...job });
    const save = root.querySelector('[data-action="save"]')!;
    click(save, false);
    (save as HTMLButtonElement).click();
    expect(onAction).not.toHaveBeenCalled();
    click(save, true);
    expect(onAction).toHaveBeenCalledExactlyOnceWith('save');
  });

  it('writes page text as text, never as markup', () => {
    const card = createAppliedCard(root, onAction);
    card.show({ kind: 'ask', company: '<img src=x>', role: 'Analyst' });
    expect(root.querySelector('img')).toBeNull();
    expect(root.querySelector('.applied')!.textContent).toContain('<img src=x>');
  });

  it('announces changes and hides while the panel is open', () => {
    const card = createAppliedCard(root, onAction);
    const live = root.querySelector('[role="status"]')!;
    expect(live.textContent).toBe('');
    card.show({ kind: 'ask', ...job });
    expect(live.textContent).toContain('Analyst · Acme');
    const el = root.querySelector<HTMLElement>('.applied')!;
    expect(el.hidden).toBe(false);
    card.layout({ bubble: true, panel: true });
    expect(el.hidden).toBe(true);
    card.layout({ bubble: true, panel: false });
    expect(el.hidden).toBe(false);
    card.show({ kind: 'none' });
    expect(el.hidden).toBe(true);
  });
});
