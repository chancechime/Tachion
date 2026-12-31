import { describe, expect, it } from 'vitest';
import { formShortcut, SHORTCUT_COMMANDS } from '@/lib/shortcut';

describe('formShortcut', () => {
  it('is the shortcut of the command that acts like the icon', () => {
    expect(
      formShortcut([
        { name: 'other', shortcut: 'Alt+K' },
        { name: '_execute_action', shortcut: '⌃⇧J' },
      ]),
    ).toBe('⌃⇧J');
  });

  it('is empty when nothing is assigned', () => {
    expect(formShortcut([{ name: '_execute_action', shortcut: '' }])).toBe('');
    expect(formShortcut([{ name: '_execute_action' }])).toBe('');
    expect(formShortcut([])).toBe('');
  });
});

describe('SHORTCUT_COMMANDS', () => {
  it('suggests a default and a separate Mac value for the icon’s own command', () => {
    const keys = SHORTCUT_COMMANDS._execute_action.suggested_key;
    expect(Object.keys(SHORTCUT_COMMANDS)).toEqual(['_execute_action']);
    expect(keys.default).toBe('Alt+J');
    expect(keys.mac).toBe('MacCtrl+Shift+J');
  });
});
