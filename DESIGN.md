# DESIGN.md

How Moongazer looks and moves. The values here are the ones in the code:
`apps/desktop/src/index.css` (tokens, glass, motion), `controls.css` (self-made controls),
`heroui-overrides.css` (HeroUI's look and motion) and `components/`. When this file and the code
disagree, fix whichever is wrong in the same change. Coding rules are in [AGENTS.md](AGENTS.md).

## Principles

- **Calm and textured.** Translucent glass panels over two still background glows, thin 1 px
  borders, one accent blue. State changes always transition; nothing loops while the app is
  idle.
- **HeroUI underneath.** HeroUI 3 (pinned) provides the components. Their look and motion are
  overridden in our stylesheets; common combinations are wrapped in `components/`. Pages use
  those wrappers, not raw HeroUI or hand-made styles.
- **Two switches, independent.** Settings has a glass switch and a motion switch. Every
  translucent or blurred style hangs off `<html data-glass="off">` and every animation off
  `<html data-reduce-motion="true">` (which also follows the system's reduced-motion setting),
  so each switch turns its whole layer off without touching the other.
- **Formal, short copy.** UI text is formal and brief in both languages; the same situation is
  always worded the same way.

## Themes

- Light and dark. The choice is stored under HeroUI's `heroui-theme` key but managed by
  `stores/appearanceStore.ts` (theme, glass, motion), not HeroUI's `useTheme`.
  `public/theme.js` applies the theme class, `data-glass` and `data-reduce-motion` before the
  first frame; keep its logic identical to the store's.
- Use only theme variables for color (Tailwind: `bg-surface`, `text-muted`,
  `border-border`, `bg-(--accent-soft)` ...). Game colors (rarity, elements) are variables too,
  defined once in `index.css`.
- The wish records' screenshot can be in the theme the app is not in: `sharePen.ts` reads its colors
  from an unseen element with that theme's class. A variable that depends on the theme must
  therefore also be set for a `.light` or `.dark` element inside the page, not only on `:root`.

## Color

### Core

| Variable                   | Dark                                   | Light                    | Use                                                     |
| -------------------------- | -------------------------------------- | ------------------------ | ------------------------------------------------------- |
| `--background`             | `#141c30`                              | `#eef2f9`                | Page background                                         |
| `--foreground`             | `#e3e9f6`                              | `#141c30`                | Body text                                               |
| `--surface`                | `rgb(30 43 72 / .78)`                  | `rgb(255 255 255 / .82)` | Cards, title bar, sidebar                               |
| `--surface-secondary`      | `rgb(170 195 245 / .11)`               | `rgb(22 104 220 / .06)`  | Segmented track, inset boxes, tag fill, row hover       |
| `--overlay`                | `#1f2c4b`                              | `#fff`                   | Popovers, dialogs, toasts, tips                         |
| `--muted`                  | `#93a2c3`                              | `#55617c`                | Secondary text and icons                                |
| `--default`                | `#2a3b62`                              | `#deebff`                | Secondary button fill, chip and pager hover             |
| `--field-background`       | `rgb(15 22 40 / .75)`                  | `#fff`                   | Inputs, selects, view toggle                            |
| `--field-border`           | `#3a4f7e`                              | `#c9d4ea`                | Their borders, switch off, progress track               |
| `--field-hover`            | field border mixed with 18% foreground | same                     | Input hover border                                      |
| `--border`                 | `#304471`                              | `#d3dcee`                | Cards, overlays, chips                                  |
| `--separator`              | `#2a3c64`                              | `#e0e6f2`                | Dividers, table lines                                   |
| `--segment`                | `#35497a`                              | HeroUI's (white)         | Selected segment                                        |
| `--accent`                 | `#1668dc`                              | `#1668dc`                | Primary button, selected chip, switch on, focused input |
| `--accent-hover`           | `#1259c4`                              | `#1259c4`                | Primary button hover (darkens)                          |
| `--accent-soft`            | `rgb(22 104 220 / .22)`                | `rgb(22 104 220 / .12)`  | Current sidebar item, selected view                     |
| `--accent-soft-foreground` | `#7fb2ff`                              | HeroUI's                 | Secondary button text                                   |
| `--accent-text`            | `#7fb2ff`                              | `#1459bd`                | Links, menu check, 3-star tag text                      |
| `--focus`                  | `#7fb2ff`                              | `#1668dc`                | Keyboard focus ring                                     |
| `--on-accent`              | `#fff`                                 | `#fff`                   | Text on accent, ok and error fills                      |
| `--info`                   | `#7fb2ff`                              | `#1459bd`                | Info icon                                               |
| `--off`                    | `#7d8aa8`                              | `#6b7690`                | Gray status dot                                         |
| `--knob-off`               | `#93a2c3`                              | `#8792ab`                | Switch knob when off                                    |

With glass on, these change:

| Variable              | Dark                     | Light                    |
| --------------------- | ------------------------ | ------------------------ |
| `--surface`           | `rgb(34 48 82 / .5)`     | `rgb(255 255 255 / .55)` |
| `--surface-secondary` | `rgb(170 195 245 / .1)`  | `rgb(22 104 220 / .06)`  |
| `--border`            | `rgb(160 185 235 / .22)` | `rgb(140 160 205 / .32)` |
| `--separator`         | `rgb(160 185 235 / .14)` | `rgb(110 130 180 / .18)` |
| `--overlay-glass`     | `rgb(31 44 75 / .72)`    | `rgb(255 255 255 / .78)` |

Watch the naming: our `--muted` is gray **text**, `--default` is the pale blue **fill**, and
`--accent` is the brand blue.

### Status

Three states, the same everywhere (gains and losses too): done is green, a warning is amber,
an error or a shortfall is red. Each must read as small text on a card.

| Variable                                              | Dark             | Light     | Use                                       |
| ----------------------------------------------------- | ---------------- | --------- | ----------------------------------------- |
| `--ok`                                                | `#3fbf87`        | `#187a4f` | Done, success                             |
| `--warn`                                              | `#e0a53a`        | `#946000` | Warning, the dev-build badge              |
| `--err`                                               | `#f9736c`        | `#c53732` | Error text, danger menu items, unread dot |
| `--on-warn`                                           | `#141c30`        | `#fff`    | Text on amber                             |
| `--success-soft` / `--warning-soft` / `--danger-soft` | 15% of the color | same      | Dialog icon fill, danger menu hover       |

Delete buttons use HeroUI's own solid danger red, not `--err`.

### Game colors

- Rarity frames: a gradient to the bottom right, `--rarity-N-from` → `--rarity-N-to`
  (5: `#945c2c` → `#b27330`, 4: `#5e5789` → `#9c75b7`, 3: `#567496` → `#5392b8`,
  2: `#4b6c67` → `#519072`, 1 and none: `#6a6d74` → `#868586`); 50% transparent in dark.
- Rarity tags: 5-star gold (`--gold-fg` / `--gold-bg`), 4-star purple (`--purple-fg` /
  `--purple-bg`), 3-star accent (`--accent-soft` / `--accent-text`).
- Wish marks: UP gold; Capturing Radiance the pale pink to blue of Acquaint Fate. On a picture's
  corner both are solid (`--deck-gold`, `--fate-from` → `--fate-to` with `--fate-ink`); elsewhere
  they are tags, Radiance's a wash (`--fate-bg-from` → `--fate-bg-to`) with `--fate-fg` and the
  border `--fate-line`.
- Elements: `--el-<element>` (text), `--el-<element>-bg`, `--el-<element>-line`, for pyro,
  hydro, anemo, electro, dendro, cryo and geo. Their icons use `--el-<element>-glyph`, `-glow`
  and `-edge`.
- Currencies: `--c-mora`, `--c-primo`.

### Background glows

Two still radial glows behind everything, on `body::before` and `body::after`: blue at the top
right (`--glow-a`), violet at the bottom left (`--glow-b`), stronger when glass is on so the blur
has color to show. They never move: a moving background makes every glass panel's blur redraw
each frame, even when the window is minimized, and games running beside the app lose frames.

## Glass

- A glass element has the `glass` class: `backdrop-filter: blur(18px) saturate(150%)` and
  `--glass-shadow` (a 1 px top highlight and a soft drop shadow). Boxes inside a glass panel
  use `glass-inset` (highlight only) with `bg-surface-secondary`, not glass of their own.
- Both classes do nothing when `data-glass="off"`.
- Glass elements: cards (`Panel`), notices (`Notice`), title bar, sidebar, popovers, dialogs, the
  pager bar. Toasts and tips are solid.
- **Hard rule: no ancestor of a glass element may have `filter`, `opacity` < 1, `mask`,
  `clip-path`, `mix-blend-mode` or `view-transition-name`**, and glass must never be inside a
  view transition's snapshot. Any of these cuts the backdrop off, so the blur loses the glows
  behind it and the color goes gray. Animate the glass element itself instead (see Motion).

## Typography

- Font stack (`--font-sans`): "Moongazer Digits", "Moongazer Sarasa", "Microsoft YaHei UI",
  "Microsoft YaHei", sans-serif. Moongazer Sarasa is the bundled Sarasa UI SC (regular up to
  500, semibold from 600; there is no 700 in the app). Moongazer Digits is the system's Segoe UI,
  used only for `0-9` and `-`, which Sarasa spaces wide.
- Counts, pagers and secondary lines use tabular figures (the `tabular` class).

| Level                       | Size / weight                               | Use                                                                                                                  |
| --------------------------- | ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Page title (`h1`)           | 20 / 600                                    | Outside the cards; the home and About pages use 24 with 0.04em tracking, as does a character's name in their details |
| Dialog title                | 16 / 500                                    | Also the sync panel's title (16 / 600)                                                                               |
| Section title               | 15 / 600                                    | Inside a card, via `CardHeader`                                                                                      |
| Settings row title, sidebar | 14 / 500 (sidebar: current 500, others 400) |                                                                                                                      |
| Body, controls              | 13                                          | Default, dialog body included                                                                                        |
| Hints, counts               | 12                                          | Also group headings in select lists (gray, 500)                                                                      |
| Small tags                  | 11                                          | Rarity, group labels                                                                                                 |
| Corner badge                | 10                                          | Dev-build badge                                                                                                      |

## Shape and size

### Corner radius

| Radius | Use                                                                                  |
| ------ | ------------------------------------------------------------------------------------ |
| 6      | Menu items, tags, sidebar items, XS buttons, the dev-build badge                     |
| 7      | Segment items and the selected block, view toggle buttons                            |
| 8      | M and S buttons, pager buttons                                                       |
| 9      | L buttons, inputs, selects, segmented track                                          |
| 12     | Popovers, menus, tips, toasts, pager bar, inset boxes (the sidebar's sync block too) |
| 14     | Empty-state dashed box                                                               |
| 16     | Cards                                                                                |
| 18     | Dialogs, notices                                                                     |
| Full   | Filter chips, switches, status dots, avatars, progress bars                          |

### Control sizes

| Size | Height | Radius | Padding | Text | Icon | Use                                                                         |
| ---- | ------ | ------ | ------- | ---- | ---- | --------------------------------------------------------------------------- |
| L    | 36     | 9      | 14      | 13   | 16   | Toolbar controls, dialog buttons, page actions (HeroUI default)             |
| M    | 32     | 8      | 12      | 13   | 16   | Segments, buttons inside popovers, menu rows, pager (`size="sm"`)           |
| S    | 28     | 8      | 10      | 13   | 14   | Buttons in a card header, toast buttons (secondary ones outlined) (`btn-s`) |
| XS   | 24     | 6      | 8       | 12   | 14   | Small inline icon buttons (`btn-xs`)                                        |

Buttons are rectangles in these four heights; set the size, never a height or radius at the
call site; HeroUI's own text size and padding are overridden to these. Filter chips are full-round and 32 high; in a toolbar row the chips are 32, the other
controls 36, centered. Switches are 44 x 24. Progress bars are 6 high.

### Spacing

| Where                                                                                       | Value                                                                                      |
| ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Page padding / gap between blocks                                                           | 24 / 16                                                                                    |
| Card padding / gap / header min height                                                      | 18 vertical, 20 horizontal (dense cards such as charts and grids may tighten it) / 12 / 36 |
| Toolbar: between chips / between controls in a group / between groups / wrapped rows        | 6 / 12 / 12 / 12                                                                           |
| Sidebar sync block padding                                                                  | 10                                                                                         |
| Settings row: vertical padding / text to switch                                             | 14 / 24                                                                                    |
| Dialog: padding / icon to title / title to body / body to buttons / between buttons         | 24 / 12 / 8 / 20 / 8                                                                       |
| Menu padding / content popover padding and row gap / gap to trigger (menus and selects too) | 4 / 12, 10 / 6                                                                             |
| Toast: padding / column gap / between toasts / window edge / width                          | 12 10 12 14 / 10 / 8 / 16 / 360                                                            |
| Tip: padding / gap to trigger / window edge / max width                                     | 8 x 12 / 8 / 8 / 300                                                                       |

### Shadows and layers

- `--pop-shadow`: popovers, dialogs, toasts, tips, pager bar. `--glass-shadow`, `--glass-inset`:
  glass cards and inset boxes. `--seg-shadow`: the selected segment.
- The title bar and sidebar have no shadow.

## Layout

- The shell is a custom title bar (window buttons from tauri-plugin-decorum, which keep their
  system glyphs) and a sidebar; the page area scrolls beside them.
- Sidebar items are 36 high, 32 in windows under 740 high and 28 under 650, so that the account
  block and the launch button (size L, full width) below them still fit the smallest window. An
  8px `--warn` dot at an item's right end says its page has something to see to.
- A page has an `h1` outside any card, then blocks. A block is one card (`Panel`) with its title
  inside, top left, through `CardHeader`: one line, title on the left, a gray note or buttons on
  the right, nothing on a line of its own under the title. A block made of many small tiles
  (regions, collections, achievement categories) is one card whose tiles are inset boxes
  (`glass-inset rounded-[12px] bg-surface-secondary`), not glass cards of their own.
- The gray line under an account page's `h1` is `components/SnapshotLine.tsx`. It ends in the
  snapshot's time, left out while auto sync reads the account and the newest is shown, and in
  `--warn` for an older one. It keeps its height when empty.
- Exceptions: the bag page's group titles sit outside the cards; the achievements page keeps its
  own layout.
- Dialog footers align every button to the right, with no exception.

## Components

Use these instead of writing the look at the call site.

| Need                                                                   | Use                                                                                                                                                                                                                                                                                                                                                           |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A block                                                                | `components/Panel.tsx`; a whole-card click target uses `CARD_CLICK` (brighter on hover, border `--field-hover`, focus ring, no press scale)                                                                                                                                                                                                                   |
| A block's title line                                                   | `components/CardHeader.tsx`                                                                                                                                                                                                                                                                                                                                   |
| Small tags ("pity", source labels, tags on anecdotes and achievements) | `components/Tag.tsx` (`<Tag>` or `tagClass()`): tones default, accent, ok, warn, err, gold, purple, fate (Radiance); `outline`, `plain`, `small`                                                                                                                                                                                                              |
| A notice bar                                                           | `components/Notice.tsx`, `tone` info (default), ok, warn, err; read or save failures use err. Not HeroUI's `Alert`                                                                                                                                                                                                                                            |
| Empty list                                                             | `components/EmptyState.tsx` (dashed box); inside a card, one gray line (`EmptyLine`) instead                                                                                                                                                                                                                                                                  |
| Clear filters                                                          | `ClearFilters` in the empty state's `action`, only when a filter or search emptied the list                                                                                                                                                                                                                                                                   |
| Result count                                                           | `components/ShownCount.tsx` at the right end of the toolbar: "Showing N / total"                                                                                                                                                                                                                                                                              |
| Search                                                                 | `components/SearchBox.tsx`: width 180 (only dialogs may stretch it; the Characters toolbar narrows it to 128 in Chinese to fit one row at 1280), clear button and Esc built in; case-insensitive, current UI language only; placeholder "Search" + the object                                                                                                 |
| Other text inputs                                                      | the `mg-field` class (`controls.css`): border, hover and focus ring; errors through `aria-invalid="true"` (`data-invalid` on a frame around the input), with the message in 12 px `--err`                                                                                                                                                                     |
| Filter chips                                                           | `components/FilterChip.tsx`: surface fill and border, blue fill (`--default`) on hover, solid accent with white semibold text when selected. A group is single-choice with an "All" chip; the character list's rarity chips are the exception, toggles that clear when pressed again. A chip's number is collection progress x / y only, never a result count |
| Segments and tabs                                                      | `components/Segmented.tsx`; tab content in `components/TabFrame.tsx` (`mode="tab"`, `idBase`)                                                                                                                                                                                                                                                                 |
| Collapsible rows                                                       | `components/Fold.tsx`; the row's arrow is a right chevron with `mg-fold-arrow` that turns 90 degrees when open; padding and text size follow the list's density; no glass inside                                                                                                                                                                              |
| Live numbers                                                           | `components/RollingNumber.tsx`                                                                                                                                                                                                                                                                                                                                |
| Hover tips                                                             | `components/Tip.tsx` or `useTip`, never the browser's `title`. Opens after 400 ms; opened by the pointer it sits below the cursor and follows it across the element, opened by keyboard focus it sits 8 px below the element                                                                                                                                  |
| Switch, checkbox                                                       | `components/Switch.tsx` (44 x 24, settings states only), `components/CheckboxField.tsx` (filters; the box's border turns to the body color on hover). The round to-do check has a `--field-border` border that turns accent on hover                                                                                                                          |
| Paging, view toggle                                                    | `components/Pager.tsx` (inside a dialog pass `inDialog`: solid, without glass), `components/ViewToggle.tsx`                                                                                                                                                                                                                                                   |
| Selects                                                                | `components/LabeledSelect.tsx`; the trigger's width follows the picked value unless a `className` fixes it                                                                                                                                                                                                                                                    |
| Tables (list views)                                                    | Header 12 px gray, `--separator` lines, `--surface-secondary` row hover; cell padding follows the list's density                                                                                                                                                                                                                                              |
| Delete confirmation                                                    | `components/ConfirmDelete.tsx`. A delete button that cannot act says why in its accessible name too, not only in its tip                                                                                                                                                                                                                                      |
| Progress                                                               | `components/Bar.tsx`                                                                                                                                                                                                                                                                                                                                          |

Column headers (`components/ColumnHeader.tsx`): pressing the name sorts; the funnel beside it opens
a menu of ticks that stays open while picking. "All" comes first, is ticked while nothing else is,
and clears the ticks; ticking every option is the same as "All". The funnel is accent and filled
while anything is ticked. A column with two filters keeps both in one menu, each group under a small
heading with its own "All".

Empty states have three wordings: nothing read ("... were not read in this snapshot.", always the dashed box, optionally with a hint line under it), filtered to
nothing ("No matching ..."), and all done ("All ... are ...", only when the one active condition
is "only unfinished / unequipped / claimable"). Every new filter is added to its store's
`reset`: category, search, status and checkboxes go back to default; sort, view and display
settings stay.

Selecting several cards (the planner): each card shows a `TickBox` (`components/CheckboxField.tsx`)
where its drag grip was, as wide as the grip, and a click anywhere on it picks it; a picked card
has an `--accent` border, and the controls inside are hidden with their room kept. The actions are
in a glass bar like the pager's, sticky at the top of the cards, which slide to make room for it.

### Toasts

HeroUI's `toast` with our styling in `index.css` (`.toast`). Solid, bottom right, close button
always visible. Color only on the icon (info blue, success green, warning amber, error red); the
title uses the body color. Up to three show at once. Results disappear after a few seconds;
errors and toasts with buttons stay until closed.

### Icons

- Lucide (`lucide-react`) only; no emoji. Ask before adding any other icon set.
- Game icons are downloaded and cached at run time, never taken from an icon library.
- Element icons are always `components/ElementIcon.tsx`: the game's white glyph in the element's
  color, on a round glow, with a thin dark edge whose color differs per theme. Until the glyph
  loads, and when it can't, the element's first character shows instead.
- An icon inside a round badge differs from the badge's size by an even number of pixels, so it
  sits on whole pixels.

## Motion

Motion follows [animate-ui](https://animate-ui.com)'s parameters (springs, curves, distances),
written by hand in CSS with a little JS on top of HeroUI. animate-ui and motion are not
installed, and none of their code is copied.

### Tokens

Curves (in `index.css`):

| Token              | Value                              |
| ------------------ | ---------------------------------- |
| `--mg-ease-out`    | `cubic-bezier(.23, 1, .32, 1)`     |
| `--mg-ease-soft`   | `cubic-bezier(.215, .61, .355, 1)` |
| `--mg-ease-away`   | `cubic-bezier(.33, .17, .67, .5)`  |
| `--mg-ease-enter`  | `cubic-bezier(.25, .1, .35, 1)`    |
| `--mg-ease-fill`   | `cubic-bezier(.4, 0, .2, 1)`       |
| `--mg-ease-resize` | `cubic-bezier(.4, 0, .1, 1)`       |

Springs are written as `<duration> linear(...)`; the duration is the whole curve, to its last
tiny wobble. Compare speeds by the time to 90%.

| Token                   | Duration | Use                                       |
| ----------------------- | -------- | ----------------------------------------- |
| `--mg-spring-press`     | 400 ms   | Press scale                               |
| `--mg-spring-pop`       | 450 ms   | Popovers, tips                            |
| `--mg-spring-dialog`    | 300 ms   | Dialog flip (slight overshoot)            |
| `--mg-spring-toast`     | 550 ms   | Toast rise and height                     |
| `--mg-spring-selection` | 500 ms   | Selected block of segments, tabs, sidebar |
| `--mg-spring-highlight` | 350 ms   | Menu hover highlight                      |
| `--mg-spring-thumb`     | 500 ms   | Switch knob                               |
| `--mg-spring-num`       | 535 ms   | Rolling numbers (no overshoot)            |

In JS, read these through `timingOf` in `lib/motion.ts` and call `el.animate` directly.

### What moves

- HeroUI buttons, filter chips, pager buttons and the view toggle scale to .97 when pressed
  (`mg-press`); in a segmented control only the selected block does, since the other items have
  no fill. Buttons inside a button group don't. Only the fill and border scale, never the text:
  they are drawn on `::before`, scaled through the registered property `--mg-press`.
- Hover colors change over 200 ms `ease`.
- Buttons whose text changes length (countdowns, a spinner appearing, a second confirmation)
  glide to the new width; wrap the content in `<span ref={useFitWidth()} className="mg-fit">` and
  set `data-fit="start"` (the end changes) or `"end"`.
- Selected blocks of segments, tabs and the sidebar slide to the new item, width included.
- Tab panels: the old panel leaves first, the new one enters, the frame's height glides.
- Popovers, selects and menus scale and fade in from their trigger; menu rows stagger in from the
  right with a blur; the hover highlight slides between rows and, coming back while it fades out,
  fades in again from where it was.
- Dialogs flip in from -10 deg with scale and blur (300 ms, slight overshoot); the backdrop only
  changes color. Dialogs and their backdrop leave in 200 ms `--mg-ease-soft`, starting from
  however they look at that moment. `lib/dialogExit.ts` handles every dialog's exit; dialogs
  don't write their own.
- Toasts rise from below by their full height; scale, blur and fade finish first. Closing shrinks
  and fades them in place. When a new one arrives the others glide to their new places. When a
  toast's content changes in place its height glides and the text is replaced at once.
- Switch knobs spring across and widen while held. Checkboxes scale their fill in from .7
  (300 ms `--mg-ease-fill`), then draw the check (300 ms `ease-out`, 200 ms later); unchecking
  takes the check away at once.
- The launch button's looks (launch, launching, running) cross-fade their fills in place, the new
  label rising in and the old one leaving upwards; its height glides when it appears or goes.
- Content and icon swaps cross-fade with scale and blur; a select's new value rises from below.
- Rolling numbers: live numbers shown on their own (overview cards, stat cards, "Showing N /
  total", pity counters, planner totals) roll digit by digit, up when growing, down when
  shrinking. First display, returning to a page, switching account or snapshot, a hidden window
  and reduced motion all show the number directly. Not used in grid cells, tables, long lists or
  countdowns.
- Pages rise in: cards float up from slightly below, smaller and blurred (about 480 ms, staggered
  by 70 ms). On a page switch the old page stays about 420 ms behind the new one, its cards
  blurring, shrinking and fading back. Both use CSS transitions with `@starting-style`, so a
  switch reversed halfway turns back smoothly.
- Theme switch: the new theme spreads from the theme button as a soft-edged circle, about
  650 ms, through a view transition.
- The logo animates while loading and when busy, then rests on its static form.

### What may animate

- `translate`, `scale`, `rotate` (including the dialog's 3D flip), `opacity`, colors,
  `filter: blur()`, `stroke-dashoffset`, and `@property`-registered custom properties.
- Width and height only in these places: the held switch knob, a button's changing text, the
  selected block's width, the menu highlight's height, the tab frame's height, a toast's height
  when its content changes, fold height, rolling number digits appearing, the sync panel
  summary's height, the launch button's when it appears or goes, and the height of the planner's
  side panels and of the Inventory page's pinned block as their lists change (the pinned block's
  also as the window's height changes its rows). Everything else leaves layout properties alone.
- Positions of highlights and selected blocks are measured in JS and written as `translate`.
- SVG details (stars, water glints, mist, logo parts) fade only through `fill-opacity` /
  `stroke-opacity`. Logo movement uses SMIL, never CSS transforms.
- Springs are `linear()` curves; hand-made tweens never use a linear easing.
- Nothing loops while idle. Spinners spin only while busy.

### Hard rules

1. **Glass**: see [Glass](#glass). To animate a glass card, animate the card itself. In tab
   panels and folds the cards fade and blur on their own and the frame animates height at most.
   Popovers, menus and dialogs put the glass and the animation on the layer HeroUI animates,
   never on the positioning wrapper.
2. **No pixel jump**: when an element moves and also blurs or scales, the blur and scale finish
   before the movement does (for example 160 ms of blur in a 300-480 ms move), with separate
   `scale` and `translate` properties. Chromium draws a blurring element on whole pixels and
   snaps when the blur ends. After an animation no `filter` stays on the element.
3. **Reduced motion means none**: with the motion switch off or the system asking for reduced
   motion, everything shows its final state at once: no fades, no blur, exits unmount
   immediately, no press scale. CSS motion lives inside the reduced-motion guard; JS motion
   checks the same condition and writes the end state.

### Implementation

- Inside `:has()` write only class names and states such as `:hover`. With an attribute, a bare tag
  or `:not()` in its argument, Chromium restyles the whole page whenever an element is added or
  removed; with `data-hovered` and the like, at every hover and press too. `index.css` therefore
  imports HeroUI's stylesheets one by one, for the components in use.
- Overrides go in `@layer components` inside the reduced-motion guard, written in `index.css`,
  `controls.css` or `heroui-overrides.css`. A stylesheet a page imports never names a layer: it is
  bundled first, and a layer named there first drops below Tailwind's base, so every HeroUI
  component loses its look. HeroUI's internal class
  names, variables and data attributes may be used only in `heroui-overrides.css` (and the toast
  rules in `index.css`), listed in that file's header for checking on each HeroUI upgrade.
- Height animations on flex children go through `lib/useHeightGlide.ts`; a panel whose list grows and
  shrinks uses `lib/useListGlide.ts` on top: it glides to its height, new items (`data-glide`) fade
  up, ones gone fade out in place and the rest slide.
- Content that arrives as a whole (a tab panel, an opened fold, a swapped block) marks itself
  `data-arriving` (TabFrame uses `data-entering`) so its `data-rise` rows don't rise again.
- New glass inside a tab panel must carry the `glass` class, so TabFrame animates it on its own.
