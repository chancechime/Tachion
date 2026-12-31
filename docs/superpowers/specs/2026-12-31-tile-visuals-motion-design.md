# Tachion tile visuals and motion: mini PRD

Status: approved 2026-12-31. Copy of the PRD at https://claude.ai/artifact/VaxmfNhet9d3gPzzxf7qND (private to Chance).

## Problem

Tiles work, but they all look the same: a gray box, a small label and a line of text. Making one bigger adds more text, not a better view.

This comes from running the 0.2 build of Dec 31, 2026 at popup size, 400 by 600 pixels.

| What you see now                                     | Why it falls flat                                         |
| ---------------------------------------------------- | --------------------------------------------------------- |
| Every value is the same size and weight              | Nothing stands out, so you read every tile                |
| Salary at Tall is four lines of text                 | You can’t see at a glance where the pay sits              |
| Stage is a dropdown or plain buttons                 | It doesn’t show progress from Applied to Offer            |
| Follow-up is a typed date                            | You can’t tell how soon it is                             |
| Notion’s option colors are missing                   | The form doesn’t feel tied to your tracker                |
| The size picker cuts off values, such as “\$70,00…”  | The preview hides the thing you’re choosing               |
| Only position changes are animated, for 0.18 seconds | Resizing, adding, hiding and entering edit mode just snap |

**Evidence:** one user’s feedback, that it “feels bare bones”, plus this review. No one else has tried it yet.

## Goals

Each tile should answer its question at a glance, and every change should show where things went. All targets are proposals.

| Goal                 | Measure                                                                     | Target                                    |
| -------------------- | --------------------------------------------------------------------------- | ----------------------------------------- |
| Glanceable           | People name the stage, pay range and follow-up timing after a 5-second look | 4 of 5 people get all three               |
| Size means something | People can say what Tall adds before choosing it                            | 4 of 5 people                             |
| Motion helps         | After a move or resize, people point to where the tile went                 | 5 of 5 people                             |
| Still fast           | Time from opening the form to typing                                        | No slower than 0.2 today                  |
| Smooth               | Animation frames that recalculate page layout                               | 0, apart from the first frame of a resize |

## Out of scope

- New fields, new sizes or free placement

- Company or job site logos, which would need outside requests

- Looping, wiggling or decorative motion

- Sound

- A theme or color setting

## Tile visuals

Every field gets one small picture that answers its question. Half shows the value, Full row adds the picture, and Tall adds detail or quick picks.

You can try most of these in the [Tachion motion lab](https://claude.ai/artifact/KDUAe2v4PV8SEmYr5D4xC1), a working mockup with sample data.

| Field                  | Question it answers     | Half                      | Full row                                 | Tall                                                  |
| ---------------------- | ----------------------- | ------------------------- | ---------------------------------------- | ----------------------------------------------------- |
| Salary                 | Where does the pay sit? | \$95,000                  | Range and pay bar                        | Large range, pay bar, benefits and schedule chips     |
| Stage                  | How far along am I?     | Dot and name              | Track with the current step filled       | Track, then every stage as a button                   |
| Follow-up              | How soon?               | In 7 days                 | In 7 days, with the date                 | 14-day strip with a marker, and 3, 7 and 14 day picks |
| Date applied           | How long ago?           | Today                     | Today, with the date                     | Today and Yesterday picks                             |
| Tier                   | How much do I want it?  | Three bars and name       | Bars beside all options                  | Each option with its own bars                         |
| Role                   | Is it one I’ve saved?   | Name                      | Name, marked “new” if it isn’t in Notion | Name and 3 closest saved roles                        |
| Work type              | Where do I work?        | Icon and name             | Three icon buttons                       | Three icon buttons with City beside them              |
| City                   | Which city?             | Name                      | Name, marked “new” if needed             | Name and 3 closest saved cities                       |
| Source, Resume version | Which one?              | Notion color dot and name | Dot, name and dropdown                   | All options with their dots                           |
| Notes                  | What matters here?      | First line                | First line and a line count              | Chips for pay, benefits and schedule, then the text   |
| Website, Contact       | Who and where?          | Icon and text             | Icon and text                            | Not offered                                           |

### Pay bar rules

- The bar runs from \$0 to the next \$50,000 above the top of the range, and never less than \$150,000. Both ends are labeled.

- The filled part is the range from the Pay line in Notes. One yearly amount shows as a dot.

- Hourly pay, other currencies or no Pay line means no bar. The tile shows the text it has.

- The saved amount stays editable and still holds the low end only.

### Stage track rules

- Up to 5 stages appear in Notion’s order, each as a step you can press.

- With more than 5, the track shows Notion’s three status groups and names the current stage.

- Rejected isn’t a step. When it’s the current stage, the track turns gray and says Rejected.

## Look

Three text sizes, one icon per field and one accent color give tiles a clear order without adding clutter.

| Part            | Spec                                                                                             |
| --------------- | ------------------------------------------------------------------------------------------------ |
| Label           | 12 px, gray, with a 14 px line icon before it                                                    |
| Value           | 16 px, semibold                                                                                  |
| Large value     | 26 px, semibold, only at Tall for Salary and Follow-up                                           |
| Supporting text | 12 px; nothing in the form goes below 11 px                                                      |
| Corners         | 14 px on tiles, 8 px on chips                                                                    |
| Accent          | Orange in light, blue in dark, only for the current value, the selected tile and the main button |
| Notion colors   | 9 px dots beside option names, using the color set in Notion                                     |
| Money           | No cents when they’re zero, and never cut off                                                    |

### States

| State                    | Tile looks like                                          |
| ------------------------ | -------------------------------------------------------- |
| Rest                     | Gray fill, no border                                     |
| Hover                    | Fill darkens slightly                                    |
| Typing                   | 2 px accent outline                                      |
| Empty                    | Label, icon and “Add salary”, with no empty bar or track |
| AI filled                | Sparkle beside the label until you edit the value        |
| Selected in edit mode    | 2 px accent ring                                         |
| Being dragged            | Shadow and 103% size                                     |
| Column missing in Notion | Warning icon and “Column is gone”, with a link to fix it |

Every color signal also has a word, a position or a shape, so nothing depends on color alone.

## Edit mode

Edit mode has four states, and only one drag can run at a time.

```
Filling the form  -- Edit layout -->  Arranging  -- drag 4 px -->    Moving a tile
                  <-- Done or Esc --             -- pull corner -->  Sizing a tile
                                                 <-- release saves, Esc cancels --
```

- **Reset** acts right away and offers **Undo** for 5 seconds. It doesn’t ask for confirmation.

- **Hide** uses the same Undo.

- Every drag has a button and keyboard equivalent: arrows move, 1 to 3 resize.

- Pressing or dragging during an animation takes over from it. Input is never blocked.

## Animation guide

Motion explains what changed, then gets out of the way. Every one of these can be played at real speed, half speed or slow in the [motion lab](https://claude.ai/artifact/KDUAe2v4PV8SEmYr5D4xC1).

### Principles

1.  **Follow the hand.** A dragged tile tracks the pointer exactly, with no smoothing.

2.  **Move one thing at a time.** The tile you touched leads, and the others follow.

3.  **Leave faster than you arrive.** Exits run about 20% shorter than entrances.

4.  **Less with repetition.** The form opens many times a day, so opening it isn’t animated.

5.  **No loops.** Nothing wiggles, pulses or shimmers while you work.

### Shared values

| Token          | Value                                                                   | Used for                             |
| -------------- | ----------------------------------------------------------------------- | ------------------------------------ |
| --motion-press | 100 ms                                                                  | Button press                         |
| --motion-fast  | 120 ms                                                                  | Fades, rings, handles, hiding        |
| --motion-base  | 220 ms                                                                  | Anything that changes place or size  |
| --motion-panel | 240 ms in, 190 ms out                                                   | Layout panel                         |
| --motion-draw  | 300 ms                                                                  | Pay bar’s first draw                 |
| --ease-out     | cubic-bezier(.23, 1, .32, 1)                                            | Entering, leaving, making room       |
| --ease-move    | cubic-bezier(.77, 0, .175, 1)                                           | Markers and lines already on screen  |
| --ease-settle  | linear(0, .32 10%, .74 25%, .97 40%, 1.025 52%, 1.02 64%, 1.004 82%, 1) | Drops and small pops; 2.5% overshoot |

### Edit mode

| Motion | Starts when               | What moves                                                                                 | Timing                               |
| ------ | ------------------------- | ------------------------------------------------------------------------------------------ | ------------------------------------ |
| Enter  | Edit layout is pressed    | Tiles scale 97% to 100%, 20 ms apart, capped at 120 ms; handles fade in; panel rises 40 px | 220 ms tiles, 240 ms panel, ease-out |
| Leave  | Done or Esc               | Panel drops 40 px and fades, then tiles close gaps                                         | 190 ms, then 220 ms                  |
| Select | A tile is pressed         | Ring fades in; size previews cross-fade                                                    | 120 ms                               |
| Hide   | Hide is pressed           | Tile fades and shrinks to 95%, then neighbors close up                                     | 120 ms, then 220 ms                  |
| Add    | A hidden field is pressed | Neighbors make room; tile fades in from 95%                                                | 200 ms, neighbors 220 ms             |
| Reset  | Reset is pressed          | All tiles travel to their places together                                                  | 220 ms, ease-out                     |

### Moving

| Motion    | Starts when                               | What moves                                               | Timing                             |
| --------- | ----------------------------------------- | -------------------------------------------------------- | ---------------------------------- |
| Pick up   | Pointer moves 4 px                        | Tile grows to 103%; shadow layer fades in                | 150 ms, ease-out                   |
| Follow    | Pointer moves                             | Tile position                                            | Instant, 1 to 1                    |
| Make room | Pointer passes the middle of another tile | Other tiles slide to new places                          | 220 ms, ease-out                   |
| Drop      | Pointer is released                       | Tile slides into place and returns to 100%; shadow fades | 240 ms, ease-settle; shadow 200 ms |
| Cancel    | Esc during a drag                         | Tile returns to where it started                         | 220 ms, ease-out                   |

### Sizing

| Motion          | Starts when                                     | What moves                                       | Timing                                      |
| --------------- | ----------------------------------------------- | ------------------------------------------------ | ------------------------------------------- |
| Change size     | Corner passes a snap point, or a size is picked | Background and ring stretch; contents cross-fade | 220 ms; contents 160 ms after a 50 ms delay |
| Neighbors       | Same moment                                     | Other tiles slide                                | 220 ms, ease-out                            |
| Past the limit  | Corner is pulled beyond the largest size        | Corner mark gives 7 px, then returns             | 360 ms in all, ease-out                     |
| Pay bar appears | Tile grows from Half                            | Bar stretches from its left end                  | 260 ms after a 60 ms delay                  |

### Values

| Motion                  | Starts when                          | What moves                                              | Timing                                           |
| ----------------------- | ------------------------------------ | ------------------------------------------------------- | ------------------------------------------------ |
| Pay bar draws           | Pay is first known, once per posting | Filled part grows from its left end                     | 300 ms, ease-out                                 |
| Stage moves             | A stage is picked                    | Line fills, then the new step pops from 80%             | 200 ms ease-move; 200 ms ease-settle after 90 ms |
| Follow-up moves         | A date is picked                     | Marker slides along the strip; text cross-fades         | 220 ms ease-move; text 120 ms                    |
| Tier changes            | A tier is picked                     | Bars fade in one after another                          | 120 ms each, 30 ms apart                         |
| AI fills                | An answer arrives                    | Values fade in 30 ms apart; sparkle grows from 80% once | 150 ms; sparkle 200 ms                           |
| Saved, first of the day | Notion confirms                      | Ring draws, then the check, then the text rises 6 px    | 420 ms in all                                    |
| Saved, later ones       | Notion confirms                      | Finished check fades in                                 | 120 ms                                           |

The full Saved animation also plays on the 5th and 10th save, matching the messages Tachion already shows.

### What never animates

Typing, opening dropdowns, scrolling, switching trackers, opening the form and keyboard moves held down on repeat.

### Reduced motion

When the device asks for less motion, nothing slides, grows or draws. Fades stay, at 120 ms or less. Tiles and markers jump to their final place, and a dragged tile still follows the pointer.

### Notes for the build

- Use CSS transitions for rings, fades and presses. Keep the existing small script for tiles that change place, since CSS can’t track reordering. No animation library.

- Animate only position, scale and opacity. Shadows are a separate layer that fades.

- Stretching the background bends its corners slightly for 220 ms. That’s accepted, because the alternative recalculates layout on every frame.

- Today’s reorder slide goes from 180 ms to 220 ms, so every place change shares one value.

## Requirements

### Must have

| ID   | Requirement                               | Accepted when                                                                   |
| ---- | ----------------------------------------- | ------------------------------------------------------------------------------- |
| V-1  | Tiles draw the visuals in the table above | Each field and size matches, in light and dark                                  |
| V-2  | Pay bar follows its rules                 | Tested with a range, one amount, hourly pay, another currency and no pay        |
| V-3  | Stage track follows its rules             | Tested with 3, 5 and 8 stages, status and select columns, and a rejected stage  |
| V-4  | Follow-up strip and timing                | Shows today and the date; past dates and dates beyond 14 days show as text only |
| V-5  | Notion option colors                      | Dots match the colors set in Notion and refresh with the options                |
| V-6  | Text sizes and icons                      | Values at 16 or 26 px; one icon per field                                       |
| V-7  | Size previews show the visuals            | No value is cut off at any size                                                 |
| V-8  | Empty and missing states                  | No tile shows an empty bar, track or strip                                      |
| V-9  | All motions in the guide                  | Durations and curves come from the shared values                                |
| V-10 | Reduced motion                            | No sliding, growing or drawing anywhere                                         |
| V-11 | Keyboard and screen readers               | Track, picks and bars work by keyboard; pay reads as “\$95,000 to \$120,000”    |
| V-12 | Existing layouts stay put                 | Order and sizes don’t change after the update                                   |
| V-13 | Undo for Reset and Hide                   | Available for 5 seconds, by mouse and keyboard                                  |

### Should have

| ID   | Requirement                               | Accepted when                                                   |
| ---- | ----------------------------------------- | --------------------------------------------------------------- |
| V-14 | A visual starting layout for new trackers | Salary and Stage start at Full row, Follow-up at Tall           |
| V-15 | One-time offer to existing users          | “Try the visual layout” appears once, with Undo                 |
| V-16 | Larger targets                            | Steps, chips and corners are at least 24 px, and 44 px on touch |

## Test with people

Five people who track applications in Notion or a spreadsheet try it before release, about 20 minutes each. The question is whether bigger tiles tell them more at a glance and whether motion helps them keep their place.

| Task               | What to say                                          | Pass mark                                         |
| ------------------ | ---------------------------------------------------- | ------------------------------------------------- |
| 5-second look      | “Look at this, then tell me what you remember.”      | 4 of 5 name stage, pay range and follow-up timing |
| Make pay stand out | “Pay matters most to you. Set the form up that way.” | 4 of 5 finish in under a minute without help      |
| Put it back        | “You don’t like that change. Undo it.”               | 5 of 5 find Undo or move it back                  |
| Follow the tile    | After a move: “Where did Salary go?”                 | 5 of 5 point to it right away                     |

- After each task, ask how easy it was from 1 to 7. An average under 5 means that part changes.

- Show today’s version and the new one in alternating order for the 5-second look.

- Ask what they did, not whether they like it.

- Someone other than the designer should run the sessions if possible.

- Five people will surface the big problems. They can’t prove a percentage.

## Build order

1.  **Look:** text sizes, icons, Notion color dots and states. This fixes most of the bare feeling on its own.

2.  **Salary, Stage and Follow-up:** the pay bar, track and strip.

3.  **Remaining visuals and size previews.**

4.  **Motion:** shared values first, then sizing, moving, edit mode and values.

5.  **Starting layout, Undo and the test with people.**

## Open questions

- [ ] Should the pay bar also mark a target salary you set?

- [ ] Is 26 px right for the large value, or is it too loud in the 400 px popup?

- [ ] Should the visual layout become the default for everyone later?

## Decisions made

| Decision                                            | Reason                                                                           |
| --------------------------------------------------- | -------------------------------------------------------------------------------- |
| Bring back the pay bar                              | It was cut because it had no scale; a labeled \$0 to \$150,000 line gives it one |
| No wiggling tiles in edit mode                      | Constant motion distracts and makes tiles harder to read                         |
| Notion’s colors as dots only                        | Full color fills would compete with the accent and could fail contrast           |
| No company logos                                    | They would need requests to outside sites                                        |
| Undo instead of “Are you sure?”                     | Layout changes are easy to reverse                                               |
| Rejected is the only stage that ends an application | It’s the one ended stage used in the author’s tracker                            |
| Motion timings stay as they are in the motion lab   | Tried by the author, who said it feels good                                      |
