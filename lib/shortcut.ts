import { browser } from 'wxt/browser';

/**
 * Keyboard shortcut for the form. `_execute_action` is the browser's reserved command for
 * "click the toolbar icon": it opens the popup, or fires action.onClicked when the popup is
 * empty (split mode), so it needs no code of its own.
 *
 * Alt+J (J for job) is free in Chrome and Edge. On a Mac, Option+J types a character and
 * ⌘⇧J is Chrome's Downloads, so it is ⌃⇧J there. The browser drops a suggestion that another
 * extension already uses.
 */
export const SHORTCUT_COMMANDS = {
  _execute_action: { suggested_key: { default: 'Alt+J', mac: 'MacCtrl+Shift+J' } },
};

/** Where the browser lets the user change it (Edge turns chrome:// into edge://). */
const SHORTCUTS_PAGE = 'chrome://extensions/shortcuts';

/** Finishes "Change it …" on the options page. */
export const SHORTCUTS_PLACE = import.meta.env.FIREFOX
  ? 'in Firefox’s add-on shortcuts'
  : `at ${SHORTCUTS_PAGE}`;

/** Firefox doesn't let extensions open its settings pages by address; it has a call for this one. */
export async function openShortcutSettings(): Promise<void> {
  if (import.meta.env.FIREFOX) {
    const commands = browser.commands as { openShortcutSettings?: () => Promise<void> };
    await commands.openShortcutSettings?.();
  } else await browser.tabs.create({ url: SHORTCUTS_PAGE });
}

/** The form's current shortcut as the browser writes it, '' when none is assigned. */
export function formShortcut(commands: { name?: string; shortcut?: string }[]): string {
  return commands.find((c) => c.name === '_execute_action')?.shortcut ?? '';
}
