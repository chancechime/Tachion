import type { ContentScriptContext } from 'wxt/utils/content-script-context';
import { appliedPageOf, isConfirmed, type AppliedView } from './applied';
import { createAppliedCard, type AppliedCard } from './applied-ui';
import { extractFromDocument } from './extract';
import { send } from './messages';

/** How long a posting may keep changing after it opens (single-page sites draw it late). */
const SETTLE_MS = 3000;
const CHECK_MS = 400;

export interface AppliedWatch extends Pick<AppliedCard, 'layout' | 'place'> {
  /** The form in the panel saved this posting, so there is nothing left to ask. */
  formSaved(): void;
}

/**
 * Page side of "Notice when you've applied" (lib/applied.ts has the rules): remembers the
 * posting being read, reports a confirmation once, and shows what the background answers.
 */
export function watchApplied(
  ctx: ContentScriptContext,
  root: ShadowRoot,
  on: { openForm(): void; logged(done: boolean): void },
): AppliedWatch {
  /** Set when the script loaded on a confirmation reached with Back: an old one, not a new one. */
  const oldConfirmation =
    appliedPageOf(location.href)?.stage === 'confirmation' &&
    (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined)
      ?.type === 'back_forward'
      ? location.href
      : '';
  let first = true;
  let key = '';
  let since = 0;
  let settled = false;
  let reported = false;
  let lastRead = '';
  /** What the previous posting said: the same text under a new address is a page not redrawn yet. */
  let stale = '';
  let view: AppliedView = { kind: 'none' };

  const card = createAppliedCard(root, (action) => void act(action));
  const show = (next: AppliedView) => {
    view = next;
    card.show(next);
    if (next.kind === 'saved' || next.kind === 'logged') on.logged(true);
    if (next.kind === 'undone') on.logged(false);
  };

  const act = async (action: 'save' | 'form' | 'undo' | 'open' | 'dismiss') => {
    const href = location.href;
    const before = view;
    if (action === 'form') return on.openForm();
    if (action === 'open') return void send({ type: 'appliedOpen', href }).catch(() => {});
    if (action === 'dismiss') {
      show({ kind: 'none' });
      return void send({ type: 'appliedDismiss', href }).catch(() => {});
    }
    card.busy(true);
    const next = await (
      action === 'save' ? send({ type: 'appliedSave', href }) : send({ type: 'appliedUndo', href })
    ).catch((err: Error): AppliedView =>
      before.kind === 'ask' || before.kind === 'logged'
        ? { ...before, error: err.message }
        : before,
    );
    if (view === before) show(next);
  };

  const report = async (forKey: string) => {
    const back = location.href === oldConfirmation;
    const next = await send({ type: 'appliedDetected', href: location.href, back }).catch(
      (): AppliedView => ({ kind: 'none' }),
    );
    if (forKey === key) show(next);
  };

  const remember = () => {
    const job = extractFromDocument(document, location.href);
    const read = JSON.stringify(job);
    const age = performance.now() - since;
    if (read === stale && age < SETTLE_MS) return;
    settled = age >= SETTLE_MS && Boolean(job.company && job.role);
    if (read === lastRead) return;
    lastRead = read;
    void send({ type: 'appliedVisit', href: location.href, job }).catch(() => {});
  };

  const check = () => {
    const page = appliedPageOf(location.href);
    if ((page?.key ?? '') !== key) {
      if (view.kind !== 'none') show({ kind: 'none' });
      stale = lastRead;
      since = first ? 0 : performance.now();
      key = page?.key ?? '';
      settled = false;
      reported = false;
      if (page) ctx.setTimeout(check, SETTLE_MS + 100);
    }
    first = false;
    if (!page || reported) return;
    if (isConfirmed(page, document)) {
      reported = true;
      void report(key);
    } else if (page.stage !== 'confirmation' && !settled) remember();
  };

  let pending = false;
  const observer = new MutationObserver(() => {
    if (pending || !key || reported) return;
    pending = true;
    ctx.setTimeout(() => {
      pending = false;
      check();
    }, CHECK_MS);
  });
  observer.observe(document.documentElement, { childList: true, subtree: true });
  ctx.onInvalidated(() => observer.disconnect());
  ctx.addEventListener(window, 'wxt:locationchange', check);
  check();

  return {
    layout: card.layout,
    place: card.place,
    formSaved: () => {
      if (view.kind === 'ask' || view.kind === 'form') void act('dismiss');
    },
  };
}
