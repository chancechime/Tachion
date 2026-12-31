import type { AppliedView } from './applied';
import type { Area } from './visible';

/**
 * The "Applied?" card and "Logged · Undo" notice, drawn in the circle's shadow root.
 * It sits above the circle and steps aside while the panel is open.
 */

/** Same values as the tokens in entrypoints/form/form.css. */
export const APPLIED_COLORS = {
  light: {
    bg: '#ffffff',
    text: '#111111',
    muted: '#666666',
    accent: '#c94a0c',
    onAccent: '#ffffff',
    border: '#e3e3e3',
    error: '#b42318',
  },
  dark: {
    bg: '#000000',
    text: '#f2f2f2',
    muted: '#9a9a9a',
    accent: '#5b8cff',
    onAccent: '#000000',
    border: '#2a2a2a',
    error: '#f2877d',
  },
} as const;

export type CardAction = 'save' | 'form' | 'undo' | 'open' | 'dismiss';

interface CardContent {
  title: string;
  job: string;
  note?: string;
  error?: string;
  actions: { id: CardAction; label: string; primary?: boolean }[];
}

function shortDate(iso: string): string {
  const [y = 1970, m = 1, d = 1] = iso.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

/** Words and buttons for a view; null when nothing should show. */
export function cardContent(view: AppliedView): CardContent | null {
  if (view.kind === 'none') return null;
  const job = [view.role, view.company].filter(Boolean).join(' · ');
  const open = { id: 'open', label: 'Open in Notion' } as const;
  switch (view.kind) {
    case 'ask':
      return {
        title: 'Applied?',
        job,
        error: view.error,
        actions: [
          { id: 'save', label: 'Save', primary: true },
          { id: 'form', label: 'Edit first' },
        ],
      };
    case 'form':
      return {
        title: 'Applied?',
        job,
        note: view.reason,
        actions: [{ id: 'form', label: 'Open the form', primary: true }],
      };
    case 'already':
      return {
        title: 'Already logged',
        job,
        note: view.date ? `Logged on ${shortDate(view.date)}. Nothing was added.` : undefined,
        actions: [open],
      };
    case 'saved':
      return { title: 'Saved to Notion', job, actions: [open] };
    case 'logged':
      return {
        title: 'Logged',
        job,
        error: view.error,
        actions: [{ id: 'undo', label: 'Undo' }, open],
      };
    case 'undone':
      return { title: 'Removed from Notion', job, actions: [] };
  }
}

const vars = (c: Record<string, string>) =>
  Object.entries(c)
    .map(([k, v]) => `--${k}: ${v};`)
    .join(' ');

const CSS = `
.applied {
  ${vars(APPLIED_COLORS.light)}
  position: fixed; right: 20px; bottom: 20px; z-index: 2147483647;
  width: 300px; max-width: calc(100vw - 16px); padding: 14px;
  background: var(--bg); color: var(--text); border: 1px solid var(--border); border-radius: 12px;
  box-shadow: 0 10px 32px rgb(0 0 0 / 0.2);
  font: 13px/1.45 -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif; text-align: left;
}
.applied[hidden] { display: none; }
.applied h2 { margin: 0 28px 2px 0; font-size: 15px; font-weight: 650; }
.applied p { margin: 0; overflow-wrap: anywhere; }
.applied .applied-note { margin-top: 6px; color: var(--muted); }
.applied .applied-error { margin-top: 6px; color: var(--error); }
.applied .applied-actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px; }
.applied button {
  font: inherit; font-weight: 600; min-height: 32px; padding: 5px 12px; border-radius: 7px; cursor: pointer;
  background: transparent; color: var(--accent); border: 1px solid var(--accent);
}
.applied button.applied-primary { background: var(--accent); color: var(--onAccent); }
.applied button:hover { text-decoration: underline; }
.applied button:focus-visible, .applied:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.applied button[aria-disabled='true'] { cursor: default; text-decoration: none; }
.applied button.applied-close {
  position: absolute; top: 8px; right: 8px; width: 28px; min-height: 28px; padding: 0;
  border: 0; color: var(--muted); font-size: 18px; line-height: 1;
}
.applied-live { position: fixed; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
@media (prefers-color-scheme: dark) { .applied { ${vars(APPLIED_COLORS.dark)} box-shadow: 0 10px 32px rgb(0 0 0 / 0.6); } }
@media (prefers-reduced-motion: no-preference) {
  .applied { animation: applied-in 140ms ease-out; }
  @keyframes applied-in { from { opacity: 0; transform: translateY(8px); } }
}
`;

export interface AppliedCard {
  show(view: AppliedView): void;
  /** Waiting for Notion: buttons stop answering. */
  busy(on: boolean): void;
  layout(o: { bubble: boolean; panel: boolean }): void;
  /** Embedded form: the part of this frame that is on screen. */
  place(area: Area): void;
}

export function createAppliedCard(
  root: ShadowRoot,
  onAction: (action: CardAction) => void,
): AppliedCard {
  const style = document.createElement('style');
  style.textContent = CSS;
  const card = document.createElement('section');
  card.className = 'applied';
  card.setAttribute('aria-label', 'Tachion');
  card.tabIndex = -1;
  card.hidden = true;
  // Always present, so screen readers notice when its text changes.
  const live = document.createElement('div');
  live.className = 'applied-live';
  live.setAttribute('role', 'status');
  root.append(style, card, live);

  let open = false;
  let isBusy = false;
  let bubble = false;
  let panel = false;
  let area: Area | null = null;

  const position = () => {
    card.hidden = !open || panel;
    const lift = bubble ? 80 : 20; // clear of the 48px circle
    card.style.right = `${area ? Math.max(8, window.innerWidth - area.right + 20) : 20}px`;
    card.style.bottom = `${area ? Math.max(8, window.innerHeight - area.bottom + lift) : lift}px`;
  };

  // The page can reach into this root, so clicks it makes itself don't count.
  const act = (e: Event, action: CardAction) => {
    if (e.isTrusted && !isBusy) onAction(action);
  };
  const text = (tag: 'h2' | 'p', value: string, className = '') => {
    const el = document.createElement(tag);
    el.textContent = value;
    el.className = className;
    return el;
  };
  const button = (label: string, action: CardAction, className = '') => {
    const el = document.createElement('button');
    el.type = 'button';
    el.textContent = label;
    el.className = className;
    el.dataset.action = action;
    el.addEventListener('click', (e) => act(e, action));
    return el;
  };

  card.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') act(e, 'dismiss');
  });

  return {
    show: (view) => {
      const content = cardContent(view);
      const hadFocus = card.contains(root.activeElement);
      isBusy = false;
      open = content !== null;
      card.replaceChildren();
      if (content) {
        const close = button('×', 'dismiss', 'applied-close');
        close.setAttribute('aria-label', 'Close');
        card.append(text('h2', content.title), text('p', content.job));
        if (content.note) card.append(text('p', content.note, 'applied-note'));
        if (content.error) card.append(text('p', content.error, 'applied-error'));
        if (content.actions.length) {
          const row = document.createElement('div');
          row.className = 'applied-actions';
          for (const a of content.actions)
            row.append(button(a.label, a.id, a.primary ? 'applied-primary' : ''));
          card.append(row);
        }
        card.append(close);
      }
      live.textContent = content
        ? ['Tachion:', content.title, content.job, content.note, content.error]
            .filter(Boolean)
            .join(' ')
        : '';
      position();
      // Never takes focus from the page, but keeps it when a pressed button goes away.
      if (hadFocus && open) (card.querySelector('button') ?? card).focus();
    },
    busy: (on) => {
      isBusy = on;
      card.setAttribute('aria-busy', String(on));
      for (const b of card.querySelectorAll('button')) b.setAttribute('aria-disabled', String(on));
    },
    layout: (o) => {
      ({ bubble, panel } = o);
      position();
    },
    place: (a) => {
      area = a;
      position();
    },
  };
}
