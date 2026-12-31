import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { suggestNote, type NoteSource } from '@/lib/note-suggest';

/**
 * The notes, with a suggestion below while you type: Tab or a click adds it, Esc hides it. With
 * no suggestion Tab moves on as usual. Reaching the field with Tab offers nothing until you
 * type, so tabbing through the form never adds text.
 */
export function NotesField({
  notes,
  source,
  tall,
  placeholder,
  onChange,
}: {
  /** All the notes; a one-line tile edits the first line. */
  notes: string;
  source: NoteSource;
  tall: boolean;
  placeholder: string;
  /** The text of the control: all the notes when `tall`, else the first line. */
  onChange: (text: string) => void;
}) {
  const id = useId();
  const ref = useRef<HTMLTextAreaElement & HTMLInputElement>(null);
  /** Where the caret is; null while nothing should be offered. */
  const [caret, setCaret] = useState<number | null>(null);
  const suggestion = caret === null ? '' : suggestNote(notes, caret, source);
  // Shown with the word being typed, so it reads as words: "years of…", not "ears of…".
  const word = suggestion && notes.slice(0, caret ?? 0).match(/\S*$/)![0];
  const shown = (word + suggestion).trim();

  // Notes changed from elsewhere (the pay in Salary, Claude): the caret may have moved.
  useLayoutEffect(() => {
    const el = ref.current;
    if (el) setCaret((c) => (c === null || document.activeElement !== el ? null : place(el)));
  }, [notes]);

  const accept = () => {
    const el = ref.current;
    if (!el || !suggestion) return;
    el.focus();
    // Goes through the browser's own editing, so ⌘Z takes it back.
    document.execCommand('insertText', false, suggestion);
    el.scrollTop = el.scrollHeight;
  };

  const props = {
    ref,
    'aria-label': 'Notes',
    'aria-describedby': suggestion ? id : undefined,
    placeholder,
    onChange: (e: { currentTarget: HTMLTextAreaElement | HTMLInputElement }) => {
      onChange(e.currentTarget.value);
      setCaret(place(e.currentTarget));
    },
    onClick: (e: { currentTarget: HTMLTextAreaElement | HTMLInputElement }) =>
      setCaret(place(e.currentTarget)),
    // Arrow keys: follow the caret once something is on offer.
    onSelect: (e: { currentTarget: HTMLTextAreaElement | HTMLInputElement }) => {
      const at = place(e.currentTarget);
      setCaret((c) => (c === null ? null : at));
    },
    onBlur: () => setCaret(null),
    onKeyDown: (e: KeyboardEvent) => {
      if (!suggestion || e.nativeEvent.isComposing) return;
      if (e.key === 'Tab' && !e.shiftKey && !e.altKey && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        accept();
      } else if (e.key === 'Escape') {
        // Hides the suggestion, not the whole form.
        e.preventDefault();
        setCaret(null);
      }
    },
  };

  return (
    <>
      {tall ? (
        <textarea rows={3} value={notes} {...props} />
      ) : (
        <input value={notes.split('\n')[0]} {...props} />
      )}
      {suggestion && (
        <button
          type="button"
          className="note-suggestion"
          tabIndex={-1}
          aria-label={`Add “${shown}”`}
          onMouseDown={(e) => e.preventDefault()}
          onClick={accept}
        >
          <kbd>Tab</kbd>
          <span>{shown}</span>
        </button>
      )}
      <span id={id} className="sr-only" aria-live="polite">
        {suggestion && `Suggestion: ${shown}. Press Tab to add it.`}
      </span>
    </>
  );
}

/** The caret, or -1 (never the end of a line) while text is selected. */
function place(el: HTMLTextAreaElement | HTMLInputElement): number {
  return el.selectionStart === el.selectionEnd ? (el.selectionStart ?? -1) : -1;
}
