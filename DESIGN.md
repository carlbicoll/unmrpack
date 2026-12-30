---
name: unmrpack
description: A calm, light page with neutral paper surfaces, one blue accent, and one clear action.
colors:
  bg: "#f5f5f4"
  surface: "#ffffff"
  surface-subtle: "#fafafa"
  surface-muted: "#f0f0ee"
  ink: "#171717"
  ink-soft: "#383838"
  muted: "#5c5c58"
  faint: "#70706c"
  border: "#e2e2df"
  border-strong: "#c6c6c1"
  accent: "#1f49d6"
  accent-hover: "#1738aa"
  accent-soft: "#eef2ff"
  success: "#16724a"
  success-soft: "#eaf5ef"
  warn: "#96520d"
  warn-soft: "#fbf2e3"
  danger: "#b3261e"
  danger-soft: "#fcf0ee"
typography:
  display:
    fontFamily: '"Iowan Old Style", "Palatino Linotype", Palatino, "Book Antiqua", Georgia, serif'
    fontSize: "clamp(2.15rem, 5.4vw, 3.4rem)"
    fontWeight: 600
    lineHeight: 1.08
  filetag:
    fontFamily: '"Cascadia Mono", ui-monospace, "SFMono-Regular", Consolas, monospace'
    fontSize: "clamp(1.35rem, 3.6vw, 2.1rem)"
    fontWeight: 500
    lineHeight: 1.08
  body:
    fontFamily: '"Segoe UI Variable Text", "Segoe UI", system-ui, -apple-system, BlinkMacSystemFont, sans-serif'
    fontWeight: 400
    lineHeight: 1.5
  mono:
    fontFamily: '"Cascadia Mono", ui-monospace, "SFMono-Regular", Consolas, monospace'
    fontWeight: 400
    lineHeight: 1.45
  scale:
    xs: "11.5px"
    sm: "12px"
    sm-plus: "12.5px"
    caption: "13px"
    label: "13.5px"
    skip: "14px"
    small: "14.5px"
    body: "15px"
    body-lg: "16px"
    lede: "17px"
    stat: "18px"
rounded:
  sm: "6px"
  md: "8px"
  mark: "9px"
  lg: "14px"
  pill: "999px"
---

# Design System: unmrpack

## Overview

One light page. Neutral paper surfaces carry the layout, ink carries the text, and a single blue
accent marks the primary action and the brand mark. The converter card is the focus. The sections
below it explain the result in plain words.

## Colors

- **Paper and ink.** Page background is `bg`, the card is `surface`, and secondary panels are
  `surface-subtle` or `surface-muted`. Text uses `ink`, `ink-soft`, `muted`, or `faint`.
- **The accent is for action.** `accent` fills the primary button and the brand mark. It is text
  color only for the accent word in the headline, links such as "choose a file" and "Change
  file", the progress percent, and focus outlines. `accent-soft` backs the selection, focus ring,
  and hover fill of the drop zone.
- **Success, warning, and danger are state colors only.** `success` marks the "ready" result and
  notice messages. `warn` marks a ZIP with missing files and the failure list. `danger` marks
  error messages. Each has a soft background and no hard border.

All text pairs clear 4.5:1 contrast on their surfaces. The lowest pair is `faint` on `bg` at
4.56:1.

## Typography

The hero headline uses `display` (Iowan Old Style / Palatino stack). The `.mrpack` word inside
it uses the `filetag` role (monospace, slightly smaller). All body copy and controls use `body`
(Segoe UI stack). File sizes, versions, paths, and the saved file name use `mono` so values line
up and stay easy to compare. Section labels above the lists are uppercase and tracked. Body text
stays at 13.5 to 17px so nothing functional falls under 11px.

## Layout

The page is centered in a 980px header and footer and a 680px main column. The hero, converter
card, how-it-works list, and notes stack in one column. Inside the card, one panel shows at a
time: pick a file, review the pack, watch progress, or download the ZIP. Small screens under
560px tighten padding, hide the header note, and stack result actions.

## Elevation

Flat by default. The card has one soft drop shadow, `0 1px 2px rgba(23, 23, 23, 0.04)`. The
selected segment cap has a small soft shadow. No other element casts a shadow. Focus rings use a
2px accent outline with 2px offset.

## Shapes

Small radii only: `sm` on icon tiles, chips, buttons inside groups, and the clear text button,
`md` on the card controls, drop zone, message boxes, and primary and secondary buttons, `lg` on
the converter card, `mark` on the brand tile, and `pill` on the card chip, switch track, and
progress track. Step numbers and status icons use a circle or plain square.

## Components

- **Primary button.** `accent` fill with white text, `accent-hover` on hover. The arrow icon on
  "Convert to ZIP" shifts 3px on hover.
- **Secondary button.** `surface` fill with a `border-strong` border, darkening on hover.
- **Drop zone.** A fill-only rounded panel with an upload icon, title, file chooser line, and a
  note. Hover and drag turn the fill `accent-soft` and the icon `accent`. It has no outer border,
  so it does not read as a card inside the card.
- **Loaded pack.** A fill-only file row, the pack name and meta chips, then a segmented side
  control, an optional-files switch, three preview stats, and the primary button.
- **Progress.** Title, mono percent, a pill progress bar, detail text, and the current path. The
  Cancel button stays available until the build ends.
- **Result.** A status icon and title, four summary stats, an optional failure list, then
  Download ZIP and Convert another pack.

## Motion

One authored moment: the panels swap. When the stage changes, the old panel slides up and fades
out over 170ms while the new panel rises and fades in over 360ms. On first load, the page blocks
rise in with a 70ms stagger. Error messages rise in over 220ms. Under
`prefers-reduced-motion: reduce`, movement stops and only short fades remain.

## Do's and Don'ts

### Do

- Use the tokens in `styles.css` instead of typing new colors, sizes, or radii.
- Keep the accent for actions, links, and focus rings.
- Keep buttons at 44px minimum height, and keep the clear text button at 40px or more.
- Keep errors next to the control that caused them, with a recovery step.

### Don't

- Don't use gradients, purple or cyan palettes, glass blur, glow shadows, or decorative halos.
- Don't nest a bordered or shadowed card inside the converter card. Inner areas use a fill only.
- Don't add a small pill label above a heading. The heading carries itself.
- Don't set `faint` text below 13px, or any functional text below 11px.
- Don't use marketing clichés such as "seamless", "effortless", or "supercharge".
- Don't kill all feedback under reduced motion. Keep a short fade so the stage change stays clear.
