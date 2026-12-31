# Tile layout: resize and arrange the form on the form itself

Status: draft, waiting for approval. Mockup: "A. Live previews" on the Tachion tile size picker canvas.

**Intent.** Let people shape the form around their own tracker, the way Apple widgets work: move a field, change its size, and choose the Notion column it writes to, without leaving the form.

**Goals.**

- Each field is a tile in one of three sizes: Half, Full row, Tall.
- An edit mode on the form: drag to move, pick a size, change the column, hide or add a field.
- The size picker shows three mini previews of the selected tile with the current posting's values. No S, M, L.
- Each database keeps its own layout.

**Non-goals.** Free placement or empty gaps in the finished form, more than two columns, custom field types, layouts shared between databases, reordering anything in Notion.

**Anti-goals.** Existing users' forms rearranging themselves after the update. Losing typed values while editing the layout. A dropdown cut off by its tile.

## Approaches

- A. Live previews: three mini tiles with real content. Shows what each size displays before you pick. Uses the most space, but only in edit mode. **Picked.**
- B. Shape buttons: small layout icons. Compact, but doesn't show what a size displays.
- C. Paint the squares: a 2x2 pad with hover preview. No hover on touch, and harder to discover.

## What people see

- **Edit layout** is a quiet button after the last tile, so the header gets no more crowded.
- In edit mode, tiles can't be typed in, the footer's Cancel and Save are replaced by the picker panel, and the header shows **Done**.
- Tapping a tile selects it. The panel shows "How should Salary look?", the three previews, the Notion column, and **Hide**. Hidden fields are listed as buttons that add them back. **Reset** returns this database to the default layout.
- Dragging a tile moves it. Dragging its corner resizes it live, snapping between sizes.
- Keyboard: arrows move the selected tile, 1, 2 and 3 set its size, Esc leaves edit mode without closing the form.
- Company stays pinned as the title.

## Rules

- Changes save as they're made, so the popup closing on blur loses nothing. Reset is the only undo.
- A Half tile without a neighbor shows its true size and a dashed space in edit mode, and fills the row after Done, as today.
- Default sizes copy today's form: Role, Work type, City and Tier are Full row; Notes is Tall; the rest are Half.
- Moving or resizing never touches Notion. Changing the column changes where the next save writes.
- Only columns of a type the field accepts are offered. Two fields can't share a column, except Work type and City.

## What each size shows

| Field                  | Half       | Full row                     | Tall                                  |
| ---------------------- | ---------- | ---------------------------- | ------------------------------------- |
| Role                   | Value      | Value                        | Value and the 3 closest saved roles   |
| Work type, Tier, Stage | Dropdown   | Buttons (dropdown if over 4) | All options as buttons                |
| Source, Resume version | Dropdown   | Dropdown                     | All options as buttons                |
| City                   | Value      | Value                        | Value and the 3 closest saved cities  |
| Salary                 | Amount     | Amount and pay range         | Amount, pay range, benefits, schedule |
| Dates                  | Date       | Date and weekday             | Date with quick picks                 |
| Website, Contact       | Value      | Value                        | Value                                 |
| Notes                  | First line | First line                   | Full text                             |

Website and Contact have nothing more to show, so they offer only Half and Full row.

**Salary range.** The form holds one number, the low end. The range, benefits and schedule come from the Pay, Benefits and Schedule lines already in Notes, and are display only. With no such line, the tile shows the amount alone. The range bar in the mockup is dropped: the data has no scale to draw it against.

## Technical notes

- `TrackerDb` gains `sizes: Partial<Record<FieldKey, 'half' | 'full' | 'tall'>>`. A missing key means the default, so stored settings need no migration.
- `fullRowFields` takes sizes instead of reading `wide` directly. The options page keeps its list editor; both edit the same settings.
- Tile rows have a minimum height, not a fixed one, and tiles don't clip, because role and city lists open over the tiles below.
- Reuse the reorder helpers in `lib/sortable.ts`. No new libraries. Color tokens stay in `form.css`.
- AI-filled fields get a small sparkle with a text label for screen readers, replacing the orange border.

## Tests

- Unit: default sizes match today's layout, lone Half tiles, unknown sizes ignored, Pay line parsing.
- End to end: resize, move and change a column, reopen the form, the layout is kept; typed values survive edit mode; the save goes to the new column.
- Manual: popup, split and in-page panel, light and dark, keyboard only.

**Left to the builder.** Animation timing, exact copy, spacing.
