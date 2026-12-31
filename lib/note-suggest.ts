/** What to offer while typing Notes. Pure: from the text, the caret and what the posting says. */

export interface NoteSource {
  /** "Pay: …", "Benefits: …" lines, read from the page or by Claude. Earlier ones win. */
  facts: string[];
  /** The posting's bullet points. */
  bullets: string[];
}

/** Characters needed before something is offered, by how loosely it matches. */
const MIN_LINE = 2;
const MIN_PART = 3;
const MIN_INSIDE = 4;

const labelOf = (line: string) =>
  line
    .match(/^\s*([^:]{2,20}):/)?.[1]!
    .trim()
    .toLowerCase();
const plain = (s: string) => s.toLowerCase();

/** The rest of `text` when it starts with what's typed and has more to say. */
function rest(text: string, typed: string): string {
  if (!plain(text).startsWith(plain(typed))) return '';
  const more = text.slice(typed.length);
  return /[\p{L}\p{N}]/u.test(more) ? more : '';
}

/** Like `rest`, from the start of any word of `text`. */
function restInside(text: string, typed: string): string {
  const all = plain(text);
  const find = plain(typed);
  for (let i = all.indexOf(find); i >= 0; i = all.indexOf(find, i + 1)) {
    if (i > 0 && /[\p{L}\p{N}]/u.test(all[i - 1]!)) continue;
    const more = rest(text.slice(i), typed);
    if (more) return more;
  }
  return '';
}

/**
 * Text to add at the caret, or '' for none. Only at the end of a line. On an empty line it's the
 * next fact the notes don't have; otherwise it finishes the line or the part after the last
 * comma or colon.
 */
export function suggestNote(notes: string, caret: number, { facts, bullets }: NoteSource): string {
  const start = caret ? notes.lastIndexOf('\n', caret - 1) + 1 : 0;
  const next = notes.indexOf('\n', caret);
  if (caret !== (next < 0 ? notes.length : next)) return '';
  const typed = notes.slice(start, caret).replace(/^\s*(?:[-•*]\s+)?/, '');
  const others = (notes.slice(0, start) + notes.slice(caret)).split('\n');
  const labels = new Set(others.map(labelOf).filter(Boolean));
  const has = (text: string) => plain(others.join('\n')).includes(plain(text));
  const open = facts.filter((f) => !has(f) && !labels.has(labelOf(f)));

  if (!typed) return open[0] ?? '';
  if (typed.trimEnd().length >= MIN_LINE)
    for (const f of open) {
      const more = rest(f, typed);
      if (more) return more;
    }

  const part = typed.slice((typed.match(/^.*[:;,]\s+/)?.[0] ?? '').length);
  const size = part.trimEnd().length;
  if (size < MIN_PART) return '';
  const values = open.map((f) => f.replace(/^[^:]{2,20}:\s*/, ''));
  const points = bullets.filter((b) => !has(b));
  for (const text of [...values, ...points]) {
    const more = rest(text, part);
    if (more) return more;
  }
  if (size >= MIN_INSIDE)
    for (const text of points) {
      const more = restInside(text, part);
      if (more) return more;
    }
  return '';
}

/** One list of facts from several notes, without repeats. */
export function factLines(...notes: (string | undefined)[]): string[] {
  const lines = notes.flatMap((n) => (n ?? '').split('\n').map((l) => l.trim()));
  return [...new Set(lines.filter(labelOf))];
}
