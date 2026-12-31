---
name: Knowlio
description: A calm daily knowledge page in English and Hebrew, read on a phone in the morning.
colors:
  indigo-primary: "#4f46e5"
  indigo-primary-deep: "#4338ca"
  indigo-bright: "#6366f1"
  indigo-soft: "#818cf8"
  indigo-mist: "#a5b4fc"
  indigo-rule: "#c7d2fe"
  indigo-wash: "#e0e7ff"
  indigo-tint: "#eef2ff"
  indigo-rule-dark: "#3730a3"
  amber-fact: "#f59e0b"
  amber-fact-deep: "#b45309"
  amber-wash: "#fef3c7"
  teal-person: "#14b8a6"
  teal-person-deep: "#0f766e"
  teal-wash: "#ccfbf1"
  rose-saved: "#e11d48"
  rose-saved-dark: "#fb7185"
  paper: "#f8fafc"
  card: "#ffffff"
  track: "#f1f5f9"
  hairline: "#e2e8f0"
  ink-faint: "#64748b"
  ink-muted: "#475569"
  ink-strong: "#334155"
  ink: "#1e293b"
  night: "#0f172a"
  night-card: "#1e293b"
  night-track: "#334155"
  night-ink-muted: "#cbd5e1"
  night-ink: "#f1f5f9"
typography:
  page-title:
    fontFamily: "ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.875rem"
    fontWeight: 700
    lineHeight: 1.2
  app-title:
    fontFamily: "ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 700
    lineHeight: 1.33
  card-title:
    fontFamily: "ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 700
    lineHeight: 1.4
  day-heading:
    fontFamily: "ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 700
    lineHeight: 1.33
  quote:
    fontFamily: "ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 400
    lineHeight: 1.56
  item-heading:
    fontFamily: "ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 600
    lineHeight: 1.56
  body:
    fontFamily: "ui-sans-serif, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 500
    lineHeight: 1.43
  eyebrow:
    fontFamily: "ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 600
    lineHeight: 1.33
    letterSpacing: "0.025em"
rounded:
  md: "6px"
  lg: "8px"
  xl: "12px"
  2xl: "16px"
  3xl: "24px"
  full: "9999px"
spacing:
  1: "4px"
  2: "8px"
  3: "12px"
  4: "16px"
  6: "24px"
  8: "32px"
components:
  button-primary:
    backgroundColor: "{colors.indigo-primary}"
    textColor: "{colors.card}"
    rounded: "{rounded.md}"
    padding: "8px 16px"
  button-primary-hover:
    backgroundColor: "{colors.indigo-primary-deep}"
  button-icon:
    textColor: "{colors.ink-faint}"
    rounded: "{rounded.full}"
    size: "44px"
  button-icon-hover:
    backgroundColor: "{colors.hairline}"
  nav-pill-active:
    backgroundColor: "{colors.indigo-primary}"
    textColor: "{colors.card}"
    rounded: "{rounded.md}"
    padding: "8px 12px"
  nav-track:
    backgroundColor: "{colors.track}"
    rounded: "{rounded.lg}"
    padding: "4px"
  section-card:
    backgroundColor: "{colors.card}"
    rounded: "{rounded.3xl}"
    padding: "24px"
  section-card-dark:
    backgroundColor: "{colors.night-card}"
    rounded: "{rounded.3xl}"
    padding: "24px"
  note:
    backgroundColor: "{colors.indigo-tint}"
    textColor: "{colors.indigo-primary-deep}"
    rounded: "{rounded.xl}"
    padding: "8px 16px"
  toast:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.card}"
    rounded: "{rounded.xl}"
    padding: "12px 16px"
---

<!-- Written by /impeccable document (scan mode) on 2026-12-29 from the incumbent Tailwind code. The owner was unavailable for the qualitative questions; the North Star, color names and rules below describe what the code already does and are provisional until the owner confirms them. -->

# Design System: Knowlio

## Overview

**Creative North Star: "The Morning Index Cards"** *(provisional, pending owner confirmation)*

Knowlio is a short stack of soft white cards on a cool paper background: one card for quotes, one for facts, one for people. Each card announces itself with a small tinted disc and a colored icon (indigo for quotes, amber for facts, teal for people), then gets out of the way so the text can be read in a few minutes. The rest of the interface is quiet slate chrome around those cards.

Density is relaxed and phone-first: generous padding inside cards (24px, 32px from the md breakpoint), 24px between cards, plain system type with no custom fonts so Hebrew and Latin render in each platform's native face. Color is used to label content type and to mark the one active control, not to decorate. Dark mode is a direct tonal inversion onto deep slate, with the accents lifted to their lighter steps.

The system is built from stock Tailwind utilities (slate, indigo, amber, teal, rose) with no custom tokens beyond one extra radius and a fade-in animation. Direction-neutral logical properties (`ps`, `pe`, `ms`, `me`, `border-s`, `text-end`) keep the same markup correct in English and Hebrew.

**Key Characteristics:**
- Three content cards, each keyed to one hue (indigo, amber, teal).
- Indigo is the single interactive accent: active nav pill, primary button, links, focus ring.
- System font stack, no web fonts; works offline and in both scripts.
- Large rounded cards (24px) with soft shadows on a near-white page; deep slate in dark mode.
- RTL-first markup through logical properties.

## Colors

A cool slate neutral scale carries the page; indigo is the voice of the product, and amber and teal only label content types.

### Primary
- **Knowlio Indigo** (`indigo-primary`): the active nav pill, primary buttons (Refresh, Update, Enable, notification switch on), the light-theme browser `theme-color` (dark theme uses `night`), the app icon tile (also the header logo and the share image's logo) and the share card accent. Hover deepens to **Deep Indigo** (`indigo-primary-deep`), which is also the light-mode link color.
- **Bright Indigo** (`indigo-bright`): focus rings, the loading spinner and the quote-card icon. The focus ring replaces the browser's outline on every control on keyboard focus (`:focus-visible`): 2px solid, 2px away from the control, in both themes (at least 3:1 on every surface, including the toast).
- **Indigo washes** (`indigo-wash`, `indigo-tint`, `indigo-rule`): the quote icon disc, the notification banner, the "latest available" and "other language" notes, and the vertical rule beside each quote. In dark mode the rule is `indigo-rule-dark` and accents move to `indigo-soft` / `indigo-mist`.

### Secondary
- **Fact Amber** (`amber-fact` icon on `amber-wash` disc; `amber-fact-deep` for amber text on white): labels the "Interesting Knowledge" card and saved facts. Also the streak line at the end of Today.

### Tertiary
- **Person Teal** (`teal-person` icon on `teal-wash` disc; `teal-person-deep` for text): labels "Who Were They" and saved people.
- **Saved Rose** (`rose-saved`, dark `rose-saved-dark`): only the filled heart of a saved item and the empty-Saved illustration.

### Neutral
- **Paper** (`paper`): the page background, also the manifest background color.
- **Card** (`card`): every content surface, the header (at 80% with blur), dialogs.
- **Track** (`track`): segmented control tracks (nav, text size) and the language select.
- **Hairline** (`hairline`): dividers between facts and people, icon-button hover.
- **Ink scale** (`ink-faint` icons and chevrons, `ink-muted` body text, `ink-strong` item headings, `ink` card titles).
- **Night scale** (`night` page, `night-card` surfaces, `night-track` tracks, `night-ink-muted` body, `night-ink` titles): dark mode.

### Named Rules
**The One Accent Rule.** Indigo marks what you can act on or where you are. Amber, teal and rose never mark interactive state; they only say what kind of content this is.

**The Hue-Per-Type Rule.** Quote = indigo, fact = amber, person = teal, everywhere: card icons, Saved labels and the share image.

## Typography

**Display Font:** none; the same system stack throughout.
**Body Font:** Tailwind's default sans stack (ui-sans-serif, system-ui, sans-serif, plus emoji fonts). The share image uses "Segoe UI", system-ui, -apple-system, Roboto, "Noto Sans", "Noto Sans Hebrew", Arial.

**Character:** Plain, native and legible. No custom fonts, so Hebrew and English each get the platform's own UI face and nothing extra to download.

### Hierarchy
- **Page title** (700, 30px): About and Privacy headings.
- **App title** (700, 24px): the "Knowlio" wordmark in the header (hidden below 640px) and the History and Saved headings.
- **Day heading** (700, 24px): the weekday and date at the top of Today, with the Hebrew-calendar date under it in Hebrew.
- **Card title** (700, 20px): "Quotes of the Day", "Interesting Knowledge", "Who Were They", Settings.
- **Quote** (400, 18px, 20px from md): quote text in muted ink between typographic marks (“…” in English, ״…״ in Hebrew); italic in English, upright in Hebrew.
- **Item heading** (600, 18px): fact headings. A person's name is bold at the start of the bio sentence (or a bold "Name:" label when the bio does not start with it).
- **Body** (400, 16px): fact and bio text, legal text (relaxed leading).
- **Label** (500, 14px): nav pills, select, buttons, notes, footer, toast.
- **Eyebrow** (600, 12px, uppercase, 0.025em tracking): the type label on Saved items.

The Settings text size scales only the reading text (day heading, quotes, facts, bios, Saved items, legal text): these use the `text-read-*` sizes, which multiply by `--reading-scale` (1, 1.15 or 1.3). The header, controls and spacing keep their size.

### Named Rules
**The Native Face Rule.** Never add a web font. Both scripts must render in the platform's own UI face, offline.

## Layout

A single centered column on a paper background. The header is sticky, translucent and full-bleed, with its contents capped at 1280px. On phones the three nav pills wrap onto their own centered row under the logo and controls; from 640px they sit inline before the language and theme controls.

The main area pads 16px, 24px from 640px, 32px from 768px. Every page column (Today, History, Saved, the legal pages and the notification banner) is capped at 768px and centered. Today opens with the day heading and ends with a short sign-off and the streak (a neutral "That's all for this day." when an earlier day is shown because today's is not published yet). History opens with its page heading and on today, then centers its date row (previous day, date select, next day) at 448px. Cards stack with 24px gaps. Inside cards, sections are separated by 16-24px and hairline dividers. Item actions sit at the end of each item: an optional "Source" link pushed to the start, then save and the "⋯" menu (share as image, report a mistake).

Toasts sit 96px above the bottom edge and can carry one action (Undo after removing a saved item). An open toast follows a language switch. A toast stays while the pointer is over it or focus is in it. When removing an item in Saved takes its heart away, focus moves to Undo, and Undo puts focus back on the restored item. The update prompt is a 448px card pinned 16px from the bottom, with 44px buttons. Standalone text links (footer and Settings About/Privacy, Saved's "Switch to …") are 44px tall targets; only links inside sentences stay text-height.

## Elevation & Depth

Soft, ambient shadows lift white cards off the paper; there is no tonal layering in light mode beyond white on near-white. Dark mode keeps the same shadows, but depth reads mainly through the slate steps (night page, night-card surfaces).

### Shadow Vocabulary
- **Header** (`shadow-sm` with 80% surface and backdrop blur): the sticky bar.
- **Section card** (`shadow-lg`, no hover change): the three Today cards and legal pages.
- **Secondary surface** (`shadow-md`): Saved items, empty and error states.
- **Overlay** (`shadow-lg` item menu with a hairline ring, `shadow-xl` update prompt, `shadow-2xl` Settings dialog over a 60% slate backdrop).

### Named Rules
**The Lift-The-Content Rule.** Only content surfaces and overlays cast shadows. Controls (buttons, pills, selects) stay flat.

## Shapes

Rounded and friendly. Radius grows with the size of the surface: 6px (`rounded.md`) for buttons, pills and selects; 8px (`rounded.lg`) for segmented tracks, banner buttons and empty states; 12px (`rounded.xl`) for notes, the notification banner, the item menu and toasts; 16px (`rounded.2xl`) for Saved items and the update prompt; 24px (`rounded.3xl`) for the main cards and the Settings dialog. Icon buttons, icon discs, the "Share" and "Listen" buttons, the streak line and the switch are full circles or pills. The app icon tile (also the header logo) uses a 96/512 corner (about 19%).

The one recurring line is the 4px indigo rule on the start edge of each quote (`border-s-4`), which flips side in Hebrew.

## Components

### Buttons
- **Shape:** gently rounded (6px) for text buttons; full circle for icon buttons.
- **Primary:** Knowlio Indigo with white text, at least 44px tall (Refresh, Enable, Update). Hover deepens to Deep Indigo.
- **Icon button:** a 44px circle around a 20-24px Material icon, faint ink; hover fills with hairline (slate-700 in dark). Used for theme, settings, close, previous/next day, save and the item "⋯" menu (8px apart).
- **Compact labeled pill:** "Share" / "שיתוף" in the quote card header (accessible name "Share all quotes"): track-colored pill with a share icon and the short label, 44px tall; icon-only (44px circle) below 360px. It never wraps under the title; the title wraps instead.
- **Listen pill:** "Listen" / "האזנה" (accessible name "Listen to this day") at the start edge, above the first card on Today and History: the same track-colored pill as "Share" with a speaker icon and the label, 44px tall. While the day is read aloud it is the one filled indigo pill, with a stop icon and the same label (`aria-pressed="true"`, tooltip "Stop listening"); a second tap or Esc stops it. It is not rendered when the device has no voice for the language.
- **Text button:** underlined indigo (Switch to Hebrew in Saved), or plain with a hover fill (Later, Not now).

### Chips
- **Streak line:** amber wash pill with a flame icon and the full visible text ("Daily streak: 3 days in a row"), under the sign-off at the end of Today.

### Cards / Containers
- **Corner Style:** 24px for section cards, 16px for Saved items.
- **Background:** card white, night-card in dark mode.
- **Shadow Strategy:** see Elevation & Depth.
- **Internal Padding:** 24px, 32px from 768px (Saved items 20px / 24px).
- **Header row:** 48px tinted disc with a 24px colored icon (Material `format_quote`, `lightbulb`, `person`), then a 20px bold title; the quote card adds the compact "Share" pill at the end.

### Inputs / Fields
- **Language select:** track-colored, borderless, 6px radius, 44px tall, custom chevron at the end.
- **History date select:** white with a slate-300 border, 6px radius, indigo focus ring and border.
- **Switch (notifications):** 48 by 28px pill, indigo when on, slate-400 when off, white knob that slides toward the end edge in either direction.

### Navigation
- **Segmented nav:** three 44px-tall links (Today, History, Saved) in a track-colored 8px rounded tray with 4px padding; the current page is a solid indigo pill with white text and `aria-current="page"`; others are muted with a hover fill. Below 640px the tray takes its own full-width centered row.
- **Footer:** centered small links (About, Privacy policy), the Wikiquote CC BY-SA 4.0 credit and the copyright line ("© 2026 Knowlio").

### Quote Block (signature)
Quote text in muted ink between typographic marks, behind a 4px indigo start rule; italic in English, upright in Hebrew. The author is aligned to the end edge in slate (`ink-muted`; slate-400 in dark), then the item actions row.

### Item Actions (signature)
A row at the end of every quote, fact and person, on Today, History and Saved: optional "Source" link with an open-in-new icon (pushed to the start edge; "מקור (באנגלית)" in Hebrew), then the heart (save, rose when saved) and a "⋯" menu button ("More actions"), both 44px icon buttons. The menu holds "Share as image" and "Report a mistake" (opens the pre-filled form in a new tab) as 44px rows with an icon; it is a white (night-card in dark) 12px-rounded overlay with a hairline ring and a shadow, aligned to the button's end edge, and opens upwards when there is no room below. It follows the WAI-ARIA menu button pattern: `aria-haspopup="menu"` and `aria-expanded` on the button, arrow keys, Home and End between items, Esc closes it and returns focus to the button, Tab or a click outside closes it. The first save shows a one-time toast that points to Saved; removing a saved item shows a toast with Undo.

## Do's and Don'ts

### Do:
- **Do** keep indigo (`indigo-primary`) as the only interactive accent and the only filled-pill color.
- **Do** key content types to their hue: quote indigo, fact amber, person teal.
- **Do** use logical properties (`ps`/`pe`, `ms`/`me`, `border-s`, `text-end`, `start`/`end`) so every screen mirrors correctly in Hebrew.
- **Do** pair every light color with its dark-mode step (for example `ink-muted` with `night-ink-muted`).
- **Do** size reading text with the `text-read-*` sizes so the Text size setting scales it, and keep chrome in fixed rem sizes.
- **Do** keep tap targets at least 44px (icon buttons, item actions and their menu, nav pills, the language select, banner, state and update-prompt buttons, the notification switch's hit area, and standalone text links such as About and Privacy).
- **Do** keep the sun icon for the light theme and the Material `dark_mode` crescent moon for the dark theme (owner decision). The header toggle shows the icon of the theme it switches to: the moon in light mode, the sun in dark mode.

### Don't:
- **Don't** add a web font or a display face.
- **Don't** give controls a shadow; shadows belong to content surfaces and overlays.
- **Don't** use amber, teal or rose for buttons, links or the active state.
- **Don't** use physical left/right utilities (`ml`, `pr`, `border-l`, `left-0`) for layout that must mirror.
- **Don't** remove or shrink the footer Wikiquote CC BY-SA 4.0 credit.
