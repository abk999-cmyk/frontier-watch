# Frontier Watch: design & code conventions (Night Edition)

Frontier Watch is Abhinav's AGI observatory. The design is **Night Edition**: a calm, editorial dark theme. It has a graphite ground, hairlines instead of glass, and one type family. The five lab colours are the only saturated hues in the data, and the lime **signal** colour means "now" and nothing else. Every agent building UI in this repo follows this file.

The spec is the Night Edition design canvas (published at https://claude.ai/artifact/AbPA72UZw71CiucjjFsduu). Its artboards are `Visual-system`, `IA-map`, `Main` (Now), `Models`, `Trends`, `Forecasts`, `Overview-phone`, `Overview-phone-scrolled` and `Models-phone`. Treat them as design references, not code to paste. Where this file and a mockup disagree, this file wins.

## Stack
- React 19 + TypeScript (strict), Vite, Tailwind v4. Tokens and type classes are in `src/styles/theme.css`.
- Charts: **ECharts 6**, always through `src/charts/EChart.tsx` (see Charts).
- 3D: `@react-three/fiber` + drei, always through `src/components/three/Lazy3D.tsx`, with at most one WebGL moment per page.
- Motion: CSS transitions on `transform`/`translate`/`opacity`, under 200 ms. No animation library (`motion` is uninstalled).
- Data: hooks in `src/lib/data.ts` read JSON from `public/data/` with React `use()`, always under `<Suspense>` (sections are already wrapped). Types are in `shared/types.ts`.

## Information architecture
Five sections plus one utility page. Routes are hashes: `#<id>`, with an optional `?query` owned by the section (e.g. `#sources?host=arxiv.org`).

| id | Label | Answers | Was | Entry file · folder |
|---|---|---|---|---|
| `now` | Now | Where are we on the road to AGI? | new (home) | `src/tabs/NowTab.tsx` · `src/tabs/now/` |
| `models` | Models | Who leads, on what? | Benchmarks | `src/tabs/BenchmarksTab.tsx` · `src/tabs/bench/` (+ `src/components/ModelDrawer.tsx`) |
| `trends` | Trends | How fast is it moving? | Charts Lab | `src/tabs/ChartsTab.tsx` · `src/tabs/charts/` |
| `forecasts` | Forecasts | Are the forecasts right? | Timelines | `src/tabs/TimelinesTab.tsx` · `src/tabs/timelines/` |
| `log` | Log | What happened, with evidence? | Countdown (evidence feed, discoveries, breakthroughs) | `src/tabs/LogTab.tsx` · `src/tabs/log/` |
| `sources` | Sources (utility) | Where does each number come from? | References | `src/tabs/ReferencesTab.tsx` · `src/tabs/references/` |

- Old hashes redirect in place with `history.replaceState`, keeping the query: `#alan`→`#now`, `#benchmarks`→`#models`, `#charts`→`#trends`, `#timelines`→`#forecasts`, `#references`→`#sources`. Unknown hashes show Now.
- Sources is reached from the header's Sources button, ⌘K / Ctrl+K, the footer, and every chart's source line. It isn't in the five-section nav.
- Cut: the header ticker (its numbers are the four vitals on Now) and the starfield.
- Renaming an entry file (e.g. to `ModelsTab.tsx`) only needs `TAB_CODE` in `src/lib/data.ts` updated.
- Sub-routes live in the section's own query: `#trends?s=cost`, `#trends?s=capability&m=bench&b=arc-agi-2` (Capability's measure `m`, index `i` and benchmark `b`; each change pushes a history entry), `#models?view=matrix`, `#sources?host=…`, `#log?preset=countdown&q=…` (Sources and Log keep their search and filters in the URL with `history.replaceState`, so a reload or a shared link keeps them). Selecting the current section again (its nav link, its key, the Sources button) goes to its root.

## Tokens
Use the Tailwind classes. In inline styles and SVG use the CSS variables. In canvas/WebGL (ECharts, three) use `useTokens()` from `src/lib/tokens.ts`.

| Role | CSS var | Tailwind | Dark | Light |
|---|---|---|---|---|
| ground (page) | `--ground` | `bg-ground` | `#0c0e12` | `#f7f7f5` |
| surface (controls, sheets) | `--surface` | `bg-surface` | `#12151b` | `#ffffff` |
| surface-2 (tooltips, active chips) | `--surface-2` | `bg-surface-2` | `#181c23` | `#f0f0ec` |
| line (hairlines, active segment) | `--line` | `border-line`, `bg-line` | `#232831` | `#e2e2dc` |
| line-2 (control borders, table header rule) | `--line-2` | `border-line-2` | `#2f3540` | `#cfcfc8` |
| line-soft (rows inside dense tables) | `--line-soft` | `border-line-soft` | `#1c2027` | `#ebebe6` |
| ink (text) | `--ink` | `text-ink` | `#eef1f5` | `#111318` |
| ink-2 (secondary, 9.0:1) | `--ink-2` | `text-ink-2` | `#aab2bf` | `#454b56` |
| ink-3 (captions, 5.5:1) | `--ink-3` | `text-ink-3` | `#808998` | `#646a75` |
| signal = "now" | `--signal` | `text-signal`, `bg-signal` | `#c6f432` | `#4d7c0f` |
| hover fill | `--hover` | `hover:bg-[var(--hover)]` | `#161a20` | `#efefea` |
| chart grid / axis | `--grid` / `--axis` | (charts only) | `#1c2027` / `#2f3540` | `#ebebe6` / `#cfcfc8` |

- **Lab palette, always colour plus shape** (`src/lib/labs.ts`):

  | Lab | Shape | Dark | Light |
  |---|---|---|---|
  | OpenAI | ● | `#199e70` | `#1baf7a` |
  | Anthropic | ◆ | `#d95926` | `#eb6834` |
  | Google | ▲ | `#3987e5` | `#2a78d6` |
  | xAI | ■ | `#c98500` | `#eda100` |
  | Chinese labs | ⬟ | `#d55181` | `#e87ba4` |

  Use `var(--lab-<group>)` / `labVar(g)` / `t.lab[g]` for the colour. The shape comes from `<LabMark>` in HTML, `LAB_META[g].symbol` in ECharts (the ⬟ pentagon is a `path://` symbol), and `LAB_PATH[g]` for custom SVG.
- **Text never wears a lab colour.** Labels and values stay ink; the mark next to them carries identity.
- **Signal means "now".** Use it for the current value, today's marker, the countdown ring and the live dot, and for nothing else: not for selection, focus, buttons, links or "good". Selected and active states use ink: an ink outline, an ink fill with ground text, or a `line` fill.
- **The one other sanctioned use of signal: an "achieved" ASI indicator.** Every ASI status display (Now's ring, Log's checklist, feed tags, filter lists) uses the one mapping in `src/lib/asi.ts` (`ASI_STATUS`, drawn by `<AsiMark>`): achieved = a large filled signal disc, partial = a smaller filled ink-2 disc, not yet = a hollow ink-3 ring, always with the status word next to it. Don't use the status colours (`--good`, `--warn`) for ASI status.
- Copy never names the signal colour ("the lime line"): it is dark green in the light theme. Say "the coloured line" or name what it marks.
- **Status colours** (`--good --warn --serious --critical`) are for state badges only, always with a word or an icon (`<Tag tone="good">achieved</Tag>`).
- The pre-redesign aliases (`--bg`, `--text*`, `--accent*`, `--glow-*`, `--surface-3`, `bg-accent`, `.kicker`, `.panel`, the deprecated `Tokens` fields) are deleted. Use the names above.

## Type scale: 8 sizes
Geist for everything, Geist Mono for axis ticks and table numbers where alignment matters. Use the classes; don't hand-set `text-[Npx]` in new code (exceptions below).

| Class | Desktop (≥ 640px) | Phone | Use |
|---|---|---|---|
| `t-display` | 54/58, 600, −0.035em | 28/32 | The Now headline only |
| `t-vital` | 40/44, 600, −0.03em | 28/32 | Hero numbers (`<Vital>`) |
| `t-title` | 36/42, 600, −0.02em | 28/34 | Section page title (`<PageHeader>`) |
| `t-heading` | 28/34, 600, −0.02em | 20/28 | Block heading (`<Section>`) |
| `t-subhead` | 20/28, 600 | 20/28 | List figures ("Projected 16 Mar 2027"), chart and sheet titles |
| `t-body` | 15/24 | 15/24 | Text, table cells (the `body` default) |
| `t-small` | 13/20 | 13/20 | Labels, captions, controls, source lines |
| `t-mono` | Geist Mono 12/16 | same | Axis ticks, compact numeric annotations |

- **No letter-spaced caps labels.** A label is plain 13px sentence case (`t-small text-ink-2`, or `text-ink-3` for quieter ones). No `uppercase`, no `tracking-[0.1…]`, no hex colours in `src/tabs` (use tokens).
- `t-lede` (18/28, 15/24 on phones) is the one sanctioned extra, for the hero lede on Now and Forecasts.
- Allowed exceptions: 12px secondary lines inside table cells and tags (`text-[12px] leading-4`), 14px dense table cells (`DataTableNE dense`), the Now ring's centre number (72px, 44px on phones).
- Hero numbers use proportional figures. Use `tnum` only in tables and aligned columns.
- Dates follow the mockups: "18 Dec 2026", "18 Dec", "Dec 2026". Use `dayMonthYear`, `dayMonth` and `monthYear` from `src/lib/format.ts`.

## Space, radii, surfaces, motion
- Spacing steps are 4 · 8 · 12 · 16 · 24 · 32 · 48 · 88 (Tailwind `1 2 3 4 6 8 12 [88px]`).
- Radii are 8 for controls (`rounded-[8px]`), 12 for sheets and cards (`rounded-[12px]`), and full for chips.
- **Hairlines instead of boxes.** Big reading surfaces (tables, feeds, lists) sit on the ground, with rows separated by `border-line` (or `border-line-soft` inside dense tables). A card (`bg-surface border-line rounded-[12px]`) is only for a genuinely self-contained module.
- No `backdrop-filter`, glass, glow, shadows on cards, gradients on text, marquees or starfields.
- Transitions: ≤ 180 ms, on transform/translate/opacity, plus `transition-colors` on controls. The section switch is a 160 ms fade.

## Page anatomy
```
<Page>                                  ← vertical rhythm: 48px phones, 88px from lg
  <PageHeader title lede actions/>      ← one headline per page (Now uses size="display")
  <Section title lede actions>          ← unboxed block: heading + one line + content
    <ChartFrame … source table={…}>     ← every chart
    <DataTableNE …/> / hairline lists
  </Section>
</Page>
```
- The shell gives you the header, the max width (`max-w-[1280px]`, `px-5 md:px-6 lg:px-10`), the top padding, the footer and the phone tab bar. Your default export renders `<Page>` as its root.
- **No layout shift (CLS < 0.02 on every section).** `<main>` is at least a screen tall and the footer renders with the section (not under the loading skeleton), so a section finishing its load moves nothing visible. Inside a section, give async blocks a skeleton of their real height, and keep shell controls at a stable size (the header's "Data as of" has a same-width placeholder; the phone top bar's icons don't move when a section fills `<TopBarSlot>`).
- Rhythm: the `<PageHeader>` and the page's first controls row sit 24px apart (`flex flex-col gap-6`); blocks below follow `<Page>`'s 48/88px rhythm.
- Two-column blocks use wrapping flex, as in the mockups: `flex flex-wrap gap-12` with a main column `flex-[999_1_640px] min-w-0` and a side column `flex-[1_1_320px] min-w-0`. They stack on narrow screens with no breakpoint logic.
- Controls sit in one row above the chart or table (inside `ChartFrame` `lead`/`actions` or `Section` `actions`), never inside the plot.
- **Filters:** one `<FiltersButton>` (with the active count) opens one `<FiltersSheet>`, plus at most three preset chips and a search box visible. Don't add rows of always-visible dropdowns. Below the controls, show `<ActiveFilters>` pills with the result count ("23 of 98 models").
- **Filters placement:** search and presets on the left; the Filters button opens the right-hand group of the controls row (then view toggles: Columns, Group by, Chart | Table). Desktop size `md`; on phones the page's main Filters button moves to the top bar (`<TopBarSlot>`, size `sm`) and the in-page copy is `max-md:hidden`. Secondary per-block filters (e.g. Forecasts' track, medians, AI 2040) stay in the block, `md`.
- **Counts say what they count, and agree.** Models counts benchmarks everywhere ("Full matrix · 132 benchmarks", "74 of 132 benchmarks"; HLE's three matrix columns are one benchmark), "published results" are score rows (4,178), and the matrix's "cells with a score" are model × benchmark cells (each shows the best of its results). The matrix opens on the groups and benchmarks the newest models report (`orderByRecentData` in `src/tabs/bench/columns.ts`; "By group" in Columns restores the fixed order) and hides columns empty for the models in view.
- **Source lines:** every chart and data block ends with `<SourceLine>` (via `ChartFrame source`), deep-linked with `sourcesHref()`. Use nav ids for `section` (`'models'`, `'trends'`, `'forecasts'`, `'log'`).
- **Empty or partial data:** use `<EmptyState>` with an honest message ("No models match these filters", "Curated file missing: data/curated/x.yaml") and a fix (Clear filters). Never crash; guard every optional field.

## Phone rules (< 768px; `md:` is the desktop switch)
- Shell: a 52px top bar (wordmark on Now at the top, the section name otherwise; padded by `safe-area-inset-top` for home-screen installs) and a fixed 56px bottom tab bar with the five sections, above the home-indicator inset. Content already has bottom padding for it (56px + the inset), and the body is padded by the left/right insets for a landscape notch.
- Put the section's main control (usually Filters) in the top bar with `<TopBarSlot>`. Render the desktop copy in the page with `max-md:hidden`.
- Tap targets are ≥ 44px on touch (`pointer: coarse`), without changing what desktop draws:
  - The shared primitives already do it (SegmentedControl, Chip, Button/LinkButton, FiltersButton, the filter kit, InfoTip, SourceLine's link, DataTableNE's sort headers).
  - For your own small controls add the `hit` class (theme.css): an invisible 44 × 44px `::after` centred on the control. It needs no `overflow: hidden` on the control itself; inside a scroller, give the scroller `hit-room`. Controls stacked edge to edge (list rows, wrapped chips) can't each have 44px of slop: use `pointer-coarse:min-h-11` on rows, and `pointer-coarse:gap-y-3` (chips) or `gap-y-6` (text links) on wrapped rows.
  - A dense two-line row with a title link and a second control (Sources): stretch the title link over the row on touch (`pointer-coarse:after:absolute after:inset-0` on a `relative` wrapper) and give the second control `hit`.
- Sheets become bottom sheets automatically.
- Keep phone pages short: paginate long lists (Sources shows 30 rows, Log 20), and fold supporting blocks behind `<MoreOnPhone>` (Forecasts' "More on the medians", Sources' feeds and citation text).
- Must work at 375px: no horizontal page scroll. Wide tables scroll inside their own wrapper (`DataTableNE` does this), or switch to a phone list (see Models-phone: rank, name + lab line, a value bar, the number).
- Drop secondary columns and copy on phones rather than shrinking type below the scale.

## Primitives: `src/components/ne` (import from `src/components/ne/index.ts`)
- `Page({ children })`: the root of every section, with vertical rhythm.
- `PageHeader({ title, lede?, eyebrow?, live?, actions?, size?: 'title' | 'display' })`: h1 + lede. `live` puts the signal dot before the eyebrow.
- `Section({ title?, lede?, actions?, id?, level?: 2 | 3, children })`: unboxed block (Heading, or Subhead for `level={3}`).
- `SourceLine({ children, href? })`: "Source: … · All sources →".
- `Vital({ label, value, unit?, sub?, source?, href?, onClick? })` and `VitalGrid({ cols?: 2 | 4, children })`: hero numbers in a hairline grid (two columns on phones).
- `LabMark({ group, label?: true | ReactNode, dim? })`: the lab's coloured shape (SVG, 0.75em), optionally with an ink label.
- `Aka({ list, className? })`: a model's internal name (`Model.aka`, from `data/curated/internal-names.yaml`) in quiet 13px ink-3 right after its consumer name; renders nothing without one. Unconfirmed names read "Orion, reported". Use it wherever a table or sheet names a model; charts use the pure helpers in `src/lib/aka.ts`. The evidence shows only in the model sheet.
- `GlyphMark({ glyph, color, dim? })`: a shape mark from a text glyph. The lab shapes (● ◆ ▲ ■ ⬟ ▪) draw as the same SVG as `LabMark` (a Unicode ◆ at 11px shrinks to a dot); other glyphs draw as text. The filter kit uses it for `Option.color` + `glyph`.
- `AsiMark({ status, label? })`: an ASI indicator's status as form + colour, from `src/lib/asi.ts` (see Tokens).
- `SegmentedControl({ options: {value,label,title?}[], value, onChange, size?: 'md' | 'sm', label })`: mutually exclusive views. `md` is 32px, `sm` 26px (the Chart | Table toggle); both tap at 44px on touch. A control wider than its column scrolls inside its own wrapper.
- `Button({ variant?: 'primary' | 'secondary' | 'ghost', size?: 'md' | 'sm', …button props })`, `LinkButton({ href, … })`, and `buttonClass()`. `md` is 40px, `sm` 36px (44px hit boxes on touch). Use at most one primary per view.
- `Tag({ children, tone?: 'neutral' | 'good' | 'warn' | 'serious' | 'critical' })`: a small hairline tag ("no results yet", "on tap"). A row shows at most one tag inline; fold the rest into a "+N" tag (Models leaderboard) rather than wrapping.
- `Chip` (from `ui/Chip`): a 32px toggle pill. With `lab={g}` (or legacy `color` + `glyph`) it's a lab chip with the lab's SVG shape (off = dashed, dimmed mark); without, a preset chip (on = ink outline).
- `MoreOnPhone({ title, sub?, children })`: on phones, a secondary block folded behind one row with a Show button; desktop renders it as is.
- `FiltersButton({ count?, onClick, label?, size?: 'md' | 'sm', expanded? })`, `FiltersSheet({ open, onClose, presets?, preset?, onPreset?, activeCount?, onClearAll?, resultLabel?, children })` and `FilterField({ label, hint?, children })`. Inside the sheet, use the inline filter-kit panels: `MultiSelectList`, `DatePanel`, `RangePanel`, `ToggleFilter`, `SearchInput`.
- `Sheet({ open, onClose, title?, eyebrow?, description?, side?: 'auto' | 'right' | 'bottom', width?, footer?, children })`: the modal for details and filters. `auto` is a bottom sheet on phones and a right side sheet from md. Esc closes the topmost layer only, focus is managed, and the page behind doesn't scroll.
- `ChartFrame({ title?, lede?, lead?, actions?, table?: () => ReactNode, view?, onViewChange?, source?, sourceHref?, children })`: wraps every chart. Giving it `table` adds the Chart | Table toggle. `lead` holds left-side controls (e.g. Trends › Capability's Measure picker): with it, the title block sits on its own line and the controls row is `lead` on the left, `actions` + the toggle on the right; from md the right-hand group stays on one line and the lead shrinks and wraps first. Without it the header is unchanged (title left, actions right).
- `SourceLine` drops a trailing full stop from its text, so a source written as a sentence never reads "… 2023. · All sources".
- `DataTableNE({ columns: ColumnNE[], rows, rowKey, caption?, empty?, initialSort?, searchable?, maxHeight?, minWidth?, dense?, onRowClick? })`: hairline table. A `ColumnNE` has `{ key, label, sub?, numeric?, align?, width?, render, sort?, text?, rowHeader? }`.
- A hand-built `.ne-table` in the page flow can pin its header row under the site header with `<thead data-sticky="page">` (from lg, where it must fit its column: its wrapper can't be a sideways scroller there, so use `overflow-x-auto lg:overflow-x-visible`). The Models leaderboard does.
- `EmptyState({ title, children?, action?, minHeight? })`.
- `TopBarSlot({ children })`: portals into the phone top bar.
- `sourcesHref({ q?, host?, section?, kind? })` builds a Sources deep link. Use it for `sourceHref`.
- Icons: `Logo`, `SearchIcon`, `MoonIcon`, `SunIcon`, `SectionIcon` (shell), `CloseIcon`, `FilterIcon`.

What's left in `src/components/ui/`: `basic.tsx` (`Skeleton`, `TabSkeleton`, `ErrorBoundary`; in the shell bundle), `Chip.tsx`, and `misc.tsx` (`InfoTip`, a flat hover/focus explainer; its trigger is an SVG "i" in a hairline circle, since a 10px text "i" reads as "1"). The legacy `Panel`, `Segmented`, `Stat`, `Drawer` and `Legend` are deleted: use `Section`/hairlines, `SegmentedControl`, `Vital`, `Sheet` and direct labels.

**Reuse, don't reinvent.** If a primitive is missing something, add a prop in your own folder's wrapper and mention it in your report. Don't fork the primitive.

## Charts
- Pass `option={(t) => ({…})}` memoised with `useCallback`; `t` is `Tokens` (`t.ink*`, `t.line*`, `t.grid`, `t.axis`, `t.signal`, `t.lab[g]`, `t.font`, `t.mono`, `t.size`).
- The wrapper's base (`withBase` in `EChart.tsx`) already applies:
  - hairline axes and a recessive grid
  - Geist Mono 12 ticks
  - a flat `surface-2` tooltip with a `line-2` border, 8px radius and no shadow, confined to the chart; on touch screens it opens on tap and closes on a tap outside the chart or on scroll; smaller on phones
  - 13px legends
  - 180 ms animations

  Override only what's chart-specific.
- **One y-axis per chart.** No dual axes: use two charts, or index to a common base.
- Lab series: `color: t.lab[g]` plus `symbol: LAB_META[g].symbol` (colour and shape). Frontiers are step lines (`step: 'end'`). Lines are 2px; markers are ≥ 8px.
- Direct-label line ends. Add a legend only when the labels can't fit.
- Projections are dashed, with low-opacity bands, labelled "projection", and **off by default**.
- Every numeric chart has a Table twin (`ChartFrame table`) and a source line (`ChartFrame source` + `sourceHref`).
- Tooltips: the bold first line is the model or series; the second line is date · metric value (interval), e.g. "11 Dec 2026 · ECI **174.7** (171.0–178.9)".
- ECharts clears its container, so never render React children inside the chart div.

## Data
- Hooks in `src/lib/data.ts`:
  - First paint: `useSummary` (shell only), `useOverview` (Now), `useLeaderboard` (Models), `useBreakthroughs` (Log, with `alan.json`; also Trends › Science).
  - Full bundles: `useCore`, `useScores`, `useTrends`, `useCharts` (Trends' cost, spending and longevity panels), `useTimelines`. Log reads `alan.json` with `load()` directly, so it can start both of its files before suspending.
- **`overview.json`** (about 11 KB, 4 KB gzipped; type `OverviewData`): everything Now shows.
  - `asOf`: the build date, also the "now" for the lag.
  - `vitals`:
    - `eci`: value, interval, model, labGroup, date, `delta12m`, `before`
    - `metr`: minutes, model, date, `doublingMonths` (`frontierDoubling` in `src/lib/frontierStats.ts`: the frontier since 2024, the same fit as Trends' METR callout)
    - `lag`: weighted-median months, `atLeast`, counts (computed with `src/tabs/timelines/lag.ts`)
    - `asi`: counts
  - `agi`: value, lastUpdate, history as [date, value] at each change.
  - `asi[50]`: `{id, label (short keyword), status, phase}`.
  - `frontierByLab`: per-lab ECI step series `[date, eci, name]` from 2024.
  - `leaders`: the best ECI model per lab.
  - `changes`: up to 8 `ChangeEvent`s: 3 releases, the 2 most significant breakthroughs of the last 30 days (checked ones first), and the latest countdown move, ASI-evidence entry and AI 2027 change. Each is `{date, precision, kind, title, summary?, url?, labGroup?, modelId?}`.
  - `watch`: `WatchItem`s (projected, medians, overdue, forecast), e.g. the superhuman-coder projection, the authors' medians, overdue proxies and Metaculus LEV.
- **`leaderboard.json`** (about 29 KB raw; type `LeaderboardData`): `totals`, the 8 headline `benchmarks` (ECI, FrontierMath T4, ARC-AGI-2, ARC-AGI-3, SWE-bench Pro, Terminal-Bench 4.1, HLE (no tools), GPQA Diamond (saturated)), and **every registry model** (flagships and variants), newest first.
  - Each model row has `{id, name, lab, labGroup, released, datePrecision?, tier, status, pretrain, openWeights, vector?, scores}`. `tier` is `flagship` | `variant` (the "Flagships" filter); `vector: true` marks a model that introduced a new scaling vector (details in `core.json` → `scalingVectors`).
  - `scores` is aligned with `benchmarks`. Each cell is `null` or `{v, lab?: true, sota?: true}`: the best score across effort levels, `lab` flags a lab-reported number, and `sota` a new state of the art at release (it beat every registry model released before it on that column).
- **`breakthroughs.json`** (about 90 KB gzipped; type `BreakthroughsData`): `{generatedAt, breakthroughs: BreakthroughRow[]}`, the curated AI-assisted results from `data/curated/breakthroughs.yaml`, with only the fields Log and Trends › Science read (`id, date, datePrecision?, title, domain, field?, system?, model?, modelId?, org?, significance, verification, autonomy?, problem?, tags?, alanRef?, summary?, url`); empty optional fields are omitted. It is no longer part of `charts.json`, so Log never loads `charts.json` and Trends' other panels don't download the breakthroughs.
- **`charts.json`** (about 51 KB gzipped): `capex`, `commitments`, `lev`, `survival`, `inferenceCost` and `lifeExpectancy` for Trends' cost, spending and longevity panels.
- `overview.json` and `leaderboard.json` are built in `scripts/lib/first-paint.ts` (pure, tested) and called from `scripts/build-data.ts`, which also writes `breakthroughs.json` directly. To change their shape, edit the type in `shared/types.ts` and the builder together, then run `npx tsx scripts/build-data.ts --strict` (0 issues) and `npm run build:refs`. The builder imports `src/lib/fit.ts`, `src/lib/scores.ts`, `src/lib/format.ts`, `src/lib/labs.ts`, `src/lib/frontierStats.ts`, `src/tabs/timelines/lag.ts` and `src/tabs/timelines/forecasts.ts`: keep those pure (no DOM or React imports). If you move them, update the imports.
- `TAB_DATA` in `data.ts` lists what each section fetches with its code on hover/touch/focus: Now `overview`, Models `leaderboard` (the matrix loads `core` + `scores` on demand), Trends `core` + `trends` (`charts` is prefetched at idle on capable devices), Forecasts `timelines`, Log `alan` + `breakthroughs`, Sources `references`. Keep it in step with what each page reads before its first paint.

## Filters: use the kit, don't hand-roll
Abhinav wants comprehensive filters wherever there's a list, table or feed. The visible surface is one Filters button and a sheet.
- Components (`src/components/filters/Filters.tsx`):
  - Popover trigger: `MultiSelect` (on `FilterButton` + `Popover`), for a desktop toolbar where a single control is clearer than the sheet (the model sheet's benchmark picker). `SingleSelect`, `DateFilter` and `RangeFilter` are deleted: use a `SegmentedControl`, or the panels inside a `FiltersSheet`.
  - Inline panels for sheets: `MultiSelectList`, `DatePanel`, `RangePanel`.
  - `ToggleFilter`, `SearchInput`, `ActiveFilters`.
  - `MultiSelectList({ options, value, onChange, searchable?, autoFocus? })`: the search box shows past 8 options (or with `searchable`). `autoFocus` defaults to true (right for a popover); a sheet that hosts several lists passes `autoFocus={false}`. A list behind a reveal/disclosure the user opened may keep it.
  - `DatePanel` lays its presets beside the calendar only when its container is ≥ 480px (a container query), so it fits a 440px `FiltersSheet` with two months side by side; phones get one month. Its From/To fields are typed in the site's date style ("18 Dec 2026", via `DateField`), never the browser's mm/dd/yyyy `<input type="date">`. Use `DateField` for any other typed date (Models' release dates). Pass a short `presets` list (four) where the default nine make a sheet long (Log).
  - `Option` takes a mark: `color` + `glyph` (drawn with `GlyphMark`) or any node as `mark` (Log passes `<AsiMark>`).
- Pure helpers (`src/lib/filters.ts`): `matchDate`, `inRange`, `matchAny`, `textMatch`, `highlightParts`, `countBy`, `hostOf`, `summarizeDate`, `isDateActive`, `isRangeActive`, and the table helpers `sortRows`, `nextSort`, `searchRows`.
- Pattern:
  1. One state object per view.
  2. Filter in `useMemo`.
  3. Compute facet counts from the unfiltered items.
  4. Every filter is clearable from its pill.
  5. An empty result shows `<EmptyState>` with a "Clear filters" button.

## Routing, keys and cross-links (`src/lib/ui-state.ts`)
- `setTab(id, query?)` pushes a history entry and scrolls to the top. A plain `<a href="#trends">` also works. Selecting the current section with a different query (e.g. the Trends link while on `#trends?s=cost`) pushes the bare hash and dispatches a `hashchange`, so the section's own listener re-reads its query.
- `useTab()` returns the current section. `openModel(id)` opens the model sheet from anywhere.
- `sourcesHref({…})` builds a Sources deep link.
- Keys: 1–5 switch sections (ignored while typing or while a sheet or popover is open). ⌘K / Ctrl+K opens Sources; on Sources it pushes nothing and leaves `#sources?…` alone, and `RefList` focuses and selects its search box (it also focuses it on arrival with a fine pointer). Esc closes the topmost sheet or popover. Register custom layers with `useEscape(open, onClose)` from `src/lib/layers.ts`, not your own `keydown` listener.
- In-page anchors (`id`) land below the sticky header automatically.

## Files & ownership
The redesign was built by a foundation agent and five section agents in parallel, then integrated. The tree is now maintained as a whole; the split below is where things live, and the review boundary for changes.
- **Shared (foundation):**
  - `src/styles/theme.css`, `src/lib/tokens.ts`, `src/lib/theme.ts`
  - `src/charts/EChart.tsx` (+ `echartsCore.ts`)
  - `src/components/ne/*`, `src/components/ui/*`, `src/components/filters/*`, `src/components/Header.tsx`
  - `src/App.tsx`, `src/main.tsx`, `src/lib/ui-state.ts`, `src/lib/layers.ts`, `src/lib/data.ts`
  - `shared/types.ts`, `scripts/build-data.ts`, `scripts/lib/first-paint.ts`, `index.html`, `vite.config.ts`
  - Shared pure helpers: `src/lib/format.ts` (incl. `round1`/`fixed1`, the one-decimal rounding for figures shown in more than one place, e.g. ECI and its interval), `filters.ts`, `fit.ts`, `scores.ts`, `labs.ts`, `perf.ts`, `benchGroups.ts` (benchmark group names for Models and Trends), `frontierStats.ts` (lead changes over the last 6 months and frontier doubling times, so Now and Trends state the same numbers)

  Changing a shared file means checking every section that uses it (tsc, tests, and a look at each page), and keeping this file in step.
- **Section folders:** `src/tabs/now/`, `src/tabs/bench/` (Models), `src/tabs/charts/` (Trends), `src/tabs/timelines/` (Forecasts), `src/tabs/log/` (Log), `src/tabs/references/` (Sources). A section doesn't import from another section's folder; anything two sections need moves to `src/lib/` (as `benchGroups.ts` did) or `src/components/`.
- `src/components/ModelDrawer.tsx` is Models' sheet, opened from anywhere with `openModel(id)`; it loads on first open. Nothing else imports from it.
- 3D scenes (`src/components/three/`): `CapabilitySpace.tsx` and `BenchSkyline.tsx`, both mounted only by Trends › Explore in 3D through `Lazy3D.tsx`.
- Pure math goes in `src/lib/` (or the section folder) with vitest tests next to it (`*.test.ts`).
- Deleted in the redesign (don't resurrect): `src/tabs/AlanTab.tsx` and `src/tabs/alan/*` (now `LogTab.tsx` + `src/tabs/log/`), `src/components/GaugeSvg.tsx`, `src/components/three/AgiOrb.tsx`, `AsiConstellation.tsx`, `SpaceBackground.tsx`, `src/components/ui/Panel.tsx`, `Segmented.tsx`, the legacy `Stat`/`Drawer`/`Legend`, the popover `SingleSelect`/`DateFilter`/`RangeFilter`, the old Charts Lab and Timelines panels (`ProjectionPanel`, `cbUi`, `DriftPanel`, `LagMeter`, `ProxyTable`, `TrackPanel`, `Composition`), and the `motion`, `@react-three/postprocessing` and `postprocessing` packages.

## Performance rules (binding)
Abhinav wants the site "super fast and smooth", especially on phones.

**Initial load stays light**
- The index chunk is ~74.4 KB gzipped (react + react-dom + scheduler are ~95% of it; the shell's own code is ~28 KB of source; check with `npm run build`). It must not grow.
- No three.js, ECharts, `motion`, filter kit or `ne` primitives in the initial bundle. The shell imports only `ne/icons.tsx`, `lib/theme.ts`, `lib/layers.ts`, `lib/ui-state.ts`, `lib/data.ts` and `ui/basic.tsx`.
- Don't import `lib/format.ts`, `lib/tokens.ts` or the `ne` barrel from the shell: a shared module that lands in the index chunk drags all its exports with it.
- The shell reads only `summary.json`. Never load the section bundles (`scores`, `trends`, `alan`, `timelines`, `charts`, `breakthroughs`…) from the shell.
- First paint per section reads its small bundle (Now: `overview.json`; Models: `leaderboard.json`). Load big bundles when a view that needs them opens.
- The model sheet loads on first open.

**3D**
- three.js loads only in Trends › Explore in 3D, after a tap. Nothing else may import from `src/components/three/` except through `Lazy3D` or a lazy import.
- At most one WebGL moment per page, through `src/components/three/Lazy3D.tsx`, with an SVG first paint that is also the low-power version.
- Lazy3D mounts near the viewport during idle time, and the render loop pauses (`frameloop="never"`) off screen or when the tab is hidden.
- Use `DPR` and `LOW_POWER` from `src/lib/perf.ts`. On `LOW_POWER` (touch-first, ≤ 4 cores, ≤ 4 GB RAM or Data Saver): no post-processing, no MSAA, SVG instead of WebGL, and secondary 3D only loads on tap.

**Charts:** always `src/charts/EChart.tsx`. ECharts is its own chunk, and each chart initialises within ~400px of the viewport.

**Effects**
- No `backdrop-filter` anywhere (no `backdrop-blur` classes either).
- No starfield, ticker, marquee or glow.
- Animate only `transform`/`translate`/`opacity`, under 200 ms. No `filter` animations, and no width/height/top animations.
- Skeletons pulse opacity (`.shimmer`), not a moving gradient.

**Big lists and grids:** window them. The benchmark matrix renders only the rows and columns on screen (`src/tabs/bench/virtual.ts`). Feeds paginate.

**Data:** JSON URLs carry `?v=<build id>` and are cached as immutable (`vercel.json`). `prefetchTab()` starts a section's code and data on hover, touch or focus of its link. First paint never loads `scores.json` (Now, Models, Log) or `charts.json` (Log).
