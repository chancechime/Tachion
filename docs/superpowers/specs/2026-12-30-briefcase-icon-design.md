# Briefcase icon

Status: mark chosen (D on the Tachion icon canvas). On-blue version waiting for approval.

**Intent.** The current mark, a T in a blue circle, doesn't say what Tachion is for. The new one should say "job applications" at a glance and stay as simple as Notion's logo in drawing style.

**Goals.** One recognizable shape, readable at 16px on light and dark toolbars. Keeps the brand blue and the yellow dot.

**Non-goals.** New brand colors, a new name or wordmark, a separate icon per theme.

**Anti-goals.** Looking like Notion's own cube logo.

## Approaches

- D. Briefcase with depth: says "jobs", keeps the T and the dot. **Picked.**
- E. Block T: boldest, but says only "T".
- F. Stack of postings: cleanest outline, but can read as a copy button.
- A, B, C: flat black and white versions. Dropped: the request was about style, not color.

## Artwork

Main mark, 24 grid, for 32px and up (also the 40px options and setup headers):

```svg
<path d="M9.4 7V4.7a1.7 1.7 0 0 1 1.7-1.7h4.4a1.7 1.7 0 0 1 1.7 1.7V7" fill="none" stroke="#2f5bd3" stroke-width="1.9"/>
<path d="M3 10L6 7.4H21V17.6L18 20.6H3z" fill="#2f5bd3" stroke="#2f5bd3" stroke-width="3" stroke-linejoin="round"/>
<rect x="3.2" y="10.2" width="14.2" height="10.2" rx="1.2" fill="#ffffff"/>
<path d="M6 11.9L13.2 11.9L13.2 14.4L12.1 14.4L11.8 13.4L10.55 13.4L10.55 17.5L11.5 17.5L11.5 18.7L7.7 18.7L7.7 17.5L8.65 17.5L8.65 13.4L7.4 13.4L7.1 14.4L6 14.4z" fill="#2f5bd3"/>
<circle cx="14.7" cy="17.5" r="1.25" fill="#ffcf4a"/>
```

Small mark, 16 grid, for the 16px icon and the 18px form header. No dot, plain T:

```svg
<path d="M6 4V2.75A.75 .75 0 0 1 6.75 2h4.5a.75 .75 0 0 1 .75 .75V4" fill="none" stroke="#2f5bd3" stroke-width="1.6"/>
<path d="M1.5 6.5L3.5 4.5H14.5V12.5L12.5 14.5H1.5z" fill="#2f5bd3" stroke="#2f5bd3" stroke-width="2" stroke-linejoin="round"/>
<rect x="2" y="7" width="10" height="7" fill="#ffffff"/>
<path d="M4 8h6v2H8v3H6v-3H4z" fill="#2f5bd3"/>
```

On blue, 24 grid, for the circle on job pages and the store images. White face, pale blue side:

```svg
<path d="M9.4 7V4.7a1.7 1.7 0 0 1 1.7-1.7h4.4a1.7 1.7 0 0 1 1.7 1.7V7" fill="none" stroke="#ffffff" stroke-width="1.9"/>
<path d="M3 10L6 7.4H21V17.6L18 20.6H3z" fill="#b9cbf8" stroke="#b9cbf8" stroke-width="3" stroke-linejoin="round"/>
<rect x="1.5" y="8.7" width="17" height="13.4" rx="1.8" fill="#ffffff"/>
<path d="M5.22 11.4L12.78 11.4L12.78 14.03L11.62 14.03L11.31 12.98L10 12.98L10 17.28L10.99 17.28L10.99 18.54L7 18.54L7 17.28L8 17.28L8 12.98L6.69 12.98L6.38 14.03L5.22 14.03z" fill="#2f5bd3"/>
<circle cx="15.2" cy="18.3" r="1.35" fill="#ffcf4a"/>
```

## Where it changes

- `lib/brand.ts`: the four existing exports keep their names, so most callers don't change. `markSvg` uses the small mark below 24px.
- `entrypoints/bubble.content.ts`: the circle stays, with the on-blue briefcase at about 28px inside its 48px.
- `scripts/build-assets.ts`: the store images wrap the mark in a round shadow, which has to go because the new mark isn't round. The 64px mark on the screenshot sits in a blue circle, like the real one.
- `npm run assets` regenerates `public/icon/` and `assets/store/`. The form drawn inside the store screenshot is redone after the tile layout ships.
- `docs/how-it-works.md`: the Brand section describes the new mark.
- README screenshots are retaken with the tile layout.

**Checks.** Icon at 16, 32 and 48px on light and dark toolbars. Circle on a real posting. The saved state still turns the circle into a green check. Form, options and setup headers in both themes.
