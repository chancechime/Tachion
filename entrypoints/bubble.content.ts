import { browser } from 'wxt/browser';
import { watchApplied } from '@/lib/applied-watch';
import { extractFromDocument } from '@/lib/extract';
import { isEmbeddedPosting, isJobSiteOrigin, jobSiteFor, JOB_SITE_MATCHES } from '@/lib/sites';
import { BRAND, GLYPH_SVG } from '@/lib/brand';
import { getSettings } from '@/lib/storage';
import { watchVisibleArea, type Area } from '@/lib/visible';

/** The e2e build serves its fixture job pages from the mock server's origin. */
const E2E_BASE = (import.meta as { env?: Record<string, string | undefined> }).env?.WXT_NOTION_BASE;

/** Origin of the top-level page when this script runs in an iframe (Chrome only). */
function topOrigin(): string {
  const ancestors = location.ancestorOrigins;
  return ancestors?.length ? ancestors[ancestors.length - 1]! : '';
}

/**
 * On job sites: a small floating circle that opens the Tachion form in a panel
 * inside the page. Nothing is sent anywhere until the user opens the panel and saves.
 *
 * It also runs inside iframes, for company career pages that embed a posting from one of
 * these sites (e.g. Ashby or Greenhouse embeds). There the circle shows only on a single
 * posting and is placed in the part of the frame that is on screen.
 */
export default defineContentScript({
  matches: JOB_SITE_MATCHES,
  allFrames: true,
  runAt: 'document_idle',
  async main(ctx) {
    const framed = window.top !== window;
    // A job site framing its own pages already shows the circle at the top level.
    if (framed && isJobSiteOrigin(topOrigin())) return;

    const isJobPage = () => {
      if (E2E_BASE && location.href.startsWith(`${E2E_BASE}/job`)) return true;
      return framed ? isEmbeddedPosting(location.href) : Boolean(jobSiteFor(location.href));
    };

    // The form asks this script for the page's job details (falls back to on-demand injection).
    // The top frame answers tachion:extract / tachion:text (the background asks frame 0 only);
    // an embedded posting answers tachion:embedded, and stays silent otherwise.
    browser.runtime.onMessage.addListener((msg: unknown, _sender, sendResponse) => {
      const type = (msg as { type?: string })?.type;
      if (!framed && type === 'tachion:extract') {
        sendResponse(extractFromDocument(document, location.href));
      }
      if (!framed && type === 'tachion:text') {
        sendResponse(document.body?.innerText ?? '');
      }
      if (framed && type === 'tachion:embedded' && isJobPage()) {
        sendResponse({
          url: location.href,
          job: extractFromDocument(document, location.href),
          text: document.body?.innerText ?? '',
        });
      }
    });

    let enabled = (await getSettings()).showBubble;
    const ui = createUi();
    let dismissedHref = '';
    let loggedHref = '';
    // Inside an embed: the on-screen part of this frame (null when scrolled out of view).
    let area: Area | null = null;

    const applied = watchApplied(ctx, ui.root, {
      openForm: () => ui.onOpen(),
      logged: (done) => {
        loggedHref = done ? location.href : '';
        update();
      },
    });

    const update = () => {
      const show =
        enabled && isJobPage() && dismissedHref !== location.href && (!framed || area !== null);
      ui.setBubbleVisible(show && !ui.panelOpen());
      applied.layout({ bubble: show, panel: ui.panelOpen() });
      ui.setLogged(loggedHref === location.href);
    };

    ui.onOpen = () => {
      ui.openPanel(browser.runtime.getURL('/form.html?mode=panel' as '/form.html'));
      update();
    };
    ui.onDismiss = () => {
      dismissedHref = location.href;
      update();
    };
    ui.onPanelClosed = update;

    window.addEventListener('message', (e) => {
      if (!ui.isPanelWindow(e.source)) return;
      const kind = (e.data as { tachion?: string } | null)?.tachion;
      if (kind === 'close') ui.closePanel();
      if (kind === 'saved') {
        applied.formSaved();
        loggedHref = location.href;
        update();
      }
    });

    browser.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local' || !changes.settings) return;
      enabled =
        (changes.settings.newValue as { showBubble?: boolean } | undefined)?.showBubble ?? true;
      update();
    });

    // LinkedIn, Workday and others navigate without reloading the page.
    ctx.addEventListener(window, 'wxt:locationchange', update);
    if (framed) {
      const stop = watchVisibleArea(ui.root, (a) => {
        area = a;
        ui.place(a);
        if (a) applied.place(a);
        update();
      });
      ctx.onInvalidated(stop);
    }
    update();
  },
});

interface Ui {
  root: ShadowRoot;
  /** Embedded mode: keep the circle and panel inside the visible part of the frame. */
  place(area: Area | null): void;
  setBubbleVisible(v: boolean): void;
  setLogged(v: boolean): void;
  openPanel(src: string): void;
  closePanel(): void;
  panelOpen(): boolean;
  isPanelWindow(source: MessageEventSource | null): boolean;
  onOpen: () => void;
  onDismiss: () => void;
  onPanelClosed: () => void;
}

const LOGO = GLYPH_SVG;
const CHECK = `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

const CSS = `
:host { all: initial; }
* { box-sizing: border-box; }
.wrap { position: fixed; right: 20px; bottom: 20px; z-index: 2147483647; font: 13px/1.3 -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif; }
.bubble {
  width: 48px; height: 48px; border-radius: 50%; border: 0; cursor: pointer;
  display: grid; place-items: center; color: #fff; background: ${BRAND.blue};
  box-shadow: 0 4px 14px rgb(0 0 0 / 0.25), 0 0 0 1px rgb(255 255 255 / 0.15) inset;
  transition: transform 120ms ease, box-shadow 120ms ease, background 120ms ease;
}
.bubble:hover { transform: scale(1.06); box-shadow: 0 6px 18px rgb(0 0 0 / 0.3); }
.bubble:focus-visible { outline: 3px solid #9db4f2; outline-offset: 2px; }
.bubble.logged { background: #1d7a46; }
.dismiss {
  position: absolute; top: -6px; right: -6px; width: 20px; height: 20px; border-radius: 50%;
  border: 0; cursor: pointer; display: grid; place-items: center; font-size: 13px; line-height: 1;
  background: #1f1f1d; color: #fff; opacity: 0; transition: opacity 120ms ease;
}
.wrap:hover .dismiss, .dismiss:focus-visible { opacity: 1; }
.hidden { display: none !important; }
.panel {
  position: fixed; right: 20px; bottom: 20px; z-index: 2147483647;
  width: 400px; height: min(660px, calc(100vh - 40px));
  border-radius: 14px; overflow: hidden; background: #ffffff;
  box-shadow: 0 14px 44px rgb(0 0 0 / 0.22), 0 0 0 1px rgb(0 0 0 / 0.08);
  animation: rise 140ms ease-out;
}
.panel iframe { width: 100%; height: 100%; border: 0; display: block; color-scheme: normal; }
@keyframes rise { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
@media (prefers-color-scheme: dark) { .panel { background: #000000; box-shadow: 0 14px 44px rgb(0 0 0 / 0.6), 0 0 0 1px rgb(255 255 255 / 0.14); } }
@media (prefers-reduced-motion: reduce) { .panel { animation: none; } .bubble { transition: none; } }
@media (max-width: 460px) { .panel { right: 8px; left: 8px; width: auto; } }
`;

function createUi(): Ui {
  const host = document.createElement('tachion-root');
  const shadow = host.attachShadow({ mode: 'open' });
  shadow.innerHTML = `<style>${CSS}</style>
    <div class="wrap hidden">
      <button class="bubble" type="button" title="Quick note this application to Notion" aria-label="Quick note this application to Notion">${LOGO}</button>
      <button class="dismiss" type="button" title="Hide on this page" aria-label="Hide Tachion on this page">×</button>
    </div>`;
  document.documentElement.append(host);

  const wrap = shadow.querySelector<HTMLDivElement>('.wrap')!;
  const bubble = shadow.querySelector<HTMLButtonElement>('.bubble')!;
  const dismiss = shadow.querySelector<HTMLButtonElement>('.dismiss')!;
  let panel: HTMLDivElement | null = null;
  let frame: HTMLIFrameElement | null = null;
  let placed: Area | null = null;

  const placePanel = () => {
    if (!panel || !placed) return;
    const a = placed;
    const width = Math.min(400, a.right - a.left - 16);
    const height = Math.min(660, Math.max(320, a.bottom - a.top - 40));
    panel.style.width = `${width}px`;
    panel.style.height = `${height}px`;
    panel.style.left = `${Math.max(a.left + 8, a.right - 20 - width)}px`;
    panel.style.top = `${Math.max(a.top + 8, a.bottom - 20 - height)}px`;
    panel.style.right = 'auto';
    panel.style.bottom = 'auto';
  };

  const ui: Ui = {
    root: shadow,
    place: (a) => {
      if (!a) return; // keep the last spot; the bubble is hidden by update()
      placed = a;
      wrap.style.left = `${a.right - 68}px`;
      wrap.style.top = `${a.bottom - 68}px`;
      wrap.style.right = 'auto';
      wrap.style.bottom = 'auto';
      placePanel();
    },
    setBubbleVisible: (v) => wrap.classList.toggle('hidden', !v),
    setLogged: (v) => {
      bubble.classList.toggle('logged', v);
      bubble.innerHTML = v ? CHECK : LOGO;
      bubble.title = v ? 'Logged · open Tachion again' : 'Quick note this application to Notion';
    },
    openPanel: (src) => {
      if (panel) return;
      panel = document.createElement('div');
      panel.className = 'panel';
      frame = document.createElement('iframe');
      frame.src = src;
      frame.title = 'Tachion';
      frame.allow = '';
      panel.append(frame);
      shadow.append(panel);
      placePanel();
      frame.addEventListener('load', () => frame?.focus(), { once: true });
    },
    closePanel: () => {
      panel?.remove();
      panel = null;
      frame = null;
      ui.onPanelClosed();
      bubble.focus();
    },
    panelOpen: () => panel !== null,
    isPanelWindow: (source) => frame !== null && source === frame.contentWindow,
    onOpen: () => {},
    onDismiss: () => {},
    onPanelClosed: () => {},
  };

  bubble.addEventListener('click', () => ui.onOpen());
  dismiss.addEventListener('click', (e) => {
    e.stopPropagation();
    ui.onDismiss();
  });
  return ui;
}
