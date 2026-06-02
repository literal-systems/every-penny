# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

A client-side **FIRE (Financial Independence / Retire Early) planner**. No build step, no dependencies, no backend — plain HTML/CSS/JS files opened directly in a browser. State is persisted entirely in `localStorage`.

Currency is the **Indian numbering system** (lakh/crore grouping, `₹` symbol). Percentages use `.` as the decimal point.

## Running & checking

- **Run**: open `index.html` in a browser. Pages link to each other by relative filename, so opening from disk works. If `localStorage` doesn't persist (some browsers treat `file://` as opaque, notably Safari), serve over HTTP: `python3 -m http.server` then visit `http://localhost:8000`.
- **Syntax-check JS** (there is no test suite): `node --check <file>.js`. Run this on every `.js` file you touch before considering work done.

## Architecture

Four pages, each `<page>.html` + `<page>.js`, all loading the shared `config.js` **first**:

| Page | Files | Purpose |
|------|-------|---------|
| Dashboard | `index.html`, `app.js` | Inputs (age, net worth, savings, return, target age) → net-worth projection, bar chart, passive income, milestone summary |
| Assumptions | `assumptions.html`, `settings.js` | Configure SWR / inflation / tax; live income preview |
| Milestones | `milestones.html`, `milestones.js` | Add/edit/remove net-worth targets; forward-looking timeline of when each is reached |
| What-If | `whatif.html`, `whatif.js` | Compare current plan vs. plan with a one-time extra lump invested this year |

### `config.js` is the shared core — load it before any page script

It is the single source of truth and the only file shared across pages. It owns:
- **Formatters/parsers**: `formatCurrency` (en-IN grouping), `formatCompact` (`1.2 Cr` / `8.5 L`), `parseCurrency` (strips non-digits), `parseNumber`.
- **The projection**: `project(inputs, granularity)` where granularity is `'year'` or `'month'`. Returns `[{ age, value }]`, index 0 = today, `age` fractional in month mode. **All pages compute trajectories through this one function** — do not reimplement projection logic per page.
- **Input parsing**: `parseDashboardInputs(rawFieldValues)` maps raw field strings → numeric inputs, applying `DEFAULT_INPUTS`. `app.js`'s `readInputs()` and the other pages both go through this.
- **Income math**: `computeIncome(finalValue, years, settings)` (SWR → tax → inflation-discounted, shared by dashboard + assumptions).
- **Persistence helpers**, all keyed `firePlanner.*` and all wrapped in try/catch (storage may be unavailable): `loadSettings`/`saveSettings`, `loadInputs`/`saveInputs`, `loadMilestones`/`saveMilestones`, `loadProjection`/`saveProjection`, `loadChartMode`/`saveChartMode`, plus the `*_KEY` constants and `DEFAULT_*` objects.

### Cross-page data flow (all via `localStorage`)

The dashboard is the producer; other pages are consumers:
- `app.js` writes the **raw input field values** (`saveInputs`) and the **projection result** (`saveProjection`) on every `update()`.
- Assumptions / Milestones / What-If read those (`loadInputs` → `parseDashboardInputs`, `loadProjection`) to compute their own views. They generally **re-project** from the stored inputs rather than trusting a single saved number.
- Settings written on one page are picked up on others via a `window 'storage'` event listener (cross-tab) and re-render. The dashboard also re-renders on `pageshow` (bfcache). When adding a new persisted key that affects another page, wire it into that page's `storage` listener.

### Conventions that matter

- **Milestones are forward-looking only**: every consumer filters to `amount > currentNetWorth` and sorts ascending. Preserve this when touching milestone code.
- **Chart milestone timing** projects to `HORIZON_AGE = 100` (in `milestones.js` / `whatif.js`) so targets beyond the FIRE age can still be dated; the dashboard chart itself uses the target-age horizon.
- **Chart x-axis is calendar dates** derived from the projection offset relative to `new Date()` — year in Year mode, `Mon YYYY` in Month mode (`dateLabel` in `app.js`). Not ages.
- **Long series are downsampled** to a bar cap before rendering (`sample`/`MAX_BARS` in `app.js`, `sampleIndices`/`MAX_PAIRS` in `whatif.js`).
- Currency `<input>`s reformat to grouped form on **blur**, parse permissively on input.
- Each page's script renders everything from data in a central function (`update()` / `recompute()` / `render*`); there is no framework or reactive layer — call the render path after any state change.

### Styling

Each HTML file has its own inline `<style>` and they share a copied `:root` design-token block (`--brand-blue`, `--chart-active`, `--font-serif`, `--radius-card`, etc.). There is no shared stylesheet, so a token or component change must be applied per file. The two-column `380px 1fr` layout (white controls panel + blue viz panel) is repeated across pages.
