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
export const SHORTCUTS_PAGE = 'chrome://extensions/shortcuts';

/** The form's current shortcut as the browser writes it, '' when none is assigned. */
export function formShortcut(commands: { name?: string; shortcut?: string }[]): string {
  return commands.find((c) => c.name === '_execute_action')?.shortcut ?? '';
}
