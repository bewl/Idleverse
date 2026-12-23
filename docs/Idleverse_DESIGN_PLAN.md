# Idleverse – Feature Design Plan

## Purpose

This document is the **living design plan** for Idleverse. It captures every planned feature
in enough detail to guide implementation decisions without prescribing exact code structure.

Features are grouped into **phases** ordered by gameplay dependency and player progression
impact. Each phase is independently shippable and leaves the game in a playable, fun state.

---

## Design Pillars

| Pillar | Description |
|---|---|
| **Hybrid Idle** | Background systems (mining, manufacturing, skills) run unattended. Active systems (fleet tasking, trade, missions) reward engagement. |
| **Earned Automation** | Trade routes, patrol orders, and auto-sell are unlocked through progression, not available from day one. |
| **Interconnected Economy** | Every system feeds another. Combat loot fuels blueprints, blueprints fuel Advanced ships, Advanced ships earn better loot. |
| **Meaningful Choices** | Selecting faction alignment, specializing a fleet, or routing a trade lane should have lasting consequences — not just be number-maximization. |
| **Gradual Complexity** | New layers reveal themselves as the player progresses. The first hour is mine → sell. The first month adds research, combat, and exploration. |
| **Data, Not Narrative** | Choices are shown as measurable data against a baseline, so the player decides and learns the game. See "Decision UI" below. |

### Decision UI (standing principle, December 2026)

Every recommendation and comparison in the game is data-driven, not narrative. The game does not explain or justify a choice in sentences; it lays out the numbers and lets the player decide. Suggestion buttons stay as shortcuts, but the details behind them are always there.

- **No "why" sentences and no subjective words** such as "better", "richer" or "safer". Show the properties instead.
- **A baseline row, always.** Alternatives are compared with the current setup:
  - jobs and belts with what the fleet does now;
  - market prices with HQ;
  - ships and fittings with what is fitted;
  - routes with the route now running.

  With no current setup, the baseline row says so and shows zero.
- **What to show, where it applies:** current and new values; absolute and percentage differences; resource needs and yields; distance, travel time and security; efficiency and profit.
- **One value column across the game:** marks per hour at HQ prices, with the raw unit (ore/h, m³, research cores) beside it. All rates are per hour.
- **Indicators mean good or bad for the player, not plus or minus.** Green ▲ is better, red ▼ is worse, grey is neutral, always with the arrow, never color alone. A shorter trip is green.
- **Visible sorting.** Lists can be ranked, but the sort key is shown and can be changed, so "best" is only the top row of a sort the player can see.
- **Short labels for facts numbers cannot say:** locks ("Needs Trade III") and side effects ("Stops: Ferrock Belt, −17.3K ore/h").
- **Narrow tables:** three or four columns by default, more behind a tooltip or an expand.
- **Forms:** comparison tables, stat panels, indicators and tooltips.

This refines the calm-UI rule: decision data is shown in structured form when the player looks for it, rather than hidden away.

**Calls to action are always visible (December 2026).** The player should never have to scroll or hunt for the button that does the thing a view is about.

- The main action of a card or view is pinned on screen (the card's footer, or a `TradePane` bar) while its data scrolls.
- It uses the `solid` button tone, one per view. Other suggested actions use `primary`, the rest `secondary`.
- The label says what happens and what it costs ("Buy 405 · 748 mk"). When it cannot be done, the label says what is missing ("Costs 748 · short 747 mk").
- A list of things that can be acted on has the action on each row.
- A long tab is split into views, each with its own pinned action, rather than stacked sections.

**Controls keep their size; less important panels fold (December 2026).** When space is short, panels do not all shrink together. A control always shows its current setting in words.

- The Lens keeps its full 320px width. When a side panel leaves too little room, Activity folds to its slim strip and Next moves folds to its title bar.
- Folding is automatic and undoes itself when there is room. A panel the player opens while space is short stays open until they fold it.
- With almost no room beside the Lens, the Next moves bar sits under it.

**Cut-off text can always be read (December 2026).** Nothing on screen ends in "…" without a way to see the rest.

- Names in tables wrap onto a second line instead of being cut. Number columns keep to one line and the name takes the space that is left.
- Anywhere else, `truncate` is fine: resting the pointer on cut text, or focusing its row with the keyboard, shows the full text in a small label. `FullTextLayer` does this for the whole app, so screens add nothing and should not set `title` for it.
- It covers reading a name, not hiding data: numbers and labels the player needs in order to decide should fit without hovering.

**Desktop first (December 2026).** UI is designed and checked at desktop size only until further notice. Phone layouts were holding back the design and doubling the work. A phone version is worked out later from a desktop design that already works.

---

## Planning Log Usage

This file is also the canonical home for long-lived plans created during discussion.

Use these rules whenever a new plan is discussed:

1. Add the plan here in the same session it is created.
2. Update the existing section when the plan evolves; do not leave conflicting versions in chat or append stale duplicates.
3. Keep the section implementation-facing: scope, dependencies, milestones, risks, and follow-up slices.
4. If the plan changes architecture, formulas, or resources, update the matching docs alongside this file.

### Planning Section Template

```markdown
# Phase / Feature / Initiative — Name
> **Status:** Proposed | Active | Blocked | Deferred
> **Last updated:** March 2026
> **Depends on:** list prerequisites or `None`

## Goal

One paragraph describing what this plan is trying to achieve and why it matters.

## Scope

- In scope item
- In scope item
- Explicitly out of scope item

## Implementation Outline

1. First concrete slice.
2. Second concrete slice.
3. Validation and follow-up slice.

## Risks / Open Questions

- Risk or unresolved design question.
- Balance or UX question to revisit.

## Files Likely Affected

- `src/...`
- `docs/...`
```

### Recommended Status Meanings

- `Proposed` — discussed and documented, but not being implemented yet.
- `Active` — current working plan and expected implementation track.
- `Blocked` — valid plan, but waiting on another dependency or decision.
- `Deferred` — intentionally paused; kept for future reference.

---

# Initiative — Map-Centric Command UI Overhaul
> **Status:** Active
> **Last updated:** December 2026
> **Depends on:** Galaxy lookup caching and narrow store selectors (performance pre-work, slice 0 below)

## Goal

Replace the seven-tab, system-by-system shell with a single command view where the map is always on screen. The galaxy, system, or HQ scene is a persistent backdrop that never unmounts; fleets, industry, market, and pilots open as docked panels over it on desktop and as bottom sheets on phone. A persistent activity rail shows every running timer. This makes the game read as "directing a corporation across a galaxy" rather than "browsing management tabs", fixes the low-density desktop screens, and reuses the existing canvas renderers as the centerpiece.

Visual mockup (desktop and phone): https://claude.ai/artifact/2LPSsNTDWffy69YHBvafeA

## Decisions

- Primary player is the optimizer: dense panels, visible rates and numbers, sortable lists, table views where useful.
- Desktop first: the docked-panel layout is built and tuned on desktop, then adapted to phone sheets.
- Full replace, no classic shell: the game is unreleased, so the command shell replaces `GameLayout` outright. Panels not yet migrated open inside the shell in their current form, in a wide panel over the map.
- First review point is after slices 0 and 1.
- Styling stays hand-rolled Tailwind; no third-party component library.

## Progress

- **Slice 0 (done, December 2026):** galaxy positions and systems are cached per seed in `galaxy.gen.ts`; a single-system lookup dropped from about 0.6 ms to effectively zero, and a full galaxy from about 2.7 ms to zero after the first call. Vitest is set up (`npm test`, also run in the deploy workflow) with tests that pin galaxy output to pre-cache hashes and check tick determinism, tick immutability, and offline-progress determinism. Deviation: narrow selectors were applied to the new shell only. The existing panels still subscribe to the whole `state` and re-render once per tick while open; each panel gets narrowed when it is migrated in slice 4, since those files are being rewritten anyway.
- **Slice 1 (done, December 2026):** `CommandShell` replaced `GameLayout` (see `ui/shell` in the architecture doc). Deviation: `GalaxyGridView` was not extracted yet. The Galaxy scene hosts the whole `StarMapPanel`, including its own filters, intel, and route-planner chrome, and stays mounted while hidden so its camera survives scale switches. Extraction moves to slice 3, where the inspector takes over that chrome. HQ shows `OverviewPanel` for now, and `ResourceBar` sits at the bottom as the status strip until the activity rail exists. On phone widths the dock rail becomes a bottom tab bar and dock panels open full screen.
- **Slice 2 (done, December 2026):** Tailwind tokens for the type scale (`text-ui-2xs` 11px through `text-ui-2xl` 22px), `font-ui` / `font-num`, and `surface`, `ink`, and `status` colours. Primitives in `src/ui/primitives`: `Panel`, `PanelHeader`, `SectionLabel`, `ListRow`, `Stat`, `StatusDot`, `StatusChip`, `Meter`, `Timer`, `ActionButton`, `IconButton`, `Segmented`, `Sheet`, and an `Inspector` frame (layout only; the system, belt, fleet, and station content arrives in slice 3). `Timer` ticks itself from one shared interval so panels can drop whole-state subscriptions. The shell's own controls now use the primitives, a DEV-only `?gallery` page shows them all, and the UI instructions file points new and migrated code at them. 11px is allowed only for uppercase labels; body text starts at 13px.
- **Slice 3 (done, December 2026):** `selectRunningTimers` (`src/game/selectors`) merges skill, manufacturing, reprocessing, research, copy, warp, fleet transit, hauling and belt-respawn timers into one list sorted by time left, with tests; `selectAttentionItems` flags an empty skill queue, idle factory or refinery, and fleet holds at 90% or more. The `ActivityRail` shows both plus fleet hold meters and replaced `ResourceBar`, which was deleted; credits and net mk/s moved into the top bar. `StarMapPanel` was split into `GalaxyGridView`, `mapControls` and `galaxyMap.model` under `src/ui/scene/galaxy` and replaced by `GalaxyScene`, whose inspector shows Intel (system, belt, fleet, station) and Route tabs. Deviations: the inspector selection is a new `uiStore.inspectorTarget` rather than `focusTarget`, because panels clear `focusTarget` after use. `RoutePlanner` and `FilterPanel` keep their legacy styling for now. The warp banner became an abort-warp button in the map toolbar, while the warp countdown itself is in the activity rail.
- **Slice 4, Fleets (done, December 2026):** `FleetPanel` was replaced by `FleetsPanel` in `src/ui/features/fleets`. The panel is a docked frame about 780px wide with its own header (live summary line), a stats strip (ore yield with a sparkline, holds, combat rating, payroll), and tabs with counts. The Fleets tab is a list and detail view: filterable fleet cards with hull silhouettes and hold or jump meters, reserve hulls that open the existing assignment picker, and a detail view whose Overview shows the hero, ship lineup, current order, wings table and commander. From 1280px wide the map moves to sit beside the panel instead of under it, and the selected fleet glows on the map. On phones the list and detail stack with a back button. New pieces: `selectFleetSummaries` and `selectFleetOverview` (`src/game/selectors/fleets.ts`, tested), the `HullGlyph` and `Sparkline` primitives, and `useRateHistory`, a session-only ring buffer for sparklines. Deviations: the detail view's "Orders and setup" tab, and the Ships, Pilots and Operations tabs, still host the legacy components from `features/fleets/legacy/FleetLegacy.tsx` (`FleetCard` gained a `sections` mode with rename, reorder and delete in a toolbar). They are rebuilt one at a time in later passes. The panel root and those legacy hosts still subscribe to the whole game state, memoized per tick.
- **Fleets with ship art (done, December 2026):** the Command panel uses rendered ships in the Bulkhead look (`src/assets/ships`, a detailed and a simplified picture per hull class, picked by `hullPictures.ts` and drawn by `HullArt`). The open fleet card shows the fleet in formation: `formation.ts` places up to nine ships as large as they fit, clear of each other and of the fleet name, and counts the rest. An open ship shows its picture, stats, pilot, task and fitting. The main navigation uses the matching armor-plate icons (`NavIcon`).
- **Bulkhead art on every screen (done, December 2026):** goods, buildings and activities have rendered pictures too (`src/assets/goods`, `src/assets/places`). Industry, Mining, Market, Paths, Licences, founding, HQ, the System view, the details panel, Next moves, Activity, Inbox and the return summary use them in place of line icons. Working areas open with a stage card (`StageCard`): the building, its state and one solid main action. Section headings are in sentence case. A Next moves row names the fleet it will use and how many jumps away it is.

## Scope

- **Shell zones:** top status bar (credits and rate, ore and HQ storage, inbox, settings, scale switch), left command dock, one docked panel, right context inspector, bottom activity rail. Phone: compact top strip, floating scale switch, bottom sheet with peek and expanded states, five-item tab bar (Map, Fleets, Industry, Market, More).
- **Scale switch:** Galaxy renders the extracted `GalaxyGridView`; System renders `SystemSceneCanvas`; HQ renders a new industry-floor view (initially a simple facility layout). Camera state persists per scale because the scene layer no longer unmounts.
- **Information architecture mapping:**

  | Current tab | New home |
  |---|---|
  | Overview | Dissolved: status bar, activity rail, and inspector cover live state; progression guidance moves to an Objectives entry under More |
  | Inbox | Top-bar inbox drawer (unchanged behavior) |
  | Skills | Pilots panel (corporation skills as a section, pilot skills per pilot) |
  | Mining | Fleets panel plus the inspector for a selected system or belt |
  | Fleet | Fleets panel (fleets, wings, ships); hangar as a sub-view |
  | Manufacturing, Reprocessing | Industry panel (one ore-to-goods pipeline view: reprocessing, manufacturing, research sections) |
  | Market | Market panel; trade routes draw on the galaxy map |
  | Map, System | The persistent scene layer and scale switch |

- **Map-list linking:** hovering or selecting a row in any panel (fleet, belt, job, route) highlights its object on the map; selecting on the map opens the inspector and can focus the matching panel row.
- **Design system:** Inter for UI text, JetBrains Mono for numbers only. Minimum 12px text (13–14px body), labels at 4.5:1 contrast or better. Keep the existing semantic colors (cyan active, emerald complete, amber pending, violet queued). Shared primitives: `Panel`, `Sheet`, `ListRow`, `StatusDot`, `Meter`, `Timer`, `ActionButton`, `Inspector`.
- **Out of scope:** simulation, balance, or save-format changes; new gameplay systems; a third-party component library.

## Implementation Outline

0. **Performance pre-work.** Memoize `generateGalaxyPositions` and `generateGalaxy` by seed. Replace `useGameStore(s => s.state)` subscriptions with narrow selectors or `useShallow`. Required so the always-mounted scene and panels do not re-render the whole tree every tick.
1. **Shell and scene layer.** Build `CommandShell` with the five zones and a `SceneLayer` that hosts the existing canvases. Extract `GalaxyGridView` from `StarMapPanel.tsx` and lift camera state into the layer. The shell replaces `GameLayout` and the seven-tab bottom nav; existing panels open from the dock in a wide panel over the map until they are migrated.
2. **Primitives and tokens.** Add Tailwind theme tokens for the type scale and semantic colors, and build the shared primitives listed in Scope. No panel migrations yet.
3. **Activity rail and inspector.** Extract `GalaxyGridView` from `StarMapPanel.tsx` and move the map's intel and route-planner chrome into the shell inspector. Build a `selectRunningTimers` selector that merges skill, manufacturing, reprocessing, research, transit, haul, and belt-respawn timers. Build an inspector for system, belt, fleet, and station targets, driven by `uiStore.focusTarget`.
4. **Panel migrations, one at a time:** Fleets (largest and most map-linked), then Industry (merging Manufacturing and Reprocessing), Market, and Pilots. Each migration splits the old 1–4k-line panel file into feature folders as it moves.
5. **Phone layout.** Bottom-sheet behavior (peek, half, full), tab bar, and touch targets of 44px or more, reusing the drawer patterns from the Mobile-First initiative.
6. **Cleanup.** Retire `OverviewPanel` and any leftover classic-layout code, then update the UI instructions file to the new standards.

## Risks / Open Questions

- An always-mounted canvas costs GPU and battery on phones; pause the render loop when the scene is fully covered or the tab is hidden.
- The guided tutorial was retired in December 2026; Next moves leads replaced it (see Initiative — Early-Game Polish).
- What the HQ scale view should show beyond a facility list.
- Unmigrated panels were built for full-width tabs and will look cramped or stretched inside the shell until they are migrated.

## Files Likely Affected

- `src/ui/layouts/GameLayout.tsx` (replaced by `src/ui/shell/CommandShell.tsx`)
- `src/ui/panels/StarMapPanel.tsx`, `src/ui/panels/SystemPanel.tsx`, `src/ui/panels/SystemSceneCanvas.tsx`
- `src/ui/panels/*` (migrated into feature folders)
- `src/stores/uiStore.ts`, `src/stores/gameStore.ts` (selectors)
- `src/game/galaxy/galaxy.gen.ts` (memoization)
- `src/index.css`, `tailwind.config.js`
- `.github/instructions/idleverse-ui.instructions.md`
- `docs/Idleverse_AI_Architecture.md`

---

# Initiative — Map Lens System

**Status:** Active

## Goal

Make the 3D galaxy map the place where players research and plan their next moves. A lens colours stars by one measure and stacks question filters, and matching systems light up on the map. The lens only filters data: it holds no actions, and orders are given from a system's own card.

## What Was Built (December 2026)

- Lens model in `src/game/selectors/mapLens.ts` (tested): nine measures (price, stock, makers and users, market size, jumps away, ore belts, faction, security, hostile groups), each with a label, description, group (Market, Map, Safety) and whether it needs a visit. Question filters combine with AND; `evaluateLens` returns colour values, matches, the colour scale and ranked results.
- Map drawing in `GalaxyGridView.tsx`: lens colours on stars, a heat glow on the galactic plane and a column whose height tracks the value; non-matches fade, unknown systems stay faint grey. The lens replaced the old Map / Ore / Trade / Fleets / Factions overlay buttons and the trade tint.
- Lens panel in `src/ui/scene/galaxy/LensPanel.tsx`: views (built in and saved to localStorage), colour picker, good picker, question builder with editable numbers, a jump origin picker, a note when visit-only readings cover few systems, and a results list that moves the camera and selects the system. Results have no action buttons. Opening the lens when it is off starts on Market size.
- Shared `Dropdown` primitive in `src/ui/primitives/Dropdown.tsx` (navigation logic in `dropdownNav.ts`, tested): icons, descriptions, trailing marks, group headings, disabled options, full keyboard support, a bottom sheet on phones, and `onHighlight` for previewing a choice. The lens panel uses it for all its menus, with a lens preview on the map while hovering. It covers the rich dropdown planned as step A3b of the UI Overhaul initiative, without search.

## Follow-Up Slices

1. **Move the remaining dropdowns onto `Dropdown`** (Deferred): 11 `SelectField` uses across 6 files still use the browser's built-in select. Move them one at a time, then retire `SelectField` in `src/ui/features/fleets/rosterParts.tsx`.
2. **Decide how lenses read unvisited systems** (Open): five measures only read visited systems, so they show almost nothing early on. Proposed: makers and users, and ore belts, read every system; prices show an estimate everywhere and the live value where visited; stock and danger stay live only.
3. **Make the Stock lens meaningful** (Open): stock only moves away from normal through player trading, so the lens is flat in an untouched economy. Needs some natural movement in the economy.
4. **Trade arcs on the map** (Proposed): routes drawn as arcs rising off the galactic disc, plus the plan and goods ideas from the flat mockups redone in 3D.
5. **Layout at mid widths** (Proposed): around 1100px wide, the lens panel and the inspector squeeze the map into a narrow strip.

## Files Likely Affected

- `src/game/selectors/mapLens.ts`, `src/ui/scene/galaxy/lensView.ts`, `LensPanel.tsx`, `LensIcons.tsx`, `GalaxyScene.tsx`, `GalaxyGridView.tsx`
- `src/ui/primitives/Dropdown.tsx`, `dropdownNav.ts`, and every file that uses `SelectField`

---

# Initiative — Map Orders And Leads

**Status:** Active

## Goal

Make the galaxy map the place the player operates from: work is started, watched and adjusted on the map, while menus stay for depth and for things with no place on the map. Ease of use comes first: there is always one obvious next step on screen, the common jobs take two clicks, and advanced tools stay out of the way until wanted.

## Decisions

- Map orders use the actions the game already has (fleet moves, wing-to-belt mining, haul to HQ, trade routes); nothing new is needed underneath.
- Every order is previewed before it happens: the map shows the route and the card shows the fleet, travel time and payoff, then **Confirm**.
- The player learns where to act in three ways: **leads** (suggested next moves the game places on the map), **signals** (the player's own operations needing attention) and **lenses** (searching on purpose). Leads come first because they make the map usable without knowing lenses or right-click.
- Leads only suggest what the player has unlocked, there are only a few at a time, they change slowly, and they can be dismissed. They never pop up over the game.
- Right-click and drag are shortcuts for experienced players and come after leads; the inspector keeps the same actions as buttons.

## Slices

1. **Leads and the order preview** (Active): `src/game/selectors/leads.ts` works out suggested moves from existing calculations: an idle mining wing and the best free belt in its system, an idle mining fleet with no free belt and the nearest system that has one, a fleet hold ready to haul to HQ, and, with Trade III and a free slot, the best trade, import or export run for an idle fleet. Leads show as markers above their systems and as a short list on the map; picking one moves the camera, draws its route and opens a card with **Confirm** and **Not now**.
2. **Right-click menu on systems** (built, December 2026): right-click, or long-press on touch, opens a menu grouped as Fleets here (mine the best belt, haul to HQ, patrol), Send a fleet (the three closest free fleets, with jumps and flight time), Running here (pause or resume routes, stop a trip, end combat, recall to HQ) and links to Inspect, Trade and Route. Orders that send a fleet somewhere show a preview with the route drawn on the map before Confirm; others act at once and confirm with a short message. Next-move diamonds on the map are clickable. Model in `src/game/selectors/systemActions.ts` (tested); orders run through `useMapOrders`, shared with leads. Starting a trade route from the menu is still to do.

**Zoom into a system** (built, December 2026): the galaxy and a system are one continuous zoom. Scrolling or pinching in on a charted star opens its system as a small ring around the star from about 7.6 light-years; it grows as the camera closes in while the galaxy fades behind it, and scrolling out plays the same thing backwards. There is no screen swap, no "keep zooming" bar and no flash. One long scroll settles on the whole system with its star in the middle; after a pause, scrolling zooms on the pointer. Uncharted stars stop the zoom instead of opening. Open system, Galaxy and Show on the galaxy map fly the same path. Reduced motion skips the flights and the easing. The code is `ui/scene/zoomLink.ts` (matching cameras, distances and fades) and `ui/scene/mapFlight.ts` (easing and flights); `uiStore.openSystemId` is the system showing through the galaxy, and `crossTo` hands the player over.

**System view** (rebuilt, December 2026): a tactical chart in the galaxy map's style. Orbits, belts, the station, fleets, signals and NPC convoys are drawn on one tilted plane, with neighbouring systems as small grey arrows on the rim, placed in their real direction. Belts thin out as their ore is mined. Drag turns, Shift+drag or middle-drag moves, scroll zooms, double-click resets. The "In this system" list opens the same cards as the markers. Behind it is the galaxy's own sky: `ui/scene/backdropPaint.ts` paints the same background stars and nebulae for both maps, each at its real place, so the haze stays put through the zoom and differs from system to system. Every other system's star is in that sky too, at its real place: charted ones bright, uncharted ones faint, in the galaxy map's colours and a little under half its size. Charted stars, and uncharted ones within one jump, can be pointed at and picked, which opens the same card as a gate. The line past each gate leads to that neighbour's real star. What belongs to the system reads first: its own things have bright two-line names, neighbours have small grey names outside the rim, and stars have no name until pointed at. The chart's disc is shaded, so stars behind it fade back and cannot be picked.
**A galaxy ten times bigger** (built, December 2026): the galaxy grew from 400 to 4,000 systems and from 200 to 632 light-years across, keeping systems 4.8 light-years apart, so jump ranges, speeds and each neighbourhood stay as they were and crossing the galaxy takes about three times the jumps. Route finding uses a cached jump graph (`src/game/galaxy/jumpGraph.ts`) with breadth-first search and a heap for safest routes, about 0.02 ms a route instead of 200 ms. Names are unique, region names follow position (one faction in one 8×8 region cell shares a name), and the systems a fleet flies through count as visited. The map draws stars and lens clouds from cached images, paints the background stars straight into pixels, labels only the nearest 240 systems, and stops zooming out once the galaxy fits; clicking prefers the nearest star under the cursor. Lens colours come in 16 steps per scale. Saves are now version 4: an older save is copied to `idleverse-save-backup-v3` (or its own version number) and a fresh game starts.
3. **Fleet orders mode**: select a fleet, reachable systems light up, hover shows the route and time, click or drag to order.
4. **Drawing trade routes as arcs** with profit per hour, reusing the trade-run calculations.
- **Operation markers** (built, December 2026): every system with corporation operations gets a ring split into coloured arcs, one per kind (HQ, production, mining, trade, combat, outpost, parked fleet), with matching icons beneath once zoomed in. The hover card lists each operation, and the map filters can hide the markers or show only the player's systems. Model in `src/game/selectors/operations.ts` (tested).
5. **Signals**: quiet pulses at systems with a sold-out route, a full hold, a stalled fleet or hostiles on a route, sharing the leads list.
6. **Simpler lens panel**: open on the view picker and results, with colours and questions behind **Refine**.

## Risks / Open Questions

- Orders that need two steps (fly there, then mine) are offered as two leads in turn, because fleets hold one order today.
- Leads must stay cheap to compute; the list refreshes every few seconds rather than every tick.
- Market events (shortages, gluts) could later feed leads and also give the Stock lens movement.

## Files Likely Affected

- `src/game/selectors/leads.ts` (new), `src/ui/scene/galaxy/LeadsPanel.tsx` (new), `GalaxyScene.tsx`, `GalaxyGridView.tsx`

---

# Initiative — Galaxy Layout

**Goal.** One cohesive stellar landscape of neighbouring regions with recognisable geography, not a disc and not a set of islands.

**Decisions.**
- Jumps stay range-based (15 LY base, slider up to 45 LY). Chokepoints come from navigation rules on borders, not from empty space.
- Regions grow outward from a core along a main axis with overlapping footprints. Stars come from one galaxy-wide density field (region lobes times coherent noise), which gives uneven edges, peninsulas, varied density and occasional voids.
- Each system joins the region with the strongest influence where it sits (warped by noise, then smoothed), so borders are broad and irregular. Constellations divide each region's territory without gaps.
- A few remote regions sit apart, reached by a short corridor.
- Every region has a holder (a faction, or none). Border permeability (open, restricted to corridor stretches, gated, or closed) depends only on how the holders regard each other (`FACTION_RELATIONS`), plus a small chance of a hazard border. Security plays no part. `canJumpBetween` in jumpGraph.ts enforces it, and every system stays reachable from home.
- Security comes from civilisation's influence spreading over the allowed jump network, averaged by constellation, with a few deliberate exceptions (patrolled crossings, Dim space pockets, a remote outpost).
- Every setting lives in `DEFAULT_GALAXY_LAYOUT`. Save version 6 starts fresh; older saves are backed up.

**Map.** "Show Regions" (Display) shows region names that fade as you zoom in, cyan gate crossings and amber corridor stretches. The inspector marks border-crossing systems. The backdrop stars and nebulae follow the real systems.

**Files.** `src/game/galaxy/galaxyLayout.ts`, `galaxy.gen.ts` (regions, factions, placement), `jumpGraph.ts`, `galaxyMap.model.ts` (backdrop, region overlay), `GalaxyGridView.tsx`.

# Initiative — Living Economy

**Status:** Active

## Goal

Markets change on their own, so the trade network has news: goods run short or pile up in parts of the galaxy for a day or two, prices follow, and the player sees it at a glance on the galaxy map before drilling into a system.

## Decisions

- **Market events on a fixed schedule.** Shortages, gluts and construction booms come from the galaxy seed and the clock (`src/game/systems/market/marketEvents.ts`), so they cost almost nothing, need no saving, and stay right across time spent away. About 15 run across the galaxy at once, each 12 to 48 hours long, reaching 12 to 30 light-years from a centre system and fading towards the edge. Each builds up, holds, then winds down.
- **Events move the stock a market settles at**, and the existing stock and price rules do the rest, so prices drift rather than jump. A shortage at its peak pushes the price to the cap (+40%), a glut down towards the floor. Events on ores and parts also reach the goods made from them through the industry rule (an ore glut makes nearby minerals cheaper).
- **A quiet start.** A new corporation sees no events for its first two hours, so it learns the steady market first.
- **The map comes first.** Events always show on the galaxy map, kept subtle: a soft tinted area (orange shortage, teal glut, violet boom) with a small marker at its centre, thin outlines while a lens is on, a dashed outline with "?" for rumours (events near charted space but not touching it), and one gentle pulse when a new event appears. Map filters can hide them. Events far from anything charted are not shown.

## Slices

1. **Event engine and map layer** (built, December 2026): schedule, reach and ramps, the effect on stock, prices and industry, tests (`marketEvents.test.ts`), the always-on map areas and the Show Market Events filter.
2. **Drilling in** (built, December 2026): hovering a system inside an event adds an event block to the hover card (good, phase and time to the next change, systems reached, price there or at the centre, nearest supplier or buyer). An outlined, moving dashed line runs from the nearest charted market that can supply it (for a glut, to the nearest buyer), measured in jumps at 15 LY. Clicking an event's map marker or its row in Next moves opens the centre system and switches to the Prices lens for the event's good. The "Market events" lens shows every known event across all goods (orange where shelves empty, teal where they flood), with two questions to filter on. Next moves lists the nearest known events under the leads. Events never touch goods that are not sold on markets (Outpost Cores). Code: `src/game/selectors/marketEvents.ts`, `MarketEventCard.tsx`, `marketEventView.ts`, `LeadsPanel.tsx`.
3. **Recovery by traffic** (built, December 2026):
   - **Length by place.** An event's length scales with its centre: Lit space ×0.8, Dim space ×1.1, Dark space ×1.5, times hub ×0.8, town ×1, outpost ×1.15. A Lit space hub event runs about two-thirds as long as before, and a Dark space outpost one about 1.7 times as long. It is still fixed by the seed and the clock.
   - **Ending one.** Selling an event's good inside a shortage or boom, or buying it out of a glut, counts towards relief. Trades at the centre count in full; at the edge they count 35%. What it takes is 60% of the gap at the centre's normal stock (the gap is capped at 100% for gluts), so a hub needs tens of thousands of units and a Dark space outpost a few hundred. Once covered, the event fades away over two hours. Progress is saved in `galaxy.eventRelief`, one small record per event, dropped when the event ends.
   - **Credit.** A tick step pays 5% of the relief's worth at base prices (×1.3 in Dim space, ×1.7 in Dark space), on top of the high prices the trades already earned. It adds standing with the faction holding the centre (+10 Lit space, +15 Dim space, +20 Dark space) and sends an Inbox note that links to the system.
   - **On the map.** The hover card shows "Deliver (or Buy) about N more to end it" with a progress bar. Next moves rows show "Relief 40%" and then "Ended by you · fading".
   - Code: `marketEvents.ts` (length, intensity with relief), `market.logic.ts` (counting relief in `recordMarketTrade`), `eventRelief.ts` (credit), `eventRelief.test.ts`.
4. **Trade route health** (built, December 2026):
   - **Judged before buying.** Before each run loads, `forecastRouteRun` prices what that run would earn at both ends, including how the run itself moves the price. **Healthy** means a margin of at least 5%, **Thin** means under 5%, and **Losing** means the run would lose money.
   - **Auto-pause.** It is on for every route by default and can be turned off per route. A losing route stops before it spends any marks, and the Inbox says so once and names the likeliest cause: an event glut at the destination, an event shortage at the source, your own deliveries flooding the destination, your own purchases draining the source, or the two prices drifting together.
   - **Auto-resume.** A route paused for a loss restarts by itself once its next run has looked healthy for 30 minutes, with an Inbox note. Turning a route on or off by hand clears the auto-pause state.
   - **Shown in the game.**
     - Trade lanes are green, amber when thin, and red when losing (dashed while paused).
     - Both route lists show a health chip, the next run's margin, the cause and the auto-pause switch.
     - Next moves suggests "Pause" for a losing route whose auto-pause is off, and "Resume" for a paused route whose margin is back.
   - Code: `market.logic.ts` (forecast, pause and resume in `tickTradeRoutes`), `selectors/routeHealth.ts` (cause), `RouteHealthChip.tsx`, `routeHealth.test.ts`.
5. **NPC convoys and forecasts** (built, December 2026):
   - **Convoys.** Small markers with short trails fly on a fixed rhythm, so their positions follow from the clock alone. Since the NPC trade network below they are the ships of real NPC routes: drawn in their owner's faction colour, relief convoys with a small ring, and only while laden. "Show NPC Trade" in Filters hides them.
   - **Market Intelligence** (Trade skill, rank 2, needs Trade II). Each level sees market events 4 hours further ahead, up to 20 hours. Below level III a forecast names only the region; from level III it names the exact system and draws a faint dashed ring there. Forecasts come from the same fixed schedule as live events, so they are always right. They appear under "Coming up" in Next moves.
   - Code: `selectors/convoys.ts`, `upcomingMarketEvents` in `marketEvents.ts`, `marketEventForecasts` in `selectors/marketEvents.ts`, `convoys.test.ts`.
6. **NPC trade network** (built, December 2026). NPC ships now really trade, so the player can see, join or push out a route.
   - **Routes.** Each town and hub may send traders to a better price. Which corporation flies the route decides how far it goes and how small a gap it takes (item 7). A route lasts up to 48 hours before its traders choose again. New ones grow over 8 hours and wind down over the last 4. Full size leaves 50% to 70% of the gap open.
   - **Stock.** Convoys take a load where they buy and add it where they sell, so prices move with them. Loads are small, usually around 0.1% of a market's normal stock. A route's steady flow is what moves the price.
   - **Relief.** Known and unknown events also draw a small relief route, at most 8% of what the market uses or makes an hour, so it eases a shortage without ending it.
   - **The player.** When the player's own trades close the gap, NPC traders shrink and then leave, over 3 to 12 hours depending on the corporation. There are no price wars and nobody attacks the player. After the player stops they stay away 2 to 36 hours, then grow back over 8. A working post at one end triples both; posts at both ends keep them out while they stand.
   - **What the player sees.** Only routes touching a charted system. Uncharted ends show a distance, not a name.
     - System card: "NPC trade here", sorted by marks per hour, with units, marks, what the route is doing and the next convoy.
     - Buy list: a Stock column, with ▲ or ▼ for ten seconds after a convoy calls.
     - Route setup: a table of price gap, earnings and NPC units with no NPCs, with NPCs now, and after the player joins, then the amount at which they leave.
     - Running routes: what NPCs carry on the same markets now and at full size.
     - Map: a calm default. About 12 dim ships drift near where the player looks, and lines show only for routes the player shares.
       - Hovering over or selecting a system draws its routes with arrows, each labelled at the far end ("Ferrite 1.2K/h").
       - The "NPC trade" lens draws the 15 busiest routes in full and the rest faintly, for all goods or one.
       - A route to an uncharted system is a stub that fades out, pointing the right way.
       - Hovering over a ship shows its owner, cargo and destination; clicking opens the corporation's page.
       - Colliding system names keep the more important one: selected, current, hovered, on the route, where the player operates, then the bigger market. Security tags wait for a close zoom.
     - Activity: a route the player shares opens, reaches full size, closes, is pushed out or returns.
   - **Time away.** Routes follow the seed and the clock, so nothing needs replaying. Lanes the player pushed on move in the same one-minute steps as live play, and past the 24-hour cap in one last step. News from time away lands in Activity, latest item per route.
   - **Not modelled:** NPC deliveries do not change how well local industry runs.
   - Code: `systems/market/npcTrade.ts` (routes, effect on stock, answer to the player), `marketLean.ts` (standing prices), `selectors/npcTrade.ts` (tables, comparison), `selectors/convoys.ts` and `npcTradeLayer.ts` (map), `NpcTradeHere.tsx`, `NpcRouteCompare.tsx`, `npcTrade.test.ts`.
7. **NPC corporations** (built, December 2026). Every NPC route belongs to one of 16 corporations made from the galaxy seed. Five lean Authority, four Longroad, three Cartel, two Veldris and two are independent.
   - **Character.** Each has a name, a speciality, a home, and traits: reach, smallest gap it opens on, gap it leaves at, how long it takes to leave and to return, how much of a gap it closes, trip time, and how much more it wants for risky space. Strengths come with costs. The game shows these as numbers, never as labels such as "aggressive".
   - **Size.** A corporation runs a share of its possible routes. Good business grows it over days and being pushed out shrinks it, between 30% and 100%, so none dies and none attacks the player.
   - **Contact.** The player starts knowing none. An unidentified one shows as "Unidentified Authority trader", with its goods and amounts. Five contact identifies it, from trading the same good on its markets, a fleet or working post where it calls, looting an archive in space it works, or pushing it out of a route (at once). The game never says how many exist.
   - **Corporations panel** (Earn, next to Market). A table compares the player's corporation with the identified ones and the traders seen. Each has a page: size, home, how it trades next to the average, markets shared with the player, routes and history.
   - **Competitor Analysis** (Trade skill, rank 3, needs Market Intelligence I). Untrained shows name, faction, speciality and routes touching charted systems. I adds size and mk/h, II home and reach, III when it leaves and returns, IV narrower ranges and routes in uncharted space, V exact numbers and its next route. Hidden facts show the level they need. The comparison in route setup stays free for everyone.
   - **Activity:** a corporation is identified, or an identified one grows or shrinks by 20% of its routes.
   - **Later:** standing, deals and rivalries between corporations are not designed yet.
   - Code: `systems/corporations/npcCorps.ts` (cast), `npcCorpLife.ts` (size, history, contact), `selectors/npcCorps.ts` (what the player can read), `ui/features/corporations/`, `npcCorps.test.ts`.

## Files Likely Affected

- `src/game/systems/market/marketEvents.ts` (new), `market.logic.ts`, `src/game/selectors/marketEvents.ts` (new), `GalaxyScene.tsx`, `GalaxyGridView.tsx`, `mapControls.tsx`, `galaxyMap.model.ts`

---

# Initiative — Early-Game Polish

**Status:** friction log done; first fixes built, December 2026. See `docs/early-game-friction-log.md`.

## Goal

Make the first hours work for a sci-fi fan who has never played an idle game. (This said "on a phone first" until December 2026, when the game moved to desktop first; see Decision UI above.) The early game ends at the first real choice between strategies, around Trade III plus a first route or a first post. The scripted tutorial has been retired in favour of Next moves leads.

## Built — mining blockers and public charts

1. **Belt depletion is per system.** Belt ids are shared by ore type across the galaxy (`belt-ferrock`), so pools and respawn timers are now stored under `systemId:beltId` (`systems/mining/beltKeys.ts`). Mining a belt dry in one system no longer empties that ore everywhere. On load, older entries keyed by belt alone are dropped, so those belts start full.
2. **Miners stand down when their belt runs dry.** Ships lose their belt and switch to idle, so the fleet reads as idle and Next moves offers "Mine …" for another free belt here or "Move to … to mine" for a charted system nearby. On load, ships left "mining" with no belt are set to idle.
3. **Stranded ore goes home.** A fleet that has stopped mining and holds only ore now unloads at HQ, or flies it home when nothing mineable is left where it is. It no longer waits for an 80% hold (`systems/fleet/idleOre.ts`). Trade-route fleets and trade cargo are left alone.
4. **Belt timers say where.** Activity reads "Ferrock Belt respawn · mined out in Firstlamp" and carries the system id.
5. **Public star charts.** Every corporation starts with the Lit systems of its starting constellation charted (about 50 systems; the starting region is about 580 Lit systems and stays uncharted). They are added to `visitedSystems`, the same charted record Relay posts write to, at new game and on every load (`withPublicCharts` in `galaxy/charted.ts`). Leads, the Move list, search and the market all see them. Uncharted space now begins at the constellation's edge.

## Built — Next moves leads

Next moves now has something for every early stall. The new leads come from the same numbers as the HQ cards (`selectors/growthLeads.ts`); explore lives in `selectors/leads.ts`. Kind weights are in `selectors/leadWeights.ts`.

1. **Train a skill** when nothing is training. A new corporation is asked for Trade I first ("Opens the market, so you can sell the ore waiting at HQ"). Then come the Hauler's skills, then `suggestNextSkill`. Each one says what it opens or adds, and the list shows its training time.
2. **The road to a first Hauler**, one step at a time, once the market is open: Industry I → Reprocessing I → Ship Handling I → Industrial I → refine an ore that gives a missing mineral → build the parts it lacks (counting parts already queued) → build the Hauler → deploy it → add it to a fleet in the same system as a hauling wing. Each step says why. Its parts and their minerals are kept out of sell leads until it is built (`nextHaulerStep`).
3. **Sell** the most valuable stock at HQ when it is worth at least 500 mk, shown with "+marks". It is offered for any good priced at least 5% above average, and for ore while the refinery is closed or refining it pays less than selling.
4. **Refine** or **build** when the refinery or the factory is idle and the job pays, using the Industry "Best jobs" ranking.
5. **Chart** an uncharted system up to 6 jumps away, for an idle fleet with nothing else to do. Lit space is preferred.
6. HQ leads show facts (training time, price, job length) in place of fleet and route. The note saying what a confirmed lead did now fades after 6 seconds.

**Tutorial retired.** The scripted tour, already switched off, was removed: its sequence, overlay, layer, save field, store actions and every highlight in the screens. Older saves lose the `tutorial` field on load. Next moves now gets its first leads right after the save loads, not 5 seconds later.

**Map fixes found while verifying.** Going from Fleets to HQ could break the galaxy camera with NaN, leaving the map black, because `keepVisible` ran while the canvas measured 0×0; it now skips a hidden canvas. Nebula drawing skips non-finite positions. The backdrop gained 34 seeded nebula clouds of two to four lobes, scattered through and around the galaxy (`galaxyBackdrop`), since the per-region glows alone were lost under labels and borders. The clouds were then toned down to muted colours at about a third of the brightness.

**Zoom to pointer.** With no system selected, the mouse wheel zooms toward the pointer: around the star under it when there is one, otherwise around the point where the pointer meets the galaxy plane. With a system selected, the wheel still zooms on the camera's focus.

**Map readability.** With Show Territories on (its own Display filter, separate from Show Regions), each region gets a faint territory fill in its main holder's colour (unclaimed regions are grey; regions sharing a holder alternate in lightness), with an edge where it meets open space or another region (`regionTerritories`, drawn in `GalaxyGridView`). Every spot within reach of a system belongs to the region of the nearest system only, so neighbouring regions never overlap and share a single seam. Fills and region names are faint by default; hovering a region on desktop brightens its fill, edge and name, and its name shows even when zoomed in past where names normally fade. Ownership is worked out once, flat on the galaxy's own plane (a 2-unit grid; systems in the same small cell are merged, about 2,400 points for 4,000 systems), and each region's outline is traced from that grid (marching squares) and smoothed. Each frame only projects those fixed outlines into the view, so territories turn and tilt with the galaxy instead of reshaping as the camera moves; hovering finds the region by where the pointer meets that plane. Territories fade out as the view approaches edge-on, where flat shapes would only be noise. The fill fades out as the camera closes in (gone below 60 units), while the edges stay until about 18 units, so you can still tell which region you are in up close. Under a lens, territories still draw but dimmer, so a saved lens can never hide them without a visible reason. The Filters legend now explains border gates, corridors, jump lines and trade route colours with line samples, and hovering a gate or corridor line on desktop shows which regions it joins.

Not done: the hauler chain stops at "add to a fleet". Pilots and the first trade route are the next links. If the Hauler is deployed where no fleet is, the chain waits with no lead.

**Deployed ships count toward net worth.** Net worth now adds every deployed ship at its hull's sale price plus its fitted modules, priced like stock at HQ (`fleetNetWorth` in `selectors/hq.ts`, tested), so deploying or fitting a ship no longer lowers it. Starting ships count too, so existing saves rise once. The mining frigate was repriced from 80K to 36K, below the Hauler (38K): its parts are worth about 29.8K, and at 80K it was 2.7 times its parts (the frigate is about 2 times, the Hauler 1.4) and dwarfed a new corporation's net worth. Base prices are design constants, so on load the game's defaults now win over a save's stored copy, and rebalances reach existing saves. Open: hull damage does not lower a ship's value yet.

**Work in progress counts toward net worth.** Ore in queued refinery batches and the inputs of queued factory jobs count at their sale value (`workInProgressNetWorth`, tested), so starting a job no longer dips the headline number until its output lands.

**HQ is for review (December 2026).** An Overview dashboard and eight sections (Fleets, Crew, Assets, Territory, Trade, Industry, Money, Progress) with drill-down to single ships, pilots, runs, stations and goods. Periods are 1 hour, 24 hours, 7 days, since the last visit, or any stretch dragged on a chart. HQ gives no orders. See `Idleverse_HQ_PLAN.md`.

**Pilots are paid.** The wage shown when hiring is now charged a little at a time. It stops at zero marks and never becomes a debt.

**Starting market.** The market is open from the first minute. Until Trade I, every sale loses a 10% broker fee (`NEW_CORP_BROKER_FEE`, `newCorpBrokerFee`); Trade I no longer opens the market, it ends the fee, and the Trade I lead says how much that is worth on the ore at HQ. Each manual sale gives feedback: a "+marks" pop under net worth, and a receipt on the sell panel saying how far the local price fell from the sale. Sales a moment apart, as with Sell everything, share one receipt. The sell button quotes what the sale really pays, after the price slides with volume. Every new corporation meets a first shortage: Ferrock runs short around HQ 8 minutes after founding, for 5 hours (`firstShortage` in `marketEvents.ts`, outside the regular schedule and its grace period), so the price is seen to move and selling pays more for a while.

**Road to a first trade route.** A Hauler deployed where no fleet is free gets a "Form a fleet" lead instead of a dead end. Once the first Hauler flies with the miners, the skill lead points to Trade II and Trade III, which open routes. With Trade III trained and no route running, the Hauler chain starts again for a trade Hauler (`haulerPurpose`): build, deploy, then form a trade fleet of its own, which the existing trade leads then pick up with profit per hour.

**Scans say what they are doing (December 2026).** A scan suggestion lists cost, scan time, the chance of a find, average research cores and average worth, with a short explanation when a label is pointed at. While a fleet scans, Running shows the signals and time left (a click opens the system) and the galaxy map draws a ring that fills around the system. When the system is scanned out one notice gives the sites, the goods, their worth and the next stop, including when there were no signals. HQ lists the last 20 scans.

**Mining stalls.** Fleet summaries carry a stall reason (`FleetStall`: hold full, belt mined out with the time it grows back, or no pilot), shown in amber on the fleet card with an amber status dot. A wing on a mined-out belt counts as free for the mining lead ("its belt is mined out, X is right here"), and a mined-out fleet with no free belt nearby gets the move lead. Lit belts hold three times as much ore and grow back in 2 hours instead of 4: the starter fleet mines 4.8 ore a second, which emptied the old home belt in about 35 minutes.

**Phone pass.** Region names no longer overlap: the hovered region places first, then larger regions, and any name that would collide is skipped. Market events at the player's own system say "here" instead of "0 LY". On a phone only the newest toast shows, with a count of the rest in the inbox. Search already flies the camera to the result. Not done yet: bigger tap targets, inspector size, and region highlight on phones.

**First-hour playtest fixes.** A phone playtest of a new save found the Hauler path dead-ending at about 45 minutes and the bank stuck after the first sale. Fixes:
- Buying what you can't make. A Hauler's Thruster Nodes and Condenser Coils need Vexirite, Cindrium and Galvium, which a new corporation's ore does not refine into. When no ore the corporation holds, has queued or is mining refines into a mineral, Next moves offers to buy the shortfall at HQ (a few hundred marks), with a note to sell ore first if the bank can't cover it.
- Selling what the refinery can't use. The refinery gets through 6,000 ore an hour. Next moves keeps an hour of refinery work at HQ, less what is queued, and offers to sell the rest even when refining pays more.
- Auto-sell instead of nagging. After the player has sold an ore by hand once, and once the refinery is open, the sell lead becomes an auto-sell offer that keeps an hour of refinery work. If auto-sell is already selling ore the refinery needs, a "Keep it for the refinery" lead raises its floor.
- Factory jobs leave Hauler parts alone. While a Hauler is still to come, the idle-factory lead skips recipes that use its parts. Activity only calls the factory idle when something can be built.
- Market events move traded stock. A market remembers a trade as its distance from the stock it was settling at, so a shortage that starts after the player sold there still raises the price.
- Better skill picks. Once the Hauler skills are trained, Trade II and III come next. Skill reasons no longer start with "Nothing is training.", and unlocks read as sentences ("Unlocks the Frigate recipe.").
- Phone start view. The map flies to home once per visit on a phone, instead of opening on the whole galaxy.

**Road to the first route, second pass.** Playing on past the first Hauler showed a flat half hour while Trade III trained, then the second Hauler only starting after it. Fixes:
- The trade Hauler is suggested as soon as Trade III is training, so it is built by the time the skill is.
- After Trade III, the skill lead suggests Trade IV and V, each adding a trade route slot, instead of unrelated skills.
- Trade leads show "Each run buys X of cargo" on their card, and say so in the reason when a run spends more than 40% of the bank. A run is cut down to at most 80% of the bank, so a smaller first route is offered early instead of waiting for the bank to cover the biggest one.
- While no route runs, trade leads rank above routine factory and market work, so the first route is the top Next move once a trade fleet is free.

**Factory prices follow their inputs.** Made items were priced by hand, and margins ran from +436% (Cargo Racks, about 370K mk/h) to −61% (Reactor Lattice, which lost money). Every made item is now priced at what its inputs cost plus a wage for the factory's time: `wage per hour = 30,000 × (input cost / 1,000)^0.3`, worked out component first, then module and ship, and rounded. Margins now run from 4% to 50%. Small jobs pay about 20–50K mk/h, near a first trade route, and big ones pay more (a Cruiser about 160K/h) without ever being several times their inputs. Notable moves: Cargo Racks 7,500 → 1,660, Hull Plate 800 → 540, Thruster Node 2,000 → 3,300, Heavy Fire Control 28K → 105K, Cruiser 420K → 324K, mining frigate 36K → 30K; the Hauler stays at 38K. `manufacturing.balance.test.ts` keeps every recipe's margin between 3% and 60%. Ores, minerals and research cores are unchanged. Advanced goods follow the same rule the other way round: their prices stayed, and their inputs and build times were changed to fit (Advanced Hull Plate, ten at a time: 40 Hull Plate, 12 Shiftglass and 18 Greenglass in 20 minutes; Covert Ops: 9 Shiftglass in 35 minutes, down from 15 Shiftglass in 15).
- A purchase toward the Hauler is only offered once the bank can cover it, instead of showing a lead that fails.
- Ore that auto-sell already sells gets no sell lead.

## Corporation focus (December 2026)

Players specialize from the first minute, so a new save asks what kind of corporation it is. The focus is a head start and a guide, never a class: every licence, skill tree, order and screen stays open to everyone. In the game it is called **Main focus**.

- **Founding screen** (`ui/features/founding`). A new save shows only this until it is done: name (required), motto (optional) and four focuses side by side with the same facts for each. The game does not tick or save while it waits (`corp.awaitingFounding`).

  | Focus | Ships | marks | Licences | Starts in | First move |
  |---|---|---|---|---|---|
  | Mercenary | 2 Frigates | 10K | Patrols, Raids, Frigates I | Nearest Dim space, 25 Dim systems charted | Patrol a pirate system |
  | Explorer | 1 Frigate | 40K | Scanning, Archives, Frigates I | HQ | Scan the home system |
  | Trader | 1 Hauler | 32K | Broker seat, Trade routes I, Haulers | HQ | Start a trade route |
  | Industrialist | 1 Mining Frigate | 40K and 2,000 Ferrock | Factory, Refinery | HQ | Refine Ferrock |

- **What the focus drives.** Next moves, the order licences are suggested in, 20% off the focus's licences, which HQ card comes first, and what an idle fleet is told to do.
- **Next moves** lists problems first, then the focus's own work, then exactly one suggestion from another focus with that focus's name on it. The panel title names the focus.
- **Suggestions agree with each other.** Only an industrialist is told to sell ships; for everyone else a ship in the hangar is there to fly. An industrialist keeps what the factory needs for its next hour, inputs bought for a job are followed by building that job, and inputs are only suggested when the job earns at least 1.25 times the best one already in stock. Parts for a trade Hauler are set aside without holding the factory back. Orders are only suggested when they pay more than their inputs, and an industrialist's finished goods are suggested for sale at ordinary prices unless the market at HQ is already full of them.
- **Hovering a row shows where it is.** The map rings and names the systems a Next moves row is about (both ends of a trade route, and the route between them), including market events and forecasts. A system off the map or behind a panel gets a named arrow at the edge. The camera does not move until the row is clicked. Licence rows highlight nothing.
- **Changing it.** The Ranks tab of the Paths panel shows all four and switches. The first change is free at any time; after a change the next one waits 3 days. Ships, marks, licences and skill trees stay as they are, and no second starting fleet is given. Saves from before this have no focus: they keep the old Next moves and can pick one in Paths.
- **Patrols and surveys move on by themselves** (`roaming.logic.ts`). A patrol flies to the next charted fight it can win within 5 jumps of where it was sent. A survey fleet flies to the next system with fresh signals within 3 jumps, never into riskier space than it was sent to.
- **Trade routes grow with the corp.** A route loads what the bank can pay for instead of waiting for a full load. When a run between any two known markets nearby pays at least 1.5 times as much, Next moves offers to change the route, moving it to another system if needed; the change starts once the fleet is back and empty, and the new run is left alone for an hour. Suggestions for a new route search the same way, so an idle fleet may be sent to another system to load. Two routes are never offered the same lane at once.
- **Income.** Roaming made the old bounties and research core prices worth far too much (45M and 25M mk in a simulated day), so patrols regroup 10 minutes after each fight, and bounties and research core prices were cut. Following every suggestion for a simulated day now gives a net worth of 8.7M (Mercenary), 7.1M (Explorer), 4.2M (Industrialist) and 2.4M (Trader). After 3 hours it is 335K, 657K, 311K and 160K. These come from a script, not from playing. Later numbers are in [Idleverse_PATHS_AND_CHARTERS.md](Idleverse_PATHS_AND_CHARTERS.md).

**Not built yet:** choosing a home faction and a Settler path.

## Licences instead of corporation skills (December 2026)

Corporation skills were a timed queue in the style of EVE. They did two jobs at once, opening things and adding a few percent, and neither felt like a choice. The two jobs are now separate:

- **Licences** open things. They are bought with marks and work at once. 24 licences, 43 steps.
- **Skill trees** add power. Points come from the work itself, and a tree can never be filled.
- **Starting bonuses** cover what the old skills quietly added in the first days, so a new corporation earns about what it did before.

Pilots keep their own skills and training.

Older sections of this document name corporation skills such as Trade III or Signal Scanning as requirements. Read those as the licence that opens the same thing; the table is under System 4 in [Idleverse_SYSTEM_BLUEPRINTS.md](Idleverse_SYSTEM_BLUEPRINTS.md).

## Paths and region charters (December 2026)

Built, first pass: five ranks in every path, up to four focuses at once, six pairs of paths that work together, and region charters as the end game. The design, the simulated pace and what to watch when playing are in [Idleverse_PATHS_AND_CHARTERS.md](Idleverse_PATHS_AND_CHARTERS.md).

- It replaces two rules above: there is no 3-day wait between focus changes, and a corporation can follow more than one focus from rank 3.
- It replaces the mission boards of Phase 5 and the specialised structures of Phase 6.

## Combat, first pass (December 2026)

An audit found that combat was deep in logic but could not be won: hostile groups had strength 50–500, while a ship added 0.3–5.2, so even an easy Dim space group needed about ten cruisers. None of the combat bonuses were applied either. This pass makes it a real second way to earn.

- **Ratings.** Hull combat ratings are ten times larger (Frigate 15, Destroyer 30, Cruiser 52), so three frigates rate 45.
- **Bonuses now count.**
  - Corporation skills: Ship Handling, Gunnery and Combat Drill apply to every ship. Frigate, Destroyer and Cruiser apply to their own class only.
  - Each pilot's own skills apply to the ship they fly.
  - Fitted modules with a combat-rating effect apply to their ship.
  - The fleet commander's Combat Command adds damage and tank to the whole fleet.
  - Support ships remove 8% of each fight's hull damage, up to half.
  - All of this is `fleetCombatBonuses` in `combat.logic.ts`.
- **Hostiles.**
  - Strength ranges: Dim space 25–140 and 30–160, Dark space 120–450 and 140–500.
  - Strength leans toward the weak end of each range, so most Dim systems hold a group a small fleet can beat.
  - Groups respawn in 45 minutes to 2 hours, down from 4 to 12 hours. Bounties were cut in the focus pass below.
  - The group names are now original.
- **Patrols fight fights they can win.** A patrolling fleet engages only the strongest group its rating beats by 15% (`PATROL_ENGAGE_RATIO`), which wins about 83% of the time. When nothing qualifies, it waits instead of losing. A raid still fights its chosen target whatever the odds. A lost fight means hull damage, never lost ships. Patrolling fleets repair between fights; raiding ones don't.
- **Skills unlock orders.** Patrol needs Ship Handling II and raid needs Combat Drill I, from the corporation or from a pilot in the fleet. Before, only a pilot's skill counted, so the corporation skill unlocked nothing.
- **Game time.** Fights, respawns and escort fights run on game time, so offline catch-up resolves them properly.
- **Next moves.** An idle fleet that has the patrol skill and can beat a group within 5 jumps gets a "Patrol X" lead, showing the bounty, the route and the odds. Confirming it flies the fleet there with the patrol already set.
- **Checked in game.** Three frigates with Ship Handling II and Frigate III rate 54. Next moves offered a strength-32 group three jumps away for 28.8K mk, and the fleet flew there, won and took 1% hull damage.

## Trade routes under pirate pressure (December 2026)

Combat earned money but nothing needed it. Now pirates threaten loaded trade runs, so a fleet built from wings, traders plus a security wing, pays for itself. This is the first use of the wing idea; mining, hauling and exploration can follow the same pattern.

- **Ambushes.** Each Dim or Dark space system on a loaded leg has a 20% chance per live hostile group of an ambush, up to 60% (`systemAmbushChance`). Lit space is safe, and a group killed and waiting to respawn doesn't count. Ambushes are settled when the fleet arrives, seeded by the route and run number, so they are the same on replay and offline catch-up.
- **What an ambush costs.** An unguarded fleet gives up a quarter of the cargo it still carries, and never fights or takes damage. The share is rounded at random, so a small load loses the same share on average. The loss counts against that run's profit, adds to the route's `pirateLossTotal`, and is shown on the route as `lastAmbush` and in the inbox ("Pirates took cargo").
- **Security wings.** Ships in a fleet's combat wings guard it (`fleetSecurityRating`). They fight only a group they beat by the patrol margin. A win keeps the cargo, earns the bounty and loot, and drives the group off until it respawns. An outmatched wing lets the cargo go rather than fight, so it takes no damage. Combat wing ships repair as they fly.
- **Joining as a security wing.** A combat fleet can be sent to join a trade fleet (`sendFleetToJoin`). It flies to the route's pickup system and merges into the trade fleet as a "Security Wing" once both are stopped there (`tickFleetJoins`, `mergeFleetAsWing`). Any new order for the joining fleet cancels the join.
- **Next moves.**
  - Trade suggestions subtract expected pirate losses from their mk/h and say so when a route crosses pirate space.
  - A route expected to lose at least 3% of each load gets a "Guard <fleet>" lead for the idle combat fleet that cuts the most loss. The lead appears only if that fleet removes at least a quarter of the loss. It shows the saving per run and is urgent after a lost ambush.
- **Checked in game.** A route was pointed at a Dim system with three groups, a 10% expected loss each run. Next moves offered "Guard Trade Fleet" for the three-frigate Picket Squadron, saving 10.7K mk a run. Confirming it flew the squadron to the pickup system and merged it in as a Security Wing. Later runs were ambushed by a group too strong for it: the wing held back, took no damage and lost a share of the cargo.
- **Open.** Choosing safer but longer routes, and convoy size affecting ambush odds.

## Mining under pirate pressure (December 2026)

Dim and Dark space belts hold the better ore, and now the pirates there go after it. This reuses the trade pieces: one strike core (`pirateStrike` in `combat.logic.ts`) settles every fight, whether it is a trade ambush, a hauling ambush or a belt raid. The mining parts live in `piracy.logic.ts`.

- **Belt raids.** Once per game hour (`MINING_RAID_INTERVAL_SECONDS`), each fleet mining outside Lit space rolls the system's ambush chance: 20% per live group, up to 60% (`tickMiningRaids`). A fleet's first hour at work is never raided.
- **Who defends.** The fleet's combat wing ships at the belt (`beltGuardShips`) fight a group they beat by the patrol margin, which earns its bounty and loot. Unguarded or outmatched, the miners lose a quarter of the ore held at the belt, in the fleet's hold and in any hauling wing not away on a trip, and nobody takes damage.
- **Ore hauled home.** A fleet that flies its own ore home, and a hauling wing sent to HQ, both carry a laden path. It is settled for ambushes when they reach HQ (`settleHaulAmbushes`). A self-hauling fleet is guarded by its own security wing; a hauling wing is guarded by its escort wing.
  - Escorts used to fight the weakest group in every system they crossed, whatever the odds. That rule is gone: escorts now fight only ambushes they can win.
  - Unescorted haulers still pick the safest route.
- **Records.** Each fleet keeps its last raid or hauling ambush (`lastRaid`) and the total value of ore taken (`pirateLossValue`). The inbox says who raided or ambushed whom and what they took.
- **Next moves.** A fleet mining where raids would take at least 3% of its hold an hour gets a "Guard <fleet>" offer for the idle combat fleet that gains the most. The payoff counts the ore saved, priced at half a hold, plus the bounties expected from raiders the guards can beat. Confirming sends the fleet to join as a Security Wing at the belt.
- **Checked in game.**
  - Mining Wing Alpha was sent to mine at Kyris III-2, a Dim system with groups of strength 27 and 112.
  - Next moves offered "Guard Mining Wing Alpha" for a three-frigate fleet (rating 54) at about 4.5K mk/h. Confirming merged it in as a Security Wing.
  - On the next trip home, the Shardline Smugglers ambushed the fleet. The wing won 21.6K mk and all 3,985 units of ore arrived.
  - Thirty game hours of raids on a copy of the save: the guards drove off the weak group eight times (about 5.8K mk/h in bounties), and the strong group still took a quarter of the hold when it struck.
- **Open.** Mining wings that stop work during a raid, guard ratings shown on the fleet card, and exploration and outposts under the same pressure.

## Every skill does something (December 2026)

> The corporation's half of this was replaced by licences and skill trees, see [Licences instead of corporation skills](#licences-instead-of-corporation-skills-december-2026). The pilots' half still holds.

An audit found about a third of the skills had no effect: their modifiers were never read, or were read only by code the game no longer runs. Each one now changes play, or is gone. The shared helpers live in `shipSkills.ts`; `getPilotModifier` in `pilot.logic.ts` sums any modifier over a pilot's own skills.

- **Mining Frigate and Mining Barge.** The corporation skill raises the yield of its hull class: mining frigates for Mining Frigate, exhumers for Mining Barge (`corpMiningClassBonus`). A pilot's class skill now counts only when that pilot flies that class, the same rule combat uses (`getPilotMiningBonus(pilot, shipClass)`). Mining Barge also enlarges the ore hold of every mining frigate and exhumer.
- **Industrial.** Hauler holds grow with the corporation skill and the pilot's own skill (`shipCargoM3`). Haulers, and any ship in a hauling wing, travel faster between systems with corporation and pilot Industrial and the Logistics commander's haul speed (`getShipTransitWarpBonus`).
- **Hold sizes are skill-aware everywhere.** The fleet, wing and storage capacity helpers take the corporation modifiers and pilots, so trade runs, market loads, hauling wings, Next moves and the fleet screens all use the skilled hold.
- **Survey.** +4% ore a level from Dim and Dark space belts, stacking with the deep-core upgrade.
- **Electronics and Deep Scanning.** Each adds to every fleet's exploration scan strength, alongside Signal Scanning.
- **Module Tuning.** Each level raises the effect of every fitted module by 5%: mining, combat, scanning and warp (`moduleEffectScale`).
- **Retired.** Ice Harvesting and Drone Interfacing: the game has no ice belts or mining drones. Belt Geology lost its unread "ore scan depth" effect. Loading a save drops retired skills from corporation and pilot levels and training queues.
- **Checked in game.** The current save's Industrial I added 200 m³ to each fleet's hauling hold. The Skills screen shows Survey as "+4% ore from Dim and Dark space belts" and Electronics as "+5% scan strength", and the Mining group lists four skills.
- **Open.** The Fleets screen does not yet break a ship's hold or yield down by source, so a player cannot see which skill paid off.

## Exploration that runs itself (December 2026)

Scanning revealed sites, but after that little happened. A system rolled its signals once and stayed empty after that. Looting was a manual click, and ruins paid out an item that did not exist. Hideouts and wormholes did nothing, and Next moves never suggested scanning. Research cores, the main loot, are the only input for blueprint research and the Advanced blueprints it unlocks, so exploration now feeds industry. The new logic lives in `sites.logic.ts`.

- **Signals come back.** Every system rolls new signals each signal cycle (`SIGNAL_CYCLE_HOURS`, 6 hours), tracked per system in `galaxy.signalCycles` (`refreshSignals`). Revealed sites still waiting to be worked, and open wormholes, carry over into the next cycle.
- **Scanning fleets work what they find** (`tickSiteWork`, `workSite`). Loot goes to the corporation, and the inbox says what each site gave up.
  - Archives (need Hacking) give Electronic and Mechanical research cores. Ruins (need Archaeology) give Starship and Mechanical research cores plus salvage marks. Each skill level adds more, and riskier space pays more (`siteLoot`). The same site always gives the same loot.
  - Ore pockets give about 15 minutes of a belt's base output, using an ore from that security tier.
  - Hideouts are held by guardians: strength 40–110 in Dim space and 110–240 in Dark space (`siteGuardian`). A fleet fights them only when it beats them by the patrol margin, using the shared strike core, and a win pays the bounty and research cores. A fight it does not win costs hull damage and waits an hour before the next try.
  - The manual Loot, Mine out and Clear buttons on the System map run the same code.
- **Wormholes can be jumped** (`jumpWormhole`). A free fleet goes straight to the far side, which gets charted. Each ship uses 300 of the hole's mass, and the hole closes when there is not enough left for another ship. The site card names the destination and shows when the hole collapses.
- **A fleet state for it.** Scanning fleets show as Exploring.
- **Next moves.**
  - "Explore <system>" picks the nearby system with fresh signals that gives the best expected haul for this fleet, counting a bonus for uncharted systems, and forecasts the research cores (`forecastSites`). Confirming flies the fleet there and starts scanning (`exploreSystem`).
  - Once a fleet has worked out its system, the offer moves it on, so a scout keeps exploring with one tap per system.
  - A fleet with a recon wing gets this offer ahead of trade runs.
  - "Clear <site>" sends an idle fleet that beats a revealed hideout's guardians to clear it, for the bounty.
  - The map's right-click menu offers "Explore with <fleet>" for fleets in a system and "Explore here" for the nearest free fleet.
- **Checked in game.**
  - A Covert Ops in a recon wing at HQ was offered "Scan Firstlamp, ~2 research cores". Confirming it revealed a ruin and worked it: 2 Starship and 1 Mechanical research cores plus 5.5K mk, with both steps in the inbox.
  - Next moves then offered "Explore Vela Prime", 2 jumps away through Dim space. The fleet flew there, scanned, and found a hideout held by strength-62 Site Sentinels. At a rating of 12 it left the site alone and took no damage, and the card said "Needs a stronger fleet".
  - A wormhole at Vela Prime took the fleet to Ostara B in Dark space. The system was charted, the hole dropped from 3.0kt to 2.7kt, and the fleet kept scanning on the far side.
- **Open.**
  - New single-ship fleets still start with a mining wing, even for a scout hull.
  - Research cores have no market price, so they cannot be sold and do not count toward net worth.
  - Escalations from hideouts, and relic finds that unlock unique blueprints, would give exploration a longer arc.

## Play from the map (December 2026)

The galaxy map was the best screen, but the panels beside it did not give enough to decide, and it was not clear how to act on a decision. Managing a fleet was buried in tabs. The design was drawn on a canvas board first ("Play from the map"), then built.

- **System card.** Clicking a star opens a card that answers "what can I do here, and is it worth it?" (`selectSystemDecision`, `SystemDecisionCard`).
  - Header: jumps and flight time from HQ, the station and its faction, and the market tier.
  - "Do here": up to four actions, sorted by mk/h (for mining, after haul trips). Each row shows its value and the % change from what the fleet does now, a stats line (fleet · jumps · flight time · worst security), what that fleet stops doing, a "Compare with now" table, and one button that gives the order. A row never suggests a belt that would earn less after haul trips than the fleet earns now.
  - "Market here" is a table: good, price here, price at HQ, % against HQ and units held, sorted by the size of the price gap.
  - Locked rows say why, with a "How to get one" button that opens skills or the fleet screen.
  - "Market here" compares each good with HQ: Cheap · buy, Pays well · sell, or About the same.
  - Belts and Danger boxes. The map draws the trip as a dashed route.
- **Fleet job mode.** Selecting a fleet shows a job bar (Mine, Trade, Haul home, Explore, Patrol, Move). Each button shows its best payoff or why it is locked (`selectFleetJobs`, `FleetJobMode`).
  - Picking a job lights the stars where it can do that job, with a payoff label on each. Other stars dim, and the camera frames the fleet and its targets. A banner says what to pick, with Cancel; Escape also cancels.
  - Hovering a target draws the route. Picking one opens a preview: stats, an amber note on what it stops, path safety, and a Start button.
- **Mining elsewhere** is a real order now (`mineAt`). The fleet flies to the system and starts on the belt when it arrives (`arrivalTask`, `tickArrivalTasks`). Sending it anywhere else on the way drops the task.
- **Fleet page.** The fleet's first tab is now an Overview (`FleetOverview`):
  - a plain sentence on what the fleet is doing, a strip showing its work cycle (Mine → Hold full → Haul home → Back), and its income at HQ prices (`fleetOreIncomePerHour`);
  - a "Give it a different job" grid that opens job mode on the map;
  - wing cards that say what each wing is for;
  - a suggestion to add a hauling wing, with the next real step toward one;
  - Commander and Fighting style boxes.
  - Disband moved to a "⋯" menu. The old orders view was removed.
- **Fleet inspector** shows the fleet's real state (Mining, Hauling, Exploring…) and what it is doing, instead of "Holding" and "Stationary".
- **Map clicks and search.**
  - Charted stars win a near-miss click over uncharted ones, and a near miss on an uncharted star no longer flies the camera there.
  - Search shows a list of matching charted systems, with security, an HQ tag and fleet counts. Enter or a click flies to the system and opens its card.
- **Buying and freight (December 2026).** A system card's Trade tab sells every good on that market next to what HQ pays. Buying never delivers: goods wait at the station (`GoodsHere`, `BuyHere`). The tab is labelled "Buy & trade" and has three views, Buy, Your goods and Routes; the Intel tab leads there with a pinned "Buy goods here" button and a Buy button on each market row. The Buy view sorts goods into the Market's groups (`MARKET_GROUPS`: Ores, Minerals, Parts, Modules) with filter buttons pinned above the list. All shows the first few of each group plus every good that sells higher at HQ; one group shows everything in it. Clicking a good opens its price and freight details under its row. Each kind has its own starting amount and quick buttons (`BUY_AMOUNTS`: ores and minerals 1K, 10K, 50K; parts 10, 100, 1K; modules 1, 5, 10), and remembers its own amount while the view is open. The Market panel's Buy tab has the same groups plus Hulls, and lists the cheapest offer for each good until one good is picked, then the cheapest markets for it.
  - "Your goods here" sells them on the spot or moves them to HQ or any visited station. A table compares one of the corporation's fleets with a paid courier: freight, time, trips, jumps, pirate risk and profit.
  - Systems holding goods get a map marker, and couriers show in the activity rail.
- **Comparison tables (December 2026).** Every job option carries rows measured against the fleet's baseline (`compareRows`, `CompareTable`): Now, This and Change, with ▲ good and ▼ bad in emerald and rose. The baseline for a fleet hauling between mining runs is the belt it returns to.
  - Mining rows: Belt richness, Ore/h while mining, mk/h while mining, Trip to HQ, mk/h after haul trips, Trip there, Worst security. "After haul trips" counts the time a fleet without haulers stops mining to carry each hold to HQ and back, so a rich belt far from HQ can earn less than a poor belt at HQ.
  - The job bar, map labels and fleet page cards show the sort value and its % change. The full rows show on hover and in the preview.
  - The fleet page's hauling wing card is a table: time spent mining, average ore/h and mk/h now and with haulers, hold fill time and the mining time lost per trip (`haulerGain`).
- **Phone.** Paused (desktop first). The phone layouts from this pass still exist but are not kept up to date.
- **Checked in game.** In a fresh save, Arix Expanse's card offered "Mine Ferrock Belt" with Mining Wing Alpha 54s away and the warning that it stops mining Ferrock Belt at HQ (4.8 ore/s). In Mine mode, six stars lit up with ore/s labels. Start mining flew the fleet one jump, and it was mining at 8.6 ore/s on arrival. Search for "arix" listed Arix Expanse first with "1 fleet", and Enter opened its card.
- **Open.**
  - The Do here list is empty for a system the fleet already mines. It could show the fleet's own numbers there.
  - Trade, explore and patrol rows have no haul or upkeep cost yet, so their mk/h is gross.

## Next

- Extend the hauler chain to a pilot and a first trade route, with a profit hint in place of the raw route form.
- Starting market A→B→C: sell from day one with a broker fee, an early shortage a few jumps away, and the price moving after the player's own sale. Also a visible "+marks" moment on each manual sale, and net worth that doesn't drop while ore is in the refinery.
- Phone pass: a home button on the map, search that flies the camera, label collision for systems, regions and belts, merged toasts, "Mine here" on fleet orders, the route preview kept in view, and the stall reason on the fleet card.
- Open: a "surveyed" tier, where charted-only systems hide deposit richness and live stock until a visit, and whether only Lit space markets broadcast their prices.

---

# Initiative — Corporation Posts (Expansion)

**Status:** first and second passes and Depot hops built, December 2026.

## Goal

Let the corporation grow across the map. It anchors posts in other systems, each of which extends its reach, deepens a market or adds production. Posts are built from refined minerals and factory parts, so mining matters through production.

## Decisions

- **One structure in three tiers**, built and upgraded one step at a time from the system inspector or the map's right-click menu. A fleet must be parked in the system.
  - **Relay** (200k marks, 20 Hull Plate, 10 Sensor Cluster): when anchored, it charts every system within 10 LY, so their prices and events become visible. While it works, it forecasts market events within that reach 6 hours ahead, naming the system, even without Market Intelligence. These show under "Coming up" in Next moves as "seen by" the post.
  - **Depot** (1M mk, 3,000 Ferrite, 1,000 Galvium, 30 Hull Plate, 10 Condenser Coil): a market the corporation can sell at from anywhere, picked with "Sell at" on the Sell tab. Local stock runs 40% deeper. Auto-sell still sells at HQ.
  - **Outpost** (3M mk, 1 Outpost Core): +10% manufacturing speed across the corporation, and stock runs 80% deeper. The older "Anchor an Outpost Core" button still makes one directly.
- **Post limit:** one post per level of the new **Starbase Logistics** skill (Industry, rank 3, needs Industry II and Trade II).
- **Where posts can go:** Lit space needs 250 standing with the system's faction. Dim space and Dark space are open.
- **Keeps NPC traders away:** once pushed out of a route, NPC traders stay away three times as long where the corporation has a working post at one end, and do not come back while it has one at both.
- **Dark space pays for its risk:** a Dark space post sees 15 LY instead of 10, and its extra market depth is 1.5× (Depot +60%, Outpost +120%).
- **No marks upkeep.** Raiders hit working Dark space posts about once every three days, on a fixed hourly schedule per post. Each fleet with combat rating 50+ parked at the post halves that chance. A raided post gives no effects until repaired, which costs a quarter of its tier's marks cost. It is never destroyed. Raids send an Inbox note, and Next moves offers the repair.
- **Net worth:** each post counts for half of what its tiers cost, with goods at their base price, plus the goods in its storage at base price.
- **Depot hops:** Depots store 60,000 m³ and Outposts 240,000 m³ for trade routes. A route whose end has one gets a switch to load from that post's storage instead of buying (or loading at HQ), or to unload into it instead of selling (or keeping at HQ). Both switches are on each route and in the New route form. Stored goods keep what they cost the corporation, so:
  - the leg that unloads only moves stock and never pauses for loss;
  - the leg that loads is judged against the stored cost, so it auto-pauses and leaves the goods stored while selling would lose money.
  - A route waits while its post is damaged, its storage is empty, or full. Unloading drops what fits and waits with the rest.
  - The inspector lists what each post stores and at what cost.
- **Saves stay compatible:** outposts anchored before tiers existed count as full Outposts.
- **Prestige** (not built yet): posts reset with each new galaxy; Starbase Logistics carries over.

## Follow-Up Slices

- Selling straight from post storage on the Sell tab.
- Map styling per tier, and a "Posts" lens showing good places to anchor.
- HQ moves to an Outpost.

## Files Likely Affected

- `src/game/systems/factions/posts.ts` (new), `posts.test.ts` (new), `src/ui/inspector/PostSection.tsx` (new), `market.logic.ts` (market depth), `manufacturing.logic.ts`, `tickRunner.ts` (raids), `notification.logic.ts`, `leads.ts`, `systemActions.ts`, `useMapOrders.ts`, `SellView.tsx`, `skills.config.ts`, `faction.types.ts`

---

# Initiative — Mobile-First Responsive Rollout
> **Status:** Active
> **Last updated:** March 2026
> **Depends on:** Universal bottom navigation shell, current panel state persistence, Star Map redraw-performance fixes

## Goal

Shift the application toward a mobile-first layout model without throwing away the current desktop presentation. Phone and tablet are both first-class targets. Galaxy Map is the pilot implementation because it contains the hardest layout constraints: canvas rendering, fixed side rails, hover-only intel, and route planning controls that currently assume desktop width.

## Scope

- Add a shared viewport and input-capability hook for UI layout decisions.
- Refactor Galaxy Map so narrow or coarse-pointer layouts use full-screen map presentation with slide-up drawers instead of fixed left and right rails.
- Refactor System Panel so compact or coarse-pointer layouts keep the system scene primary while moving inspection detail into a bottom sheet and reflowing anomaly controls for narrow widths.
- Preserve the current desktop information density and overall visual direction as much as possible.
- Use tap-driven intel on touch-oriented layouts instead of relying on hover-only discovery.
- Explicitly out of scope for this first rollout slice: a whole-app panel refactor in one pass, redesigning desktop visuals, or changing underlying galaxy, fleet, or routing logic.

## Implementation Outline

1. Add shared viewport primitives in the UI layer so responsive branching does not depend on ad hoc `window.innerWidth` checks scattered across panels.
2. Convert Galaxy Map into a responsive shell with desktop rails on large viewports and slide-up drawers for filters and intel/route on phone and tablet layouts.
3. Apply the same responsive shell rules to System Panel so the orrery stays scene-first on compact layouts, body and fleet inspection moves into a drawer, and anomaly actions remain touch-safe without altering desktop density.
4. Reuse the validated Galaxy Map and System Panel patterns across the rest of the application after the drawer, touch-target, and compact-shell behavior is proven in both canvas-heavy panels.

## Risks / Open Questions

- Canvas-heavy panels can regress performance if responsive overlays accidentally reintroduce redundant redraw triggers.
- Some existing panels still assume fixed-width desktop telemetry blocks and will need phased follow-up rather than blanket CSS tweaks.
- Touch-friendly tap-to-peek behavior must stay readable without breaking the desktop hover workflow.

## Current Decisions

- Phone and tablet are equally important targets.
- Galaxy Map stays map-first on compact layouts.
- System Panel stays scene-first on compact layouts.
- Filters and intel/route move into slide-up drawers on touch-oriented or narrow viewports.
- System inspection detail moves into a slide-up drawer on touch-oriented or narrow viewports, while the desktop right rail remains in place.
- Tap-to-peek replaces hover-only intel on touch-oriented layouts.
- Touch layouts must retain direct map manipulation: one-finger drag orbits the map and two-finger pinch/pan handles zoom plus camera translation.
- The System scene mirrors the Galaxy Map touch model on compact layouts: one-finger drag orbits the scene and two-finger pinch/pan handles zoom plus camera translation.
- The System scene should scale rendered object mass with zoom so orbit spacing and visible body or belt size stay visually coherent when the camera pulls back.
- Desktop visuals should remain close to the current implementation.

## Files Likely Affected

- `src/ui/hooks/useResponsiveViewport.ts`
- `src/ui/layouts/GameLayout.tsx`
- `src/ui/panels/StarMapPanel.tsx`
- `src/ui/panels/SystemPanel.tsx`
- `src/index.css`
- `docs/Idleverse_AI_Architecture.md`
- `docs/Idleverse_DESIGN_PLAN.md`

---

# Initiative — Activity Bar Cleanup
> **Status:** ✅ Shipped — March 2026
> **Last updated:** March 2026
> **Depends on:** Existing panel telemetry, `ActivityBar`, `FlairProgressBar`, and command-deck card patterns

## Goal

Retire the `ActivityBar` component so operational panels emphasize concrete numbers, ETA, queue pressure, throughput, and explicit state copy instead of abstract activity strips.

## Scope

- Remove `ActivityBar` completely from the UI.
- Remove redundant activity strips from cards that already surface real completion progress or ETA.
- Keep richer `FlairProgressBar` treatment only on high-value completion progress surfaces.
- Preserve small status dots for now.
- Explicitly out of scope: a broad pulse-dot cleanup or redesigning every progress component in one pass.

## Implementation Outline

1. Remove the shared `ActivityBar` primitive and replace its remaining panel usages with direct KPI rows, concise state copy, or nothing at all when the surrounding card already carries the signal.
2. Strip duplicate activity surfaces from manufacturing, reprocessing, mining, overview, market, fleet, and system panels.
3. Keep only explicit progress bars where the player is tracking a real completion target.

## Risks / Open Questions

- Without abstract activity strips, card copy and KPI ordering have to keep active vs idle states obvious.
- A later pass may still trim some explanatory copy now that the bars are gone.

## What Was Built

- Retired `src/ui/effects/ActivityBar.tsx` entirely.
- Removed activity-strip usage from manufacturing, reprocessing, mining, overview, market, fleet, and system panels.
- Kept true completion progress bars only on surfaces where the player is watching an actual timer or completion percentage.

## Files Likely Affected

- `src/ui/panels/ManufacturingPanel.tsx`
- `src/ui/panels/ReprocessingPanel.tsx`
- `src/ui/panels/OverviewPanel.tsx`
- `src/ui/panels/FleetPanel.tsx`
- `src/ui/panels/MiningPanel.tsx`
- `src/ui/panels/MarketPanel.tsx`
- `docs/Idleverse_AI_Architecture.md`
- `docs/Idleverse_DESIGN_PLAN.md`

---

# Initiative — Compact Metric Density Pass
> **Status:** Active
> **Last updated:** March 2026
> **Depends on:** Existing command-deck KPI rows, panel-local `CommandMetric` patterns, responsive grid shells

## Goal

Reduce the visual bulk of the recurring KPI boxes used across major panels without stripping out information. The intent is to keep Idleverse data rich but materially tighter by standardizing on one compact shared metric-card primitive and trimming the repeated padded wrapper bands that currently make Market, Mining, Manufacturing, Reprocessing, Overview, and parts of System feel overbuilt.

## Scope

- Extract a shared compact metric-card primitive from the duplicated panel-local `CommandMetric` implementations.
- Use Fleet's tighter KPI sizing as the baseline density target for the shared component.
- Preserve whole-card click targets for interactive metric cards.
- Tighten the repeated command-deck wrapper padding around stacked KPI rows.
- Apply the first implementation sweep to Market, Mining, Reprocessing, Manufacturing, Overview, and System panels.
- Explicitly out of scope: a broader typography redesign, non-metric card redesign, or a general content-reduction pass.

## Implementation Outline

1. Document the shared compact-metrics direction in the architecture and design docs before changing panel code.
2. Add a shared compact metric-card primitive under `src/ui/components/` that supports both static and clickable whole-card variants.
3. Replace duplicated `CommandMetric` implementations in the most visibly inflated panels and tighten their outer wrapper bands at the same time.
4. Review stacked KPI rows, especially in Market, and merge or remove obvious duplicate decks only where compactness still suffers after the shared component lands.

## Risks / Open Questions

- Over-tightening cards can make dense panels feel cramped if grid breakpoints and truncation rules are not reviewed alongside padding.
- Panels with interactive metric cards must keep whole-area click behavior rather than regressing to tiny button targets.
- System still carries some inline-style surfaces, so the shared primitive may not absorb every deck in the first pass.

## Files Likely Affected

- `src/ui/components/CompactMetricCard.tsx`
- `src/ui/panels/MarketPanel.tsx`
- `src/ui/panels/MiningPanel.tsx`
- `src/ui/panels/ReprocessingPanel.tsx`
- `src/ui/panels/ManufacturingPanel.tsx`
- `src/ui/panels/OverviewPanel.tsx`
- `src/ui/panels/SystemPanel.tsx`
- `docs/Idleverse_AI_Architecture.md`
- `docs/Idleverse_DESIGN_PLAN.md`

---

# Initiative — Reward Spikes Framework
> **Status:** Active
> **Last updated:** March 2026
> **Depends on:** Existing combat loot, anomaly rewards, save migration pipeline, notification shell

## Goal

Add a reusable reward architecture that creates stronger dopamine hits without breaking Idleverse's idle pacing. The first implementation slice introduces a save-backed premium item inventory, a shared reward resolver, and combat-driven chase drops while keeping normal bounty and resource loot intact.

## Scope

- Add a canonical reward inventory and reward history model to `GameState.systems`.
- Add a shared reward registry and resolution engine under `src/game/systems/rewards/`.
- Integrate fleet combat with premium item drops and reward-history recording.
- Keep normal resource loot and credits in the existing economy flow.
- Explicitly out of scope: mining spike rewards, trading premium items, hard inventory caps, and deep affix/crafting systems.

## Implementation Outline

1. Extend save-backed state with inventory, reward history, discovery tracking, and migration support.
2. Add data-driven reward definitions plus a shared resolver that can emit both resources and premium items.
3. Route combat victory rewards through that shared resolver, then follow with mining and UI celebration slices.

## Risks / Open Questions

- Existing doctrine and HQ loot multipliers already affect resource loot, so premium-drop scaling must stay conservative and separate.
- Inventory UX is not shipped in this slice yet, so player-facing surfacing depends on later UI work.
- Mining still lacks jackpot logic until the next implementation pass lands.

## Files Likely Affected

- `src/types/game.types.ts`
- `src/types/combat.types.ts`
- `src/stores/initialState.ts`
- `src/game/persistence/saveLoad.ts`
- `src/game/systems/rewards/`
- `src/game/systems/combat/combat.logic.ts`
- `docs/Idleverse_SYSTEM_BLUEPRINTS.md`
- `docs/Idleverse_AI_Architecture.md`
- `docs/Idleverse_BALANCE_FORMULAS.md`
- `docs/Idleverse_RESOURCE_REGISTRY.md`

---

# Initiative — Layered Content Expansion
> **Status:** Active
> **Last updated:** March 2026
> **Depends on:** Manufacturing queue, fleet fitting, timed fleet travel, current Standard/Advanced ship pipeline

## Goal

Broaden the midgame industrial ladder so progression does not stall at destroyer-era hulls and a thin fitting catalog. The approved direction is foundation-first: make modules real manufactured inventory, add one new ore-to-mineral branch, add shared cruiser-support components, and use that base to unlock the first cruiser-class hull and its supporting module family.

## Scope

- Convert all current Standard modules into manufactured inventory items with starter blueprints, market pricing, and save-safe migration support.
- Add the Ionite → Fluxite Dim space resource branch to widen midgame mineral sourcing.
- Add shared Tier 3 industrial parts: Armor Honeycomb, Reactor Lattice, and Targeting Bus.
- Add the first cruiser-support module family via Fire Control/II.
- Add the first cruiser-class hull and its manufacturing recipe.
- Explicitly out of scope: Advanced cruisers, faction cruiser variants, exploration-loot content chains, and a full second module balance pass.

## Implementation Outline

1. Ship the fitting foundation: module resources, module recipes, starter BPOs, and module consumption/return rules for fitting, removal, recall, and save migration.
2. Ship the new industrial branch: Ionite belt, Fluxite mineral, and the shared cruiser-support components that feed modules and hulls.
3. Ship the first visible payoff: Tracking Computers, Cruiser hull manufacturing, market visibility, and doc/balance sync.

## Risks / Open Questions

- Market, dev, and utility surfaces must read canonical registry exports rather than stale hardcoded item lists or future content waves will drift again.
- Module recipes are now broad, but a later pass should decide which modules deserve skill gating or Advanced upgrade paths.
- Cruiser content currently lands as a single broad combat hull; specialized cruiser branches remain a follow-up wave.

## Files Likely Affected

- `src/game/resources/resourceRegistry.ts`
- `src/game/systems/manufacturing/manufacturing.config.ts`
- `src/game/systems/fleet/fleet.config.ts`
- `src/game/systems/fleet/fleet.logic.ts`
- `src/game/systems/mining/mining.config.ts`
- `src/game/systems/reprocessing/reprocessing.config.ts`
- `src/stores/initialState.ts`
- `src/stores/gameStore.ts`
- `docs/Idleverse_RESOURCE_REGISTRY.md`
- `docs/Idleverse_SYSTEM_BLUEPRINTS.md`
- `docs/Idleverse_BALANCE_FORMULAS.md`

---

# Initiative — Manufacturing Panel Overhaul
> **Status:** Active
> **Last updated:** March 2026
> **Depends on:** Existing manufacturing queue, blueprint research/copy systems, current UI primitives

## Goal

Refresh the manufacturing panel with the same higher-effort treatment as the reprocessing tab, but tuned for Idleverse's preferred UI flavor: dense, compact, data-forward, and only subtly animated. The panel should reduce jobs-versus-blueprints fragmentation without changing the underlying manufacturing, research, or copy mechanics.

## Scope

- Keep the existing `jobs` and `blueprints` tabs for now.
- Make the `jobs` view operationally complete by surfacing production queue state, research/copy activity, and Advanced blueprint copies readiness in one place.
- Tighten queued-job presentation into expandable compact rows with stronger hierarchy and better ETA surfacing.
- Make Advanced recipe blockers visible before queue attempts.
- Explicitly out of scope: manufacturing logic changes, blueprint system redesign, or fully merging both tabs into one monolithic panel.

## Implementation Outline

1. Add a compact manufacturing command header with queue load, lab load, speed grade, and a subtle activity indicator.
2. Integrate research/copy telemetry and Advanced readiness into the jobs view so common production work no longer requires constant tab switching.
3. Replace flat queued-job rows with expandable dense operational rows and tighten recipe cards for faster scanning.

## Risks / Open Questions

- The jobs view can become noisy if research/copy telemetry is surfaced too aggressively; density has to stay scan-friendly.
- Keeping tabs while reducing fragmentation is lower risk, but a future pass may still want a single-scroll manufacturing surface.
- The current panel already has strong Advanced mechanics; the main risk is UX regression from over-condensing controls.
- The new themed icon pass should replace player-facing emoji consistently across nav, headers, alerts, and status chips so the UI does not end up with two conflicting visual languages.

## Files Likely Affected

- `src/ui/panels/ManufacturingPanel.tsx`
- `src/ui/components/PanelInfoSection.tsx`
- `src/ui/effects/ActivityBar.tsx`
- `src/ui/components/FlairProgressBar.tsx`

---

# Initiative — Reprocessing Panel Overhaul
> **Status:** Active
> **Last updated:** March 2026
> **Depends on:** Existing reprocessing queue, auto-reprocessing thresholds, current UI primitives

## Goal

Refresh the reprocessing panel with the same higher-effort treatment as manufacturing: dense, operational, subtly animated, and easier to scan as a live refinery console rather than a flat form plus queue. The underlying reprocessing mechanics remain unchanged.

## Scope

- Add a compact command deck with queue load, efficiency, auto-line status, and live refinery activity.
- Tighten auto-refinery cards so they expose surplus, ready batches, queued batches, and line state at a glance.
- Replace flat queued-job rows with expandable compact refinery rows.
- Keep the current mechanics and controls, but make the panel feel more alive and more operationally legible.
- Explicitly out of scope: reprocessing logic changes or any new industrial mechanics.

## Implementation Outline

1. Add the command deck and refinery activity strip at the top of the panel.
2. Enrich auto-refinery cards with denser telemetry and semantic status treatment.
3. Upgrade the manual queue section with stronger active-job presentation and expandable queued-batch rows.

## Risks / Open Questions

- Reprocessing is simpler than manufacturing, so added telemetry has to stay compact enough to avoid feeling ornamental.
- Auto-refinery lines need to feel alive without obscuring the manual queue flow.
- If the panel becomes too tall, a later pass may need more aggressive progressive-disclosure defaults.

## Files Likely Affected

- `src/ui/panels/ReprocessingPanel.tsx`
- `src/ui/components/PanelInfoSection.tsx`
- `src/ui/effects/ActivityBar.tsx`
- `src/ui/components/FlairProgressBar.tsx`

---

# Initiative — Overview Operations Deck Refresh
> **Status:** Active
> **Last updated:** March 2026
> **Depends on:** Existing Overview operations mode, UI navigation store, current industrial panel language

## Goal

Tighten the Overview operations mode so it behaves like a real command deck: dense, read-only, and better aligned with the newer manufacturing and reprocessing panel treatment. The overview should stay a summary surface, but it should expose live tempo and industrial posture faster.

## Scope

- Add a compact operations command deck that summarizes corporation training, industry, refinery load, and fleet tempo.
- Upgrade the overview manufacturing card so it carries the denser industrial language used in the full manufacturing panel.
- Keep the overview read-only and drill-down oriented; no queue-management controls are added here.
- Explicitly out of scope: rewriting the full overview layout or moving system-panel controls into the dashboard.

## Implementation Outline

1. Add a top-level command deck with normalized activity feedback and drill-down navigation.
2. Refresh the manufacturing summary card with richer queue, lab, and blueprint telemetry.
3. Validate that operations mode still reads as a summary surface rather than a second full system panel.

## Risks / Open Questions

- The overview already has many cards, so added density must improve scan speed rather than just add noise.
- Click targets need to stay clearly navigational and not imply direct system control from the dashboard.
- If future system cards adopt the same density, the overview may need stronger grouping or collapsible sections.

## Files Likely Affected

- `src/ui/panels/OverviewPanel.tsx`
- `src/ui/effects/ActivityBar.tsx`
- `docs/Idleverse_DESIGN_PLAN.md`

---

# Initiative — Market Panel Overhaul
> **Status:** Active
> **Last updated:** March 2026
> **Depends on:** Existing market listings, auto-sell settings, trade route automation, current UI primitives

## Goal

Turn the Market into a living economic operations surface instead of a flat sell table plus route form. The first slice should stay lightweight rather than becoming a full order-book simulator: reuse per-system local prices, live price pressure, and routing to support galaxy-wide remote buying with delivery-service tax, while rebuilding the panel so comparison and action are faster on both desktop and compact layouts.

## Scope

- Add galaxy-aware buy browsing for visible systems with compact filters for resource, region, faction, security posture, and route preference.
- Add remote purchasing. (First built with instant delivery and a delivery tax; since December 2026 goods wait at the station for a fleet, or an optional paid courier.)
- Make manual selling and market analytics feel local and alive by grounding them in per-system prices instead of static-only presentation.
- Rebuild the Listings tab into a compact command deck that supports both selling and buying without losing dense telemetry.
- Rework route analytics and creation flow so they share the same vocabulary as the living market: spread, route friction, realized profit, and safety posture.
- Explicitly out of scope: player-created market orders, deferred hauling fulfillment for player purchases, deep NPC order books, and a heavy economy rewrite.

## Implementation Outline

1. Extend market simulation helpers so the panel can derive remote listings, delivered-price quotes, and route-aware delivery tax from the existing local-price and route systems.
2. Add store actions for remote purchasing and update manual market selling to respect the current system's live market price.
3. Rebuild Listings into a compact buy-and-sell command surface with progressive disclosure, stronger scanning aids, and high-value analytics.
4. Rework the Trade Routes tab so route creation and route performance read as extensions of the living market instead of a separate logistics sub-tool.

## Risks / Open Questions

- The market spans many resources and locations, so data density can become unreadable if the buy browser and sell inventory compete for the same visual hierarchy.
- Delivery tax has to feel legible and fair. If the surcharge is opaque, remote buying will feel arbitrary rather than strategic.
- A lightweight first slice still needs strong market identity; otherwise the panel risks becoming a search form bolted onto the old sell table.

## Files Likely Affected

- `src/ui/panels/MarketPanel.tsx`
- `src/game/systems/market/market.logic.ts`
- `src/stores/gameStore.ts`
- `src/stores/initialState.ts`
- `src/types/game.types.ts`
- `src/game/persistence/saveLoad.ts`
- `src/game/galaxy/route.logic.ts`
- `src/ui/components/PanelInfoSection.tsx`
- `docs/Idleverse_AI_Architecture.md`
- `docs/Idleverse_SYSTEM_BLUEPRINTS.md`
- `docs/Idleverse_BALANCE_FORMULAS.md`
- `docs/Idleverse_DESIGN_PLAN.md`

---

# Initiative — Mining Panel Overhaul
> **Status:** Active
> **Last updated:** March 2026
> **Depends on:** Existing fleet mining view, hauling wing storage model, current UI primitives

## Goal

Refresh the mining panel so it reads as a live extraction console rather than a stack of static fleet cards. The target is denser telemetry around ore flow, storage pressure, and hauling posture while keeping the underlying mining and hauling loop unchanged.

## Scope

- Add a compact mining command deck with fleet count, ore flow, cargo pressure, and hauling status.
- Tighten mining fleet cards so ore throughput, storage state, hauling posture, and belt security are easier to scan.
- Preserve the current drill-down shape and haul dispatch control.
- Explicitly out of scope: mining balance changes, hauling logic changes, or wing-behaviour redesign.

## Implementation Outline

1. Add a panel-level command deck with normalized activity feedback.
2. Enrich fleet cards with denser metrics and stronger operational status treatment.
3. Validate that the panel remains readable with multiple fleets active at once.

## Risks / Open Questions

- Mining surfaces can get repetitive when several fleets mirror the same structure, so the denser cards still need strong scan hierarchy.
- Cargo and hauling telemetry should clarify pressure without overshadowing the ore-output view.
- Mining-panel haul controls must call haul-aware fleet actions rather than generic move orders, otherwise HQ unload-and-return state is skipped for whole-fleet haul trips.
- Fleet and mining surfaces should describe concrete activity states like heading to a named system, returning to HQ, or mining on a named belt instead of generic labels like transit or active, and fleet-level summaries must aggregate wing state rather than assuming one fleet-wide mining posture. Wing rows should surface their own activity detail directly in the wing section, including fleet-level movement or combat posture when that wing is participating.
- A later pass may still want progressive disclosure if mining fleet counts grow significantly.

## Files Likely Affected

- `src/ui/panels/MiningPanel.tsx`
- `src/ui/effects/ActivityBar.tsx`
- `docs/Idleverse_DESIGN_PLAN.md`

---

# Initiative — Fleet Operations Tab Refresh
> **Status:** Active
> **Last updated:** March 2026
> **Depends on:** Existing FleetPanel operations tab, recruitment offers, hangar deployment, current UI primitives

## Goal

Refresh the Fleet operations tab so it reads like a compact staffing and deployment console rather than a flat list of deploy buttons plus candidate cards. The mechanics stay the same; the change is density, hierarchy, and operational scan speed.

## Scope

- Add a fleet-operations command deck covering hangar readiness, recruitment pressure, affordable hires, and payroll runway.
- Tighten deployable-hull rows so hangar actions read like operational launch lines.
- Enrich recruitment cards with stronger status treatment and clearer payroll impact.
- Explicitly out of scope: fleet-combat logic, fleet-tab redesign, or pilot/ship data model changes.

## Implementation Outline

1. Add a top command deck with normalized activity feedback.
2. Tighten hangar deployment rows around availability and deploy posture.
3. Improve recruitment card hierarchy with clearer milestone and affordability state.

## Risks / Open Questions

- The fleet panel is already large, so operations-only changes need to avoid leaking a new style mismatch into the other tabs.
- Recruitment cards can become noisy if recommendation text and preview skills dominate the compact layout.
- A later pass may still want a broader fleet-panel consistency sweep after the operations tab lands.

## Files Likely Affected

- `src/ui/panels/FleetPanel.tsx`
- `src/ui/effects/ActivityBar.tsx`
- `docs/Idleverse_DESIGN_PLAN.md`

---

# Initiative — System Panel Refresh
> **Status:** Active
> **Last updated:** March 2026
> **Depends on:** Existing anomaly tab, station/outpost controls, mining assignment flow, and StarMap camera patterns

## Goal

Replace the old orrery presentation with a more spatial, camera-driven system view that feels closer to the galaxy map while preserving the SystemPanel's operational role. The focus is a readable 3D scene, constrained orbit camera, stronger hover inspection, and a cleaner adaptive inspector without disturbing mining, anomaly, docking, or tutorial flows.

## Scope

- Replace the orrery with a camera-driven 3D system scene that supports orbit, pan, zoom, and focus nudges.
- Add hover-rich object inspection for bodies, fleets, and key structures directly in the scene.
- Replace the heavier right-side rail with a single adaptive inspector that reacts to hover and explicit selection.
- Preserve body selection, mining assignment, fleet scanning, station/outpost controls, warp blocking, and anomaly interactions.
- Explicitly out of scope: mining logic changes, anomaly-system redesign, literal ship/station 3D models, or a WebGL migration.

## Implementation Outline

1. Port the StarMap camera model into a system-scale canvas scene and replace the old orrery rendering path.
2. Rebuild hover, click, and focus behavior around bodies, fleets, and structures while keeping current operational actions intact.
3. Convert the right rail into an adaptive inspector and then polish remaining layout and styling debt around the new scene.

## Risks / Open Questions

- The SystemPanel is still largely inline-styled, so the scene rewrite can easily leave the file feeling half-modernized unless follow-up cleanup continues.
- Hover-rich inspection can become noisy if the scene and inspector both compete for attention at once.
- Structure placement in the new scene is currently representational rather than simulation-accurate; a later pass may want richer structure staging.

## What Was Built

- Added a new `SystemSceneCanvas` rendering path with constrained orbit camera, pan, wheel zoom, and reset behavior.
- Replaced the orrery tab presentation with a 3D system scene that renders planets, moons, belts, local fleets, and service structures as readable spatial abstractions. Belt presentation now uses a constrained nebulous ribbon pass so asteroid fields read as dust bands instead of transparent orbit rings while remaining easy to hover and select, and projected orbit-path seams now break adaptively in screen space so visibility gaps do not draw stray diagonal lines across the scene.
- Replaced the old patterned screen-space background scatter with a seeded random starfield in the System view so the backdrop no longer forms accidental dot trails or banding that can be mistaken for scene geometry.
- Reworked asteroid belts again so the dust uses overlapping nebula-style blobs arranged around the orbit, matching the galaxy-map cloud aesthetic more closely while keeping a separate small-asteroid scatter pass for solid debris.
- Tuned the belt pass down so cloud contrast stays subtler at rest while asteroid debris is smaller and more abundant, keeping the field readable without overpowering the rest of the system scene.
- Refined the belt cloud generator again so the ring is built from more numerous, size-varied, overlapping nebula blobs interpolated along the orbit rather than evenly spaced puff clusters, which helps the dust field blend together into a continuous ring.
- Added hover cards in the scene and converted the right side into an adaptive inspector that can summarize the system, preview hovered targets, and fully inspect selected bodies or pinned fleets.
- Collapsed the old top-of-panel command metric strip into compact map overlays and tab-row intel so the System view gives more vertical priority to the actual scene while keeping fleet, belt, anomaly, and corp-presence context visible.
- Stabilized celestial placement in the System view so hovered and selected bodies do not keep drifting under the camera while the player is inspecting them.
- Added tactical mining-link overlays in the System view so fleets in-system show explicit connectors to the belts they are actively mining, making remote extraction assignments legible at a glance.
- Upgraded those mining-link overlays so each connector is now wing-colored and carries animated activity pulses, letting the scene communicate both which wing owns a belt assignment and that the extraction lane is live.
- Corrected mining-link targeting so ship `assignedBeltId` resource assignments resolve onto the rendered asteroid-belt body in-system, which keeps starter-state and legacy mining overlays visible in Firstlamp as well as in later wing-driven setups.
- Corrected mining-link belt anchoring so connectors resolve to the nearest visible point on the belt ring instead of the ring centroid, preventing links from visually pointing at the central star.
- Replaced that camera-dependent contact point with a deterministic world-space belt anchor per mining lane so each connector keeps pointing at the same belt location while the player pans or rotates the scene.
- Updated local fleet markers in the System view so they use the Fleet panel's rotating palette instead of a generic cyan/teal treatment, keeping fleet identity consistent between command surfaces.
- Reworked the System view travel presentation so departures still use the local warp corridor, but arrivals now read from save-backed recent-arrival transit snapshots for fleets and detached hauling convoys instead of renderer-invented preview state.
- Added detached hauling-convoy contacts to the System view so auto-haul trips and HQ cargo-transfer staging remain visible in-system instead of vanishing whenever only a hauling wing is moving.
- Preserved the existing anomaly tab, mining assignment detail surface, fleet scanning controls, and station/outpost action flows while the presentation layer changed.

## Files Likely Affected

- `src/ui/panels/SystemPanel.tsx`
- `src/ui/panels/SystemSceneCanvas.tsx`
- `docs/Idleverse_SYSTEM_BLUEPRINTS.md`
- `docs/Idleverse_DESIGN_PLAN.md`

---

# Initiative — Fleet Panel Consistency Sweep
> **Status:** Active
> **Last updated:** March 2026
> **Depends on:** Existing FleetPanel fleet/pilot/ship tabs, prior Fleet Operations tab refresh, current UI primitives

## Goal

Bring the remaining FleetPanel tabs into the same compact operational-console language now used by the operations tab. The underlying fleet, pilot, and ship mechanics stay unchanged; the work is about scan speed, denser telemetry, and clearer command posture.

## Scope

- Add compact command decks for the fleets, pilots, and ships tabs.
- Tighten fleet, pilot, and ship cards so readiness, staffing, fitting, morale, and posture are easier to scan before expanding.
- Preserve the existing interaction model, command actions, and detailed drill-down controls.
- Explicitly out of scope: fleet balance changes, new fleet mechanics, or ship/pilot progression redesign.

## Implementation Outline

1. Reuse the fleet-operations command-deck language in the other FleetPanel tabs.
2. Enrich fleet cards with readiness, commander, wing, and cargo telemetry.
3. Enrich pilot and ship cards with compact assignment, training, integrity, and fitting posture summaries.

## Risks / Open Questions

- Fleet cards already carry a large amount of control density, so the new telemetry layer must not bury existing actions.
- Pilot and ship tabs can become repetitive at higher counts, so scan hierarchy matters more than raw data quantity.
- If the panel continues growing, a later pass may still want filtering or grouping rather than more inline telemetry.

## Recent Shipped Slice

- The Fleets tab summary deck and expanded fleet headers were tightened again so command telemetry consumes less vertical space before the player reaches storage, activity, wings, and commander controls.
- Shared fleet metric and section-card styling in `FleetPanel.tsx` was compacted to reduce repeated padding and oversized card chrome across fleet-facing surfaces.
- Fleet cards now surface a visible delete action in the header and route it through an inline review state that warns when staffed wings will be dissolved, lists the affected wing assignments, and blocks deletion while hauling wings are still dispatched.
- Reserve hull assignment in the Fleets and Ships tabs now opens a shared click-to-open fleet flyout instead of auto-creating a new fleet or relying on a hover tooltip. The first menu level lists eligible local fleets, the adjacent flyout level exposes that fleet's wings plus a reserve-hull fallback, and new-fleet creation remains an explicit action inside the opened menu. The menu is now viewport-aware as well, so long fleet rosters scroll inside the panel and the wing flyout repositions upward instead of being cut off at the bottom edge.

## Files Likely Affected

- `src/ui/panels/FleetPanel.tsx`
- `docs/Idleverse_DESIGN_PLAN.md`

---

# Initiative — Cross-Panel UI Polish Pass
> **Status:** Active
> **Last updated:** March 2026
> **Depends on:** Prior manufacturing, reprocessing, overview, fleet, market, mining, and system panel refresh work

## Goal

Smooth the remaining presentation drift between recently refreshed panels so the command-deck language feels intentional across the UI instead of panel-by-panel. This pass is about spacing, section rhythm, shell treatment, and clearer mode framing rather than adding new systems or mechanics.

## Scope

- Normalize section rhythm and shell treatment in refreshed panels where headers or mode switches still feel flatter than the newer command decks.
- Tighten idle states and section summaries so players can scan what each section is for before opening detailed controls.
- Improve progress-bar readability with always-on semantic labels and a normalized vocabulary so animated bars explain the metric they represent instead of relying on nearby context alone.
- Repair any stale or malformed design-plan text created while multiple UI initiatives landed back-to-back.
- Explicitly out of scope: gameplay changes, new telemetry surfaces, or deeper component architecture refactors.

## Implementation Outline

1. Audit recently refreshed panels for spacing, shell, and section-header drift.
2. Patch the most visible inconsistencies in overview, manufacturing, and reprocessing without expanding scope into new system work.
3. Add always-on semantic labels to shared animated progress bars and normalize them around `Progress`, `Load`, `Status`, and `Rate`.
4. Correct the design-plan ordering so shipped UI initiatives remain coherent and searchable.

## Risks / Open Questions

- A polish pass can easily become a stealth redesign if the scope is not constrained to presentation rhythm.
- Some remaining inconsistency comes from older file structure, so deeper unification may still want shared panel-shell primitives later.
- The design docs now carry many UI initiatives, so keeping ordering and section boundaries clean matters as much as the code patch itself.

## Files Likely Affected

- `src/ui/panels/OverviewPanel.tsx`
- `src/ui/panels/ManufacturingPanel.tsx`
- `src/ui/panels/ReprocessingPanel.tsx`
- `docs/Idleverse_DESIGN_PLAN.md`

---

# Initiative — Market And Reprocessing Width Pass
> **Status:** Active
> **Last updated:** March 2026
> **Depends on:** Existing MarketPanel and ReprocessingPanel refresh work, local-price market logic, reprocessing yield logic

## Goal

Use the newly widened panel real estate in Market and Reprocessing for actual decision support rather than larger shells. The player should gain better regional trade awareness and refinery throughput awareness without changing any of the underlying mechanics.

## Scope

- Expand the Market listings view with live regional analytics built from real local-price and pressure data.
- Expand the Market trade-routes view with route-command analytics so the widened layout adds margin and fleet-coverage context instead of empty space.
- Surface a stock-market-style market board using current regional quotes, spread comparisons, sales mix, and auto-sell readiness rather than fabricated time-series history.
- Expand Reprocessing with throughput analytics built from queue state, auto-threshold surplus, ore security mix, and projected mineral yield value.
- Keep the Reprocessing control surface and analytics surface visually distinct so actionable refinery lanes do not blur together with read-only forecast cards.
- Give the auto-refinery cards a stronger interactive module treatment than the analytics cards so the actionable lane controls feel like the primary surface.
- Tune column ratios on ultrawide layouts so the refreshed left/right rails feel intentional rather than simply uncapped.
- Preserve all existing sell, auto-sell, route, queue, and auto-refinery interactions.
- Explicitly out of scope: new market mechanics, persisted market-history storage, reprocessing balance changes, or queue-rule changes.

## Implementation Outline

1. Add a Market analytics rail with a focus-resource price tape, live spread board, sales mix, and auto-sell watch list.
2. Add a Trade Routes analytics rail with route-command, live margin, and realized-profit context.
3. Widen the Reprocessing layout with a refinery analytics rail showing mineral forecast, ore security mix, and hot-lane readiness.
4. Keep the existing operational controls in place while using the extra width for scan-speed and planning clarity.

## Risks / Open Questions

- The market currently does not store historical quotes, so any stock-market styling must be derived from live regional price snapshots and pressure rather than fake history.
- Analytics density can compete with listings and queue controls if the side rails become too visually loud.
- Future persistence work may eventually want real quote history, but this pass should not invent a second market state model prematurely.
- Performance guardrail: wide analytics and route/fleet rows should reuse shared galaxy/system lookup caches at the panel level rather than regenerating the 400-system map per row or per card.

## Files Likely Affected

- `src/ui/panels/MarketPanel.tsx`
- `src/ui/panels/ReprocessingPanel.tsx`
- `docs/Idleverse_DESIGN_PLAN.md`

---

## Current Implementation Status

| System | Status | Notes |
|---|---|---|
| Mining (ore belts, pools, auto-haul) | ✅ Complete | 10 belts, security-gated, pool depletion |
| Reprocessing (ore → minerals, auto-queue) | ✅ Complete | Efficiency skill-scaled |
| Manufacturing (recipe queue, components, modules, ships) | ✅ Complete | Speed skill-scaled; craftable module inventory and cruiser-tier production now live |
| Skills (35 skills, prerequisites, training queue) | ✅ Complete | Full prerequisite chains; Navigation now adds corporation and pilot warp-speed progression |
| Market (NPC sell, auto-sell, lifetime tracking) | ✅ Complete | Prices static — dynamic pricing in Phase 1 |
| Galaxy (400 systems, procedural, jump lanes) | ✅ Complete | BFS + Dijkstra routing |
| Fleet movement (player fleets, orders, warp) | ✅ Complete | Timed warp-leg advancement with fleet/wing ETA + progress; travel speed now composes corporation skill, pilot skill, hull, module, and commander bonuses |
| Fleet ship roles & doctrines | ✅ Complete | ShipRole, FleetDoctrine, FleetPanel Fleets tab, StarMapPanel Intel\|Route |
| Fleet combat | ✅ Complete | NPC groups, patrol/raid orders, hull damage, bounty/loot, combat log |
| Blueprint research & Advanced manufacturing | ✅ Complete | Phase 3 shipped — research queue, BPC copies, Advanced recipes |
| Exploration & anomalies | ✅ Complete | Phase 4 shipped — anomaly scanning, discovery feed, Signal Scanning/Archaeology/Hacking skills |
| UI Overhaul — navigation, tooltips, data density | ✅ Complete | GameTooltip + NavTag + useUiStore + DevPanel overhaul + 8-panel renovation (Stream D); March 2026 follow-up adds Overview progression shell, richer lock previews, and first-pass procedural audio cues |
| Fleet-centric remodel — cargo hold + auto-haul (FC-1b/c/d/e) | ✅ Complete | oreDeltas wired to fleet cargoHold; auto-haul to HQ; HQ dump on arrival |
| Corporation identity migration (FC-1G partial) | ✅ Complete | state.pilot → state.corporation; OverviewPanel → corporation command center (CorpCard + CorpHQCard) |
| Fleet-centric foundation (FC-1: cargo holds, auto-haul, corporation identity, richness wiring) | ✅ Complete | All FC-1 steps shipped |
| **Fleet commander skills** | **✅ FC-2 COMPLETE** | **Designate pilot as commander; command skill trees; fleet-wide bonuses** |
| **Fleet wings (hauling + escort)** | **⚡ FC-3 ACTIVE** | **Core wing model and escort-aware haul routing shipped; detached combat-response follow-ons remain** |
| **HQ — station registration & POS** | **⚡ FC-4 ACTIVE** | **Station registration, HQ reassignment, industrial HQ gating, faction HQ passive bonuses, and Outpost Core deployment shipped; outpost upgrades and station-specific follow-ons still pending** |
| **On-site fleet reprocessing** | **🟠 FC-5 QUEUED** | **Post-FC-4 industrial operations layer; ore refinery module and industrial hulls** |
| **Dynamic mining threats & fleet defense** | **🟠 FC-6 QUEUED** | **Post-FC-3/FC-4 threat layer; mining pressure, combat response, and fleet reputation** |
| Factions & missions | 🟠 Phase 5 | Reputation tracking and contracts exist (see Paths and region charters); station consequences and services are still unimplemented |
| Dynamic economy & trade routes | ✅ Complete | Phase 1 shipped — dynamic prices + trade route automation |
| Structures & player outposts | ✅ First pass | Posts in three tiers, raids and repairs, and region charters held by an Outpost |
| Prestige / New Game+ | ⬜ Phase 7 | Planned |

---

## Immediate Roadmap

| Stage | Focus | Why it is next |
|---|---|---|
| **Now** | **FC-3 follow-ons** | Core wings and escort-aware haul routing are live, but detached combat-response behaviors still need to land on top of the shipped wing model. |
| **Now** | **FC-4 completion** | Station registration, HQ gating, and first-pass POS deployment are live; the remaining FC-4 work is outpost upgrades and station-specific follow-ons. |
| **After FC-4** | **FC-5 On-site Reprocessing** | Deep-space refining makes the most sense once HQ registration and corporation infrastructure rules are established. |
| **After FC-3 + FC-4** | **FC-6 Mining Threats** | Threat escalation is strongest once fleets can defend themselves with wings and once faction-controlled territory has real consequences. |
| **Broader expansion** | **Phase 5 Factions, Stations & Mission Boards** | Builds on the FC-4 reputation-gating slice and expands it into station services, mission boards, and faction-hostility consequences. |

This is the intended near-term ship order: finish FC-3 follow-ons, complete the remaining FC-4 POS/station work, then layer FC-5 and FC-6 on top before tackling the broader Phase 5 faction-content rollout.

---

---

# ✅ COMPLETED — Candidate A — Fleet Roles, Doctrines & FleetPanel Overhaul

> **Status:** ✅ Shipped.
> **Files changed:** `game.types.ts`, `fleet.config.ts`, `fleet.logic.ts`, `gameStore.ts`, `FleetPanel.tsx`, `StarMapPanel.tsx`

## What Was Built

- `ShipRole`: `tank | dps | support | scout | unassigned` per `ShipInstance`
- `FleetDoctrine`: `balanced | brawl | sniper | shield-wall | stealth-raid` per `PlayerFleet`
- `DOCTRINE_DEFINITIONS` config with DPS/tank/loot multipliers and variance adjustments
- `suggestDoctrine()`, `getDoctrineRequirementsMet()`, `computeRoleAdjustedCombatStats()` logic functions
- `setShipRole` / `setFleetDoctrine` store actions
- FleetPanel: **Fleets tab** with doctrine picker, role buttons per ship, hull damage bars in fleet view
- StarMapPanel: right panel trimmed to **Intel | Route** tabs only; fleet management lives entirely in FleetPanel

---

---

# ✅ COMPLETED — Phase 2 — Fleet Combat & NPC Encounters

> **Status:** ✅ Shipped.
> **Files changed:** `combat.logic.ts`, `combat.types.ts`, `fleet.tick.ts`, `fleet.logic.ts`, `fleet.orders.ts`, `game.types.ts`, `FleetPanel.tsx`, `StarMapPanel.tsx`, `OverviewPanel.tsx`

## What Was Built

- NPC groups spawned deterministically per system (Dim space 1–3, Dark space 2–5 groups)
- Patrol order: fleet continuously engages weakest alive NPC group (requires Ship Handling II)
- Raid order: single engagement with specific target (requires Combat Drill I)
- Combat resolution using `powerRatio × variance × doctrine/role multipliers`
- Hull damage system: `ShipInstance.hullDamage` (0–100%); ships offline above 80%
- Passive idle repair: ~1.5% hull/min while idle and not in combat fleet
- Instant repair: 1× hull-plate consumable
- Bounty + loot drops on victory; fleet damage on defeat
- Combat log: last 20 engagements in `state.combat.log`
- NPC group respawn timer: 4–12 hours after destruction
- `FleetActivity` narrowed to `idle | mining | hauling | transport` (stale values migrated on load)
- Hauling-role ships reduce haul interval passively

---

## Ship Roles

Each `ShipInstance` gains a `role: ShipRole` field.

| Role | `ShipRole` value | Combat Effect |
|---|---|---|
| **Tank** | `'tank'` | Absorbs incoming damage first, proportional to `tankRating / fleetTotal`. Damage only bleeds through to other ships after tank ships exceed 80% hull damage. |
| **DPS** | `'dps'` | +25% combat rating for this ship. |
| **Support** | `'support'` | −2% incoming fleet hull damage rate *per support ship* (repair) + +3 morale/min to all fleet pilots during combat (stacks with pilot Support specialization). |
| **Scout** | `'scout'` | Reduces combat variance from ±20% to ±10%; +15% loot quality per scout ship in the fleet. |
| **Unassigned** | `'unassigned'` | No role bonus; treated as baseline DPS in combat resolution. |

---

## Fleet Doctrines

Each `PlayerFleet` gains a `doctrine: FleetDoctrine` field.

The doctrine is **auto-suggested** from the current ship roster composition, but players can override.
Selecting an invalid doctrine (e.g., Shield Wall with no tank-role ships) shows a requirements warning.

| Doctrine | `FleetDoctrine` | DPS Mult | Tank Mult | Loot Mult | Variance | Requirement |
|---|---|---|---|---|---|---|
| Balanced | `'balanced'` | ×1.0 | ×1.0 | ×1.0 | ±20% | None |
| Brawl | `'brawl'` | ×1.25 | ×0.7 | ×1.0 | ±15% | ≥1 DPS ship |
| Sniper | `'sniper'` | ×1.15 | ×0.85 | ×1.0 | ±10% | ≥1 Scout ship |
| Shield Wall | `'shield-wall'` | ×0.85 | ×1.4 | ×0.9 | ±25% | ≥1 Tank ship |
| Stealth Raid | `'stealth-raid'` | ×0.75 | ×1.0 | ×1.5 | ±10% | ≥1 Scout ship |

### Auto-Suggest Logic

Evaluated live whenever the fleet's ship roster or assigned roles change:

```
if   scoutRatio >= 0.3                       → suggest 'stealth-raid'
elif tankRatio  >= 0.4                       → suggest 'shield-wall'
elif dpsRatio   >= 0.6                       → suggest 'brawl'
elif dpsRatio   >= 0.4 and scoutRatio >= 0.2 → suggest 'sniper'
else                                         → suggest 'balanced'
```

---

## FleetPanel Overhaul

FleetPanel becomes the **primary fleet management hub** with 4 tabs:
**Fleets** (new) · **Ships** · **Pilots** · **Operations**

### Fleets Tab Layout

```
[+ New Fleet]

┌───────────────────────────────────────────────────────────┐
│ ▶  Alpha Fleet   [BRAWL]   ⊛ Auviken   ● Idle            │
│    T:1 · D:2 · S:0 · SC:1    Auto: Brawl    [▼ Expand]   │
├───────────────────────────────────────────────────────────┤  ← expanded
│  Doctrine:  [Balanced] [Brawl ✓] [Sniper] [Shield] [Stealth] │
│             ↑ Auto-suggested: Brawl                       │
│                                                           │
│  Stalker (Destroyer)    [T] [D✓] [S] [SC] [−]            │
│  Iron Veil (Hauler)     [T✓][D]  [S] [SC] [−]            │
│  Probe I (Frigate)      [T] [D]  [S] [SC✓][−]            │
│  + Add Ship ▾                                             │
│                                         [Disband Fleet]   │
└───────────────────────────────────────────────────────────┘

— Unassigned Ships ————————————————————————————————————————
  Mining Frigate III  (Mining Frigate)  @ Auviken  [+ Add to Fleet ▾]
```

**Collapsed card** shows: fleet name, doctrine badge, role composition minibar (T·D·S·SC counts),
current system, travel/idle status.

**Expanded card** shows: 5-button doctrine row with auto-suggested highlighted; ship roster rows
with 4 role toggle icon-buttons + remove (−); Add Ship dropdown (filtered to same-system ships).

---

## StarMapPanel Simplification

Fleet tab **removed entirely** from the right panel. Right panel collapses to **2 tabs: Intel | Route**.

**Removed** from `StarMapPanelInner`:
- `FleetGroupsPanel` component and all its props
- `orderFilter` state
- `doCreateFleet`, `doDisbandFleet`, `doAddShipToFleet`, `doRemoveShipFromFleet` hooks
- "Fleet/Orders" tab from the right-panel tab row

**Kept** in `StarMapPanel`:
- Fleet position icons on the canvas (informational — show location and travel animation)
- Fleet selector in the Route tab for route planning + dispatch

---

## New Logic Functions

- `computeRoleAdjustedCombatStats(fleet, ships, pilots)` → `{ effectiveDPS, tankRating, supportRepairRate, varianceMultiplier, lootQualityMult }` — called by Phase 2 `resolveCombat()`
- `suggestDoctrine(fleet, ships)` → `FleetDoctrine`
- `getDoctrineRequirementsMet(doctrine, ships)` → `boolean` — for requirements warning badge in UI

---

## Data Changes

| File | Change |
|---|---|
| `src/types/game.types.ts` | Add `ShipRole` + `FleetDoctrine` types; add `role` to `ShipInstance`; add `doctrine` to `PlayerFleet` |
| `src/game/systems/fleet/fleet.config.ts` | Add `DOCTRINE_DEFINITIONS` config constant |
| `src/game/systems/fleet/fleet.logic.ts` | Add `computeRoleAdjustedCombatStats()`, `suggestDoctrine()`, `getDoctrineRequirementsMet()` |
| `src/stores/gameStore.ts` | Add `setShipRole`, `setFleetDoctrine` store actions |
| `src/stores/initialState.ts` | Default `role: 'unassigned'`, `doctrine: 'balanced'` |
| `src/ui/panels/FleetPanel.tsx` | Full overhaul — add Fleets tab |
| `src/ui/panels/StarMapPanel.tsx` | Remove `FleetGroupsPanel` + Fleet tab; right panel → 2 tabs |

---

---

# ✅ COMPLETED — Phase 1 — Dynamic Economy & Trade Routes

> **Status:** ✅ Shipped — July 2025
> **Files changed:** `game.types.ts`, `galaxy.types.ts`, `initialState.ts`, `market.logic.ts`, `tickRunner.ts`, `gameStore.ts`, `MarketPanel.tsx`, `StarMapPanel.tsx`

## What Was Built

**Dynamic per-system pricing** — every system has a seeded demand multiplier [0.5–2.0] giving it
permanent personality, plus a live pressure value that shifts as goods are bought and sold. Prices
are clamped to ±40% of base to prevent runaway feedback.

```
localPrice = basePrice × getDemandMultiplier(seed, systemId, resourceId) × systemPressure
```

Pressure decays back to 1.0 at 5%/hr; `systemDemandVolume = max(5, round(500_000 / basePrice))` sets market depth.

**Trade route automation** — `TradeRoute` data model added to `FleetState`. When a fleet is idle
at `fromSystemId`, it autonomously buys cargo, travels to `toSystemId`, sells, and returns.
Pressure is applied at both ends. Profit tracked per-run and lifetime.

**Unlock gating** — Trade III required; max routes = `tradeLevel − 2` (1 at III, 2 at IV, 3 at V).

**MarketPanel — Trade Routes tab** — tab bar added. Listings tab unchanged. Routes tab shows quota,
route cards with status/profit, and a create-route form (fleet, resource, from/to system, amount).

**StarMapPanel Intel panel** — "Trade Opportunity" section shows top 3 minerals with the best
buy-here/sell-there ratio for the selected destination system (only if ratio > 1.05).

## New Data

- `game.types.ts` — `TradeRoute` interface; `tradeRoutes: TradeRoute[]` in `FleetState`
- `galaxy.types.ts` — `systemPressure: Record<string, Record<string, number>>` in `GalaxyState`
- `initialState.ts` — `tradeRoutes: []`, `systemPressure: {}`

## New Logic

- `market.logic.ts` — `getDemandMultiplier`, `getDemandVolume`, `getSystemPressure`, `getLocalPrice`, `applyPricePressure` (internal), `tickPricePressure`, `tickTradeRoutes`
- `tickRunner.ts` — step 8b: `tickTradeRoutes`; step 10: `tickPricePressure`
- `gameStore.ts` — `createTradeRoute`, `deleteTradeRoute`, `toggleTradeRoute`

---

---

# ✅ COMPLETED — Phase 3 — Blueprint Research & Advanced Manufacturing

> **Status:** ✅ Shipped — July 2025
> **Files changed:** `src/types/game.types.ts`, `src/game/resources/resourceRegistry.ts`, `src/game/systems/manufacturing/manufacturing.config.ts`, `src/game/systems/manufacturing/manufacturing.logic.ts`, `src/stores/initialState.ts`, `src/game/core/tickRunner.ts`, `src/stores/gameStore.ts`, `src/ui/panels/ManufacturingPanel.tsx`

## What Was Built

- `Blueprint` type: id, itemId, tier (1|2), type ('original'|'copy'), researchLevel 0–10, copiesRemaining, isLocked
- 12 Standard BPOs in initial state (one per existing recipe) at researchLevel 0
- **Research queue**: up to 3 concurrent slots (+1 at Science L3, +1 at Science L5); each level costs 1 research core; time formula `300 × 1.5^currentLevel`; at level 5 the corresponding Advanced BPO is auto-unlocked
- **Copy system**: BPC with 1–10 runs chosen at copy time; copy time `300 × 0.5 × runs`; BPC consumed one-per-job on manufacturing completion
- **3 Advanced component recipes**: Advanced Hull Plate, Advanced Thruster Node, Advanced Condenser Coil (require shiftglass/greenglass + Standard components + Advanced blueprint copies)
- **3 Advanced ship recipes**: Assault Frigate, Covert Ops, Command Destroyer (require Advanced components + Advanced blueprint copies)
- **3 research core resources**: research core-mechanical (Dim space loot), research core-electronic (Dark space loot), research core-starship (faction loot)
- **2 advanced minerals**: shiftglass and greenglass (Dark space-only, required for Advanced manufacturing)
- **ManufacturingPanel** rewritten with Jobs tab (existing queue with Advanced blueprint copies info) and Blueprints tab (library, research slots, active research/copy jobs)

## Goal

Research converts combat loot (research cores) + time + Science skills into Advanced blueprints. Advanced ships
and modules are 40–60% stronger per stat — creating the mid-game production loop:
fight → research → upgrade → fight harder.

## Blueprints

```
Blueprint {
  id
  itemId              // links to manufacturing recipe
  tier: 1 | 2
  type: 'original' | 'copy'
  researchLevel: 0–10  // originals only; level 5 unlocks Advanced equivalent
  copiesRemaining: number | null  // null = unlimited (originals)
  isLocked: boolean   // true while being researched or copied
}
```

All players start with Standard BPOs for every current recipe at `researchLevel 0`.

## Research cores

New resources bridging combat and manufacturing:

| Research core | Source | Used For |
|---|---|---|
| Machine Core | Dim space pirate loot | Industrial ship research |
| Signal Core | Dark space pirate loot | Electronic module research |
| Hull Core | Faction raid loot | Advanced hull research |

## Research Queue

- Default: 3 concurrent research slots; +1 at Science L3; +1 at Science L5
- Progress per tick: `baseResearchRate × (1 + scienceSkillBonus)`
- Time per level: `baseTime × 1.5^researchLevel` (each new level takes 50% longer than the previous)
- At `researchLevel 5` on a Standard BPO → corresponding Advanced BPO unlocked

## Blueprint Copy System

- Copy action on a BPO produces BPCs with 1–10 run limit (chosen at copy time)
- Copy time: same formula as research but at 0.5× rate
- BPCs consumed one-per-job on manufacturing completion
- BPCs enable parallel factory runs without risking the original BPO

## Advanced Manufacturing

Advanced recipes require:
- Standard equivalent components (from Standard manufacturing)
- Advanced minerals: Shiftglass, Greenglass (Dark space belts only)
- A Advanced blueprint copies (consumed on completion)

**Unlock:** Research queue requires Science L1 (currently stub). Advanced blueprint copies usage requires
Advanced Industry L1 (new sub-skill under Industry category).

## New Data

- `manufacturing.blueprints: Blueprint[]`
- `manufacturing.researchJobs: ResearchJob[]`
- `manufacturing.copyJobs: CopyJob[]`
- New resources: Machine Core, Signal Core, Hull Core, Shiftglass, Greenglass

## UI Changes

- **ManufacturingPanel — Blueprints tab** — BPO/BPC library cards, Research button, Copy button, research/copy progress bars, Advanced lock state
- **ManufacturingPanel — Jobs tab** — job cards show "using BPC: [name] (X runs left)"
- **SkillsPanel** — Science skill milestones at L3 and L5 labeled "unlocks research slot"

## Files

`manufacturing.config.ts`, `manufacturing.logic.ts`, `game.types.ts`, `tickRunner.ts`, `ManufacturingPanel.tsx`

---

---

# ✅ COMPLETED — Phase 4 — Exploration & Anomaly Scanning

> **Status:** ✅ Shipped — July 2025
> **Files changed:** `game.types.ts`, `galaxy.types.ts`, `skills.config.ts`, `fleet.config.ts`, `anomaly.gen.ts` (new), `exploration.logic.ts` (new), `tickRunner.ts`, `initialState.ts`, `gameStore.ts`, `SystemPanel.tsx`, `OverviewPanel.tsx`

## What Was Built

- **5 anomaly types:** `ore-pocket`, `data-site`, `relic-site`, `combat-site`, `wormhole`
- **Deterministic generation:** `generateAnomalies(systemId, security, daySeed, allSystemIds, nowMs)` — seeded LCG + FNV hash ensures consistent daily anomaly pools per system
- **Scan mechanics:** Percent per second = `fleetScanStrength × signatureRadius / 1000`; a signal is revealed at 100%
- **Fleet scanning toggle:** Fleets can set `isScanning: true`; scanning tick runs in step 8c of tickRunner
- **3 new skills:** Signal Scanning (scan-speed +10%/level), Archaeology (loot ruins), Hacking (loot archives)
- **3 Advanced hulls:** `assault-frigate` (baseSensor 8), `covert-ops` (baseSensor 15), `command-destroyer` (baseSensor 7)
- **New module:** `scan-pinpointing-i` (+20% scan-strength, mid-slot)
- **Store actions:** `setFleetScanning`, `lootSite`, `activateOrePocket`
- **UI — SystemPanel Anomalies tab:** Scan progress bars, revealed anomaly cards, action buttons, fleet scanner toggle
- **UI — OverviewPanel Discoveries feed:** `DiscoveriesCard` shows last 8 finds with type icon, system name, timestamp
- **Save migration:** Old saves patched with `discoveries: []`, `anomalies: {}`, `isScanning: false` on all fleets

---

## Goal

Unexplored systems feel genuinely unknown. Exploration frigates scan down anomalies that yield
unique rewards — bonus ore pockets, data caches, derelict ships, and temporary wormhole
connections that reshape travel paths for hours.

## Anomaly Types

| Type | Description | Reward |
|---|---|---|
| `ore-pocket` | Dense hidden asteroid cluster | Bonus mining yield stream for 2–6 hours |
| `data-site` | Derelict data node | Research cores, skillbooks, schematics |
| `relic-site` | Ancient structure | Exotic minerals, salvage components |
| `combat-site` | Hidden pirate base | NPC encounter + enhanced loot table |
| `wormhole` | Unstable spatial rift | Temporary galaxy map jump edge (12–48h, mass-limited) |

## Spawning

Anomalies spawn lazily on first warp-to-system, seeded from `systemId + day`:

| Security | Count | Quality Bias |
|---|---|---|
| Lit space | 0–2 | data-site, ore-pocket |
| Dim space | 1–3 | combat-site, relic-site |
| Dark space | 2–4 | wormhole, combat-site, advanced loot |

Anomalies in visited systems re-roll daily while a fleet has a scan order active there.

## Scanning

Fleet order: `scan` — fleet stays in system advancing scan progress each tick:

```
percentPerSecond = Σ (ship.sensorStrength × (1 + scannerModuleBonus)) × anomaly.signatureRadius / 1000
```

Each anomaly has a `signatureRadius` (harder = smaller = longer to scan). At 100% → revealed.

Scan strength improved by:
- **Signal Scanning** skill: +10% per level (up to +50% at L5)
- Scan Pinpointing module
- Exploration-class frigate hull (higher base `sensorStrength`)

**Unlock:** `scan` order requires Signal Scanning L1 (new Science sub-skill).

## Anomaly Interactions

- `mine-anomaly(id)` — ore pocket: higher yield than standard belts for duration
- `loot-site(id)` — data/relic: fleet loots over 1–3 ticks; items added to cargo
- `engage-site(id)` — hideout: triggers combat resolution (Phase 2 mechanics)
- Wormholes become traversable jump edges on the galaxy map canvas

## Wormhole Rules

- Rendered as pulsing orange edges separate from standard jump lanes
- `maxMass` — each ship transit consumes mass; collapses when depleted or timer expires
- Mass remaining + expiry shown in system Intel panel

**Unlock:** Data/ruin interaction requires Archaeology L1 and Hacking L1 (new skills).

## New Data

- `galaxy.anomalies: Record<systemId, Anomaly[]>`
- `galaxy.wormholes: WormholeEdge[]`
- New skills: Signal Scanning, Archaeology, Hacking

## UI Changes

- **StarMapPanel** — system nodes show anomaly count badge; pulsing orange wormhole edges on canvas
- **SystemPanel — Anomalies tab** — list of revealed anomalies, per-anomaly scan progress bar, action buttons
- **OverviewPanel — Discoveries feed** — recent finds with type icon, system name, reward preview

## Files

`galaxy.gen.ts`, `fleet.tick.ts`, `galaxy.types.ts`, `game.types.ts`, `StarMapPanel.tsx`, `SystemPanel.tsx`, `OverviewPanel.tsx`

---

---

# UI Overhaul — Data Density, Navigation & Developer Tooling

> **Status:** 🔄 In Progress — March 2026
> **Type:** Horizontal UI renovation — not a gameplay phase; no gameplay mechanics changed.

## Goal

Every panel should look **busy with data**. Important values should pop visually. Any entity
referenced in a panel — a fleet name, a pilot, a skill, a resource — should be a clickable tag
that navigates directly to that entity. Tooltips should support arbitrary rich layouts and can nest
n-levels deep with their own clickable tags.

## Four Parallel Workstreams

### Stream A — Core Infrastructure  *(sequential first; others depend on this)*

| Step | File | Change |
|---|---|---|
| A1 | `src/stores/uiStore.ts` *(new)* | Zustand store: `activePanel`, `focusTarget`, `devTimeScale`; actions: `navigate(panel, focus?)`, `clearFocus()`, `setDevTimeScale(n)` |
| A2 | `src/ui/layouts/GameLayout.tsx` | Use `useUiStore` for `activePanel`; game loop multiplies `delta` by `devTimeScale` (DEV guard) |
| A3 | `src/ui/components/GameTooltip.tsx` *(new)* | Pure behavioral shell: depth-aware z-index (`9998 + depth×4`), 80ms hover delay, smart close (leaves trigger AND body), optional pin; + `TT.*` composable content primitives |
| A3b | `src/ui/components/GameDropdown.tsx` *(new, later follow-up)* | Pure behavioral shell for searchable, filterable, portal-rendered rich dropdowns; content-aware option model with badges, tone, metadata, render hooks, and optional split detail pane |
| A4 | `src/ui/components/NavTag.tsx` *(new)* | Clickable entity chip; routes to correct panel + sets `focusTarget` on click; optional nested tooltip |
| A5 | `src/ui/components/StatTooltip.tsx` | Refactor: thin wrapper over `<GameTooltip pinnable content={<StatSheet>}>` — API unchanged |
| A6 | `src/ui/panels/ResourceBar.tsx` | Replace private `Tooltip`/`HoverCard` with `GameTooltip` + `TT.*`; resource name chips → `NavTag` |
| A7 | `src/index.css` | Add `.glow-{cyan|amber|violet|emerald|rose}`, `.entity-tag`, `@keyframes focus-pulse`; widen `.tooltip-popup` to 320px |

### Stream B — Missing Action Buttons  ✅ Shipped — March 2026

> **Files changed:** `src/ui/panels/FleetPanel.tsx`

| # | Action | Panel | Status |
|---|---|---|---|
| B1 | `prioritizeManufacturingJob(index)` | ManufacturingPanel | ⬜ Deferred to ManufacturingPanel renovation |
| B2 | `repairShip(shipId)` | FleetPanel ships | ✅ Hull bar + Repair button in ShipCard expanded |
| B3 | `setPilotTrainingFocus(pilotId, focus)` | FleetPanel pilots | ✅ Focus selector chips in PilotCard expanded |
| B4 | `fitModule` / `removeModule` | FleetPanel ships | ✅ Slot grid with + fit select and ✕ per module |
| B5 | `issueFleetGroupOrder` / `cancelFleetGroupOrder` | FleetPanel fleets | ✅ Navigation section: destination + route filter + Move/Cancel |
| B6 | `removePilotSkillFromQueue` / `renamePilotCharacter` | FleetPanel pilots | ✅ Training queue with ✕ rows + click-to-rename |
| B7 | `dockAtStation` / `undockFromStation` | SystemPanel | ✅ Dock/Undock button wired in SystemPanelInner (Stream D) |
| B8 | `refreshRecruitmentOffers()` | FleetPanel pilots | ✅ Refresh Offers button in Operations tab |

### Stream C — DevPanel Complete Overhaul  ✅ Shipped — March 2026

> **Files changed:** `src/ui/dev/DevPanel.tsx`

- **C1** ✅ — Fixed: added `'system-exploration'` to `ALL_SYSTEM_UNLOCKS`; `SectionLabel`/`InjectButton` extended with optional `style`/`disabled` props
- **C2** ✅ — Time controls header: speed toggles **0.1× 0.5× 1× 2× 5× 10× 50×** via `useUiStore.setDevTimeScale` + **+1 min / +1 hr / +24 hr** instant-tick buttons
- **C3** ✅ — New **Galaxy** tab: reactive current system card + security badge, warp progress bar, Teleport select → patches `galaxy.currentSystemId`, Reveal System (scanSystem), Inject Anomaly with type selector
- **C4** — New **Manufacturing** tab: deferred — existing Scenarios/Unlocks tabs already cover blueprint unlocks; no additional tab added
- **C5** ✅ — New **Factions** tab: docked-station indicator + Undock button, per-faction rep bars (reactive), ±10/±100 rep buttons via `adjustReputation`
- **C6** ✅ — New **State** tab: key metrics grid (credits, ships, pilots, mfg jobs, unlock count), Dump-to-Console button, active unlocks list, state keys reference
- **C7** ✅ — Fleet tab enhanced: **Ship Integrity** section with live hull % bars (colour-coded green/amber/red) + per-ship **REPAIR** button via `repairShip`
- **C8** ✅ — ScenariosTab: **Wipe Save** danger zone added at bottom with inline two-click confirmation (no `window.confirm`); calls `clearSave()` which deletes the persisted save and resets state to `createInitialState()`; old RESET GAME footer button removed

### ✅ COMPLETED — Stream D — Panel Renovations
> **Status:** ✅ Shipped — June 2025
> **Files changed:** `OverviewPanel.tsx`, `MiningPanel.tsx`, `ManufacturingPanel.tsx`, `SkillsPanel.tsx`, `SystemPanel.tsx`, `ReprocessingPanel.tsx`, `MarketPanel.tsx`, `FleetPanel.tsx`
> **Commit:** `d1e4e32`

All 8 targeted panels renovated with NavTag entity links, data density additions, and contextual status indicators. A later follow-up pass started on StarMapPanel readability, beginning with zoom-aware label decluttering and lower-priority label suppression.

### What Was Built

| Panel | Shipped |
|---|---|
| OverviewPanel | `FleetStatusCard` (fleet dots, status label, hull dmg avg, NavTag fleet+system links); `ResourceIncomeCard` (active ore/credit rates) |
| MiningPanel | NavTag on current system name; NavTag on skill-lock refs in BeltCard |
| ManufacturingPanel | Queue utilization bar (amber@50%, rose@90%); NavTag on material cost labels in `CostBar` |
| SkillsPanel | `QueueEtaBadge` in panel header (queue count + total ETA); NavTag on prerequisite skill refs in `SkillDetail` |
| SystemPanel (B7) | Dock/Undock button with rep gate and disabled state; "Fleets here" strip with NavTag fleet links |
| ReprocessingPanel | Letter-grade efficiency badge (S/A/B/C/D, color-coded) in header; NavTag on Reprocessing skill ref |
| MarketPanel | Trend arrows (▲▼─) on price vs base in `MarketRow`; NavTag on resource names; NavTag on skill lock messages |
| FleetPanel | NavTag on system location in fleet header; NavTag on navigation destination; NavTag on patrol/raid skill requirement messages; NavTag on active skill in pilot card |

### March 2026 Follow-up — New Player Progression Shell

> **Status:** 🔄 In Progress — March 2026
> **Files changed:** `src/ui/panels/OverviewPanel.tsx`, `src/ui/panels/SkillsPanel.tsx`, `src/ui/panels/FleetPanel.tsx`, `src/ui/panels/ManufacturingPanel.tsx`, `src/ui/panels/ReprocessingPanel.tsx`, `src/ui/panels/MarketPanel.tsx`, `src/ui/components/SystemUnlockCard.tsx`

- `OverviewPanel` now includes a progression shell that surfaces current opportunities, five parallel focus tracks, next unlock targets, and explicit specialist/hybrid system chains
- `SkillsPanel` now frames the skill tree with specialization guide cards and outcome-first detail text so queue decisions expose payoffs and unlock consequences instead of only modifier rows
- `FleetPanel` movement controls now explain route posture directly where fleet orders are issued, making travel choice a visible speed-versus-safety decision
- `StarMapPanel` route summaries now show estimated total travel time, average hop time, and route exposure, while `FleetPanel` ship cards now surface hull identity and aggregate fitting bonuses to make travel and fitting tradeoffs legible before deeper balance work lands
- Locked `ManufacturingPanel`, `ReprocessingPanel`, and `MarketPanel` states now explain requirement, ETA, payoff, and next action instead of showing only a denial message
- `GameLayout` now exposes a lightweight top-bar audio control (`audioEnabled` + `masterVolume`) and the runtime plays subtle procedural sci-fi SFX for navigation, save confirmation, manufacturing completion, and skill advancement without introducing an asset pipeline
- The procedural audio layer now supports multiple "takes" per cue with slight timing, detune, filter, and gain variation so repeat interactions sound dynamic while keeping the ship-console tone restrained
- The current goal is onboarding clarity without a forced questline; outcome-first SkillsPanel framing and travel/fitting visibility remain the next follow-up slices

| Panel | Key Data Additions | Notable NavTags |
|---|---|---|
| OverviewPanel | FleetStatusRow card, ResourceIncomeCard, belt depletion ETA, MFG marks/hr | pilot→Fleet, skill→Skills, system→System |
| FleetPanel | Combat readiness %, hull bars (B2), training focus (B3), fitting grid (B4), group orders (B5), pilot rename+queue (B6), refresh offers (B8), doctrine compliance bar | pilot→Skills, hull→hull-stats tooltip, doctrine→requirements tooltip |
| MiningPanel | Belt depletion ETA, efficiency %, 20-tick CSS sparkline, ship-to-belt assignment | skills→Skills, fleet→Fleet |
| ManufacturingPanel | Queue utilization bar, material grid, marks/margin, bottleneck indicator, ↑ button (B1) | ship→Fleet, minerals→Mining, bottleneck→Market |
| ReprocessingPanel | Efficiency grade badge (S/A/B/C), output yield table, throughput/hr | skills→Skills |
| MarketPanel | Trade volume, trend arrows ↑↓, inflow/outflow row, margin % | — |
| SkillsPanel | Queue total ETA, affects-system NavTags, next-level preview, category pill row | systems→panels |
| StarMapPanel | Fleet position dots, anomaly density heat, fleet dot click, default-on system-name labels with a show/hide filter plus zoom-adaptive decluttering, projected React hover intel card, widened right rail with clearer route/intel hierarchy | system→System, fleet dot→Fleet+focus |
| SystemPanel | Belt ore composition bars, fleet assignment section, anomaly counts by type, Dock/Undock (B7) | fleet→Fleet |

## Key Technical Decisions

- `activePanel` lives in `useUiStore` (Zustand), **not** local component state or React Context — NavTags inside tooltip portals need to navigate without being in the component tree
- `GameTooltip` is a **behavioral shell only** — content layout is 100% caller-defined via `TT.*` primitives or arbitrary JSX
- `GameDropdown` follows the same rule as `GameTooltip`: shared behavior, caller-owned content semantics via structured option data + optional render hooks, including inline detail panes for dense selectors
- `TT.*` primitives: `TT.Header`, `TT.Section`, `TT.Grid`, `TT.Row`, `TT.Divider`, `TT.ProgressBar`, `TT.BadgeRow`, `TT.Footer`, `TT.Spacer` — stateless, freely composable
- Focus behavior on NavTag navigation: **auto-expand + scroll into view + 3s `.focus-pulse` glow**, then `clearFocus()`
- Nested tooltip depth tracked via `TooltipDepthContext`; z-index formula `9998 + depth × 4`
- Mini charts: **inline SVG or CSS flex bars only** — no chart library dependency

## Files

| File | Stream | Action |
|---|---|---|
| `src/stores/uiStore.ts` | A1 | CREATE |
| `src/ui/layouts/GameLayout.tsx` | A2 | MODIFY |
| `src/ui/components/GameTooltip.tsx` | A3 | CREATE |
| `src/ui/components/GameDropdown.tsx` | A3b | CREATE |
| `src/ui/components/NavTag.tsx` | A4 | CREATE |
| `src/ui/components/StatTooltip.tsx` | A5 | REFACTOR |
| `src/ui/panels/ResourceBar.tsx` | A6 | REFACTOR + NavTags |
| `src/index.css` | A7 | MODIFY |
| `src/ui/panels/ManufacturingPanel.tsx` | B1 + D | Missing ↑ button + renovation |
| `src/ui/panels/FleetPanel.tsx` | B2–B6 + B8 + D | All missing buttons + renovation |
| `src/ui/panels/SystemPanel.tsx` | B7 + D | Dock/Undock + renovation |
| `src/ui/dev/DevPanel.tsx` | C1–C7 | OVERHAUL — fix + 4 new tabs |
| `src/ui/panels/OverviewPanel.tsx` | D | Renovation |
| `src/ui/panels/MiningPanel.tsx` | D | Renovation |
| `src/ui/panels/ReprocessingPanel.tsx` | D | Renovation |
| `src/ui/panels/MarketPanel.tsx` | D | Renovation |
| `src/ui/panels/SkillsPanel.tsx` | D | Renovation |
| `src/ui/panels/StarMapPanel.tsx` | D | Renovation |
| `docs/Idleverse_AI_Architecture.md` | — | Document UI layer architecture |
| `docs/Idleverse_SYSTEM_BLUEPRINTS.md` | — | System 13 |

---

---

# ✅ COMPLETED — FC-1 — Fleet-Centric Foundation

> **Status:** ✅ Shipped — March 2026
> **Files changed:** `game.types.ts`, `faction.types.ts`, `fleet.logic.ts`, `fleet.tick.ts`, `mining.logic.ts`, `tickRunner.ts`, `initialState.ts`, `gameStore.ts`, `FleetPanel.tsx`, `OverviewPanel.tsx`, `SystemPanel.tsx`

## What Was Shipped

| Step | Status | Notes |
|---|---|---|
| **FC-1a** — Remove `currentSystemId` mining gate | ✅ Shipped | `getBeltRichnessForSystem(galaxy, beltId, systemId)` pure fn added; legacy `tickMining` mine-loop removed; belt pool depletion now driven by fleet ships |
| **FC-1b** — Wire fleet `oreDeltas` to `cargoHold` | ✅ Shipped | `tickRunner` applies `oreDeltas` to each fleet's `cargoHold` each tick, capped by cargo capacity |
| **FC-1c** — Fleet cargo hold model | ✅ Shipped | `PlayerFleet.cargoHold: Record<string, number>` added; `computeFleetCargoCapacity()` in `fleet.logic.ts` |
| **FC-1d** — HQ concept | ✅ Shipped | `FactionsState.homeStationId / homeStationSystemId / registeredStations`; `setHomeStation` store action; pre-seeded with `homeStationId: 'station-home'`, `homeStationSystemId: 'home'` in `initialState.ts` |
| **FC-1e** — Fleet auto-haul to HQ | ✅ Shipped | Full round-trip loop: fleet at HQ dumps immediately inline; fleet away stamps `miningOriginSystemId`, dispatches haul trip; on HQ arrival a timed offload window begins before cargo transfer and return dispatch; on return `activity: 'mining'` restored per ship and `miningOriginSystemId` cleared; FleetPanel "Haul to HQ" button + fill bar |
| **FC-1f** — Clean remaining UI gates | ✅ Shipped | MiningPanel fully fleet-centric; `getCurrentSystemBeltIds` removed; `ORE_BELTS` richness wired into fleet mining yield |
| **FC-1G** — Corporation identity (state.pilot → state.corporation) | ✅ Shipped | `state.corp: CorpState` replaces deprecated `state.pilot`; save migration included; OverviewPanel → CorpCard + CorpHQCard |
| **FC-1H** — Belt skill gates | ✅ Shipped | `ORE_BELTS[beltId].requiredSkill` checked in `setShipActivity()`; `SystemPanel` shows locked belt cards with 🔒 tooltip and live fleet-assignment status for unlocked belts; dead `unlocks` arrays removed from `skills.config.ts` |

## Key Architecture Changes

- `tickMining()` now only handles **belt pool respawn timers** — the mine-loop that wrote to `oreHold` is removed
- Fleet ore production flows entirely through `fleet.tick.ts` → `oreDeltas` → `fleet.cargoHold` → HQ dump
- Belt pool depletion is now driven by `fleetResult.beltPoolDeltas` in `tickRunner` step 8; depleted belts unassign mining ships automatically
- `getBeltRichnessForSystem(galaxy, beltId, systemId)` is a new pure function; all fleet mining applies system richness multipliers correctly
- Deep-ore yield bonus (`deep-ore-yield` modifier) now correctly applied in fleet mining
- `getCurrentSystemBeltIds` removed; `SystemPanel` uses `getBeltsForSystem(system.id, galaxy.seed)`
- **Auto-haul is two-branch**: fleet already at HQ with no active haul-return context → ore dumped inline immediately (no haul trip); fleet away from HQ → `miningOriginSystemId` stamped on `PlayerFleet`, haul trip dispatched; any fleet that returns to HQ with `miningOriginSystemId` set must enter `Cargo Transfer` before cargo is deposited and the return leg is issued.
- **HQ cargo transfer now takes time**: haul trips that arrive from another system stamp an HQ transfer timer first, stay parked at HQ in `Cargo Transfer`, drain cargo continuously during that window, then dispatch the return leg only after the transfer completes.
- **Cargo transfer speed is upgradeable**: the HQ transfer phase now scales with corporation Industrial training, Logistics Command bonuses, and the hauling profile of the ships performing the transfer.
- **Re-mining round-trip**: after offloading at HQ, fleet auto-dispatches back to `miningOriginSystemId`; on arrival, ships only resume `activity: 'mining'` if that belt exists in the destination system, and stale HQ fleets with remote belt assignments now self-heal only from authoritative transit state rather than belt-template guesses.
- Belt skill gates: `ORE_BELTS[beltId].requiredSkill` checked in `setShipActivity()`; `SystemPanel` renders locked belt cards with a 🔒 disabled button and `GameTooltip` showing the required skill name and level, while unlocked belts now show actual fleet assignment status instead of the old `mining.targets` toggle state

---

# ✅ COMPLETED — FC-2 — Fleet Commander System
> **Status:** ✅ Shipped — July 2025
> **Files changed:** `game.types.ts`, `commander.config.ts` (new), `commander.logic.ts` (new), `fleet.tick.ts`, `initialState.ts`, `gameStore.ts`, `FleetPanel.tsx`, `saveLoad.ts`

## What Was Built

- Any pilot in a fleet can be designated **Fleet Commander** via a new UI section in FleetPanel above the Doctrine selector.
- Commanders have a separate `commandSkills: CommanderSkillState` queue trained independently of corporation skills.
- Five command skill trees (5 levels each): `mining-command` (+4%/lvl yield), `combat-command` (+5%/lvl DPS +3%/lvl tank), `logistics-command` (+8%/lvl cargo, −5%/lvl haul, +2%/lvl warp), `industrial-command` (+6%/lvl on-site refining), `recon-command` (+10%/lvl scan −8%/lvl sig).
- Training times: 2h / 4h / 8h / 16h / 48h per level. Active fleets train 1.5× faster.
- Commander mining bonus wired directly into `fleet.tick.ts` yield per ship.
- Old saves are patched on load (`saveLoad.ts` migration) to add `commandSkills` and `commanderId` defaults.
- UI shows: commander name, active training bar with ETA, queued skills, per-level queue buttons, and live bonus chips for non-zero bonuses.

---

---

# ⚡ FC-3 — Fleet Wings

> **Status:** Partially shipped — core wing systems, escort-aware hauling, and Fleet Wings master-detail UI shipped March 2026; detached combat follow-ons remain.
> **Priority:** High — this is active follow-on work on top of an already-live wing model.

> **Depends on:** FC-1 (fleet cargo model), FC-2 (commander skills feed wing-level bonuses).

## Goal

Sub-divide a fleet into **Wings** — logical groups of ships with defined roles (mining, hauling, combat/escort, recon, industrial). A hauling wing attached to a mining wing automatically routes to HQ when cargo is full, optionally with a combat escort wing traveling alongside.

## Data Model

**Type changes** (`src/types/game.types.ts`):
```ts
type WingType = 'combat' | 'mining' | 'hauling' | 'recon' | 'industrial';

interface FleetWing {
  id: string;
  name: string;
  type: WingType;
  shipIds: string[];
  commanderId: string | null;
  cargoHold: Record<string, number>;
  escortWingId: string | null;      // combat wing that escorts this wing on haul trips
  isDispatched: boolean;            // true while the wing is hauling to HQ
  haulingOriginSystemId: string | null;
}

interface PlayerFleet {
  // existing...
  wings: FleetWing[];
}
```

Ships can be unassigned (no wing) or assigned to exactly one wing. Unassigned fleet ships remain in the fleet for organization and travel, but they do not contribute to wing-driven gameplay systems until assigned to a wing.

## Logic

New file: `src/game/systems/fleet/wings.logic.ts`
- `getWingCargoCapacity(wing, ships)` — sum ship cargo capacity within the wing.
- `getWingCargoUsed(wing)` — sum ore currently stored in the wing's cargo hold.
- `dispatchHaulerWing(fleetId, wingId, homeSystemId)` — issues sub-group haul orders for a specific hauling wing and its optional escort wing.
- `processWingArrivalAtHQ(fleetId, wingId, homeSystemId)` — dumps a hauling wing cargo hold when that wing's dispatched ships reach HQ, then issues the return trip.
- `processWingReturn(fleetId, wingId)` — restores activity and clears dispatch state after the specified wing returns.

**Tick behavior:**
- If one or more hauling wings exist, mined ore is distributed across non-dispatched hauling wings before falling back to the legacy fleet hold.
- Fleet ships that are not assigned to any wing are ignored by fleet mining, scanning, and combat resolution until assigned to a wing.
- Each hauling wing checks its own capacity threshold; when a wing reaches 90% fill, `dispatchHaulerWing` fires for that wing only.
- Only ships in the dispatched hauling wing plus its optional combat escort wing are sent to HQ; the rest of the fleet stays on station.
- Wing commanders apply command-skill bonuses to their own wing scope; a fleet commander may also be a wing commander at the same time without duplicate-stacking the same pilot twice.
- On HQ arrival: the dispatched wing cargo is deposited, the dispatched ships receive return orders, and the wing dispatch state is cleared when they reach origin.

## UI: Wing Management in Fleet Card

- `src/ui/panels/FleetPanel.tsx`: "Fleet Wings" collapsible section in expanded fleet card.
  - "+ Create Wing" buttons per wing type.
  - Each wing now appears in a compact selectable master list that keeps readiness, posture, transit, and commander context visible for scanning.
  - The selected wing opens in a dedicated detail pane for rename, wing commander selection, escort assignment, ship assignment, and hauling dispatch controls.
  - `panelStates.fleet.selectedWingId` persists the inspected wing, while wing focus-target navigation auto-opens the owning fleet and selects that wing in the same detail pane.
  - Hauling wing status chip: `Hauling Wing — 2 ships — 3,400 / 4,000 m³ (85%) → hauling to HQ`.
  - Top cargo module switches to **Hauling Hold** or **Hauling Network** when hauling wings exist and shows aggregate hauling storage.
  - Ships not in any wing shown as "Unassigned" at the bottom.

## Store Actions

- `createFleetWing(fleetId, type, name): void`
- `renameFleetWing(fleetId, wingId, name): void`
- `deleteFleetWing(fleetId, wingId): void`
- `designateWingCommander(fleetId, wingId, pilotId | null): void`
- `assignShipToWing(fleetId, shipId, wingId | null): void`
- `setWingEscort(fleetId, wingId, escortWingId | null): void`
- `dispatchHaulingWingToHQ(fleetId, wingId?): void`

## Files Changed

| File | Change |
|---|---|
| `src/types/game.types.ts` | Add `FleetWing`, `WingType`; add `wings` to `PlayerFleet`; add `commanderId` on `FleetWing` |
| `src/stores/initialState.ts` | Starter fleet seeded with `Starter Mining Wing` |
| `src/stores/gameStore.ts` | `createFleetWing`, `renameFleetWing`, `deleteFleetWing`, `designateWingCommander`, `assignShipToWing`, `setWingEscort`, targeted hauling-wing dispatch |
| `src/game/systems/fleet/wings.logic.ts` | *(new)* wing capacity + dispatch logic |
| `src/game/core/tickRunner.ts` | Multi-hauler cargo distribution, per-wing auto-haul dispatch, HQ arrival, and return processing |
| `src/stores/uiStore.ts` | Persisted Fleet panel selected-wing context for the master-detail UI |
| `src/ui/panels/FleetPanel.tsx` | Fleet Wings master list plus dedicated selected-wing detail pane |
| `src/game/systems/fleet/fleet.tick.ts` | Wing-command training eligibility and wing-scope mining bonuses |
| `src/game/systems/fleet/exploration.logic.ts` | Wing-scope recon bonus propagation for scan strength |
| `src/ui/panels/FleetPanel.tsx` | Wing management section with compact expandable rows, commander assignment, and per-wing dispatch |
| `src/game/persistence/saveLoad.ts` | Patch old saves with `wings: []` and `wing.commanderId` |

## What Was Built So Far

- Fleets now support typed `wings` with persistent assignment state.
- The Fleet panel can create wings, rename them, assign wing commanders, assign ships into them, set combat escorts, and manually dispatch individual hauling wings.
- New fleets and the starter fleet now begin with an initial populated wing so the opening experience is immediately usable.
- Hauling wings now own cargo directly via `wing.cargoHold`, and fleets with multiple hauling wings distribute ore across available wing holds.
- Auto-haul now dispatches ready hauling wings independently, sending only the selected hauling wing and its escort to HQ.
- Hauling wings now choose routes based on escort cover: escorted trips prefer direct routing, while unescorted trips automatically prefer the safest available path and only fall back to riskier routes when necessary.
- Fleet and wing commander bonuses now propagate at ship scope for mining and exploration, and at wing scope for hauling capacity.
- Wing mutation rules are hardened: wings cannot be mutated while dispatched or while the whole fleet is in transit, whole-fleet movement and fleet membership changes are blocked while a hauling wing is dispatched, and deleting a wing transfers stored cargo back into the fleet hold.
- A pilot can be both fleet commander and wing commander at the same time; the same pilot's command bonus is only counted once per ship/wing calculation.
- Fleets with no hauling wing keep the prior FC-1 whole-fleet auto-haul behavior.
- Fleet, mining, and overview summaries now distinguish total fleet members from operational wing-assigned ships so inactive unwinged ships remain visible without being misreported as active contributors.
- Fleet and overview UI now surface whether a dispatched hauling operation is running under escort cover or under safe-route protocol so wing logistics state is visible without drilling into order internals.
- Fleet and Overview now surface live escort-response state when a detached convoy is actively fighting through hostile space.

---

---

# ⚡ FC-4 — HQ: Station Registration & Player-Owned Structures

> **Status:** In progress — station registration and HQ gating shipped March 2026; POS path still pending.
> **Priority:** Highest — active gating milestone for corporation operations, industrial rules, and faction-station access.
> **Depends on:** FC-1 (homeStationId model), existing faction reputation tracking from `FactionsState` for station-registration requirements.

## Goal

Two flavors of HQ:
1. **Register with a faction station** — pay credits + meet rep threshold → access corporation facilities at that station.
2. **Build a POS (Player-Owned Station)** — manufacture a `pos-core` and deploy it in any system → full HQ with upgradeable tiers.

Manufacturing and reprocessing gain a soft warning (then hard gate in this phase) when no HQ is set.

## Registered Faction Stations

- `src/game/systems/factions/station.gen.ts`: Stations now expose deterministic `registrationCost` and `registrationRepRequired` values by faction.
- `src/stores/gameStore.ts`: `registerWithStation(stationId)` now requires docking, checks standing and credits, adds the station to `registeredStations`, and sets it as the active HQ.
- Each faction station provides a unique passive bonus:

| Faction | Station Bonus |
|---|---|
| Authority | +10% manufacturing speed |
| Veldris | +15% mining yield in their systems |
| Free Longroad | +10% market sell price |
| Null Cartel | +20% combat loot quality |

## Player-Owned Station (POS)

- New manufacturing recipe `pos-core` (Advanced tier): requires advanced minerals + Advanced components.
- New store action: `deployPOS(systemId): void` — places POS in `FactionsState.outposts` (stub already exists in type).
- POS acts as full HQ: factory, refinery, hangar access for all fleets.
- POS upgradeable via `StructuresState.levels` (already stubbed): Level 1–5, each level increases speed/yield bonuses and unlocks additional slots.
- POS can be attacked by NPC factions if faction rep is sufficiently negative → creates defense alert event.

## UI Changes

- `src/ui/panels/SystemPanel.tsx`: Gold ⬡ icon on orrery star when viewing the HQ system. Docked stations can now be registered if the corporation meets the standing and credit requirements; already-registered stations can be promoted to HQ.
- `src/ui/panels/ManufacturingPanel.tsx`: Show HQ status banner and hard-stop job creation/research/copy actions if no HQ is registered.
- `src/ui/panels/ReprocessingPanel.tsx`: Show HQ status banner and disable job creation/auto-refinery controls if no HQ is registered.

## Store Actions

- `registerWithStation(stationId): void`
- `deployPOS(systemId): void`
- `upgradePOS(systemId): void`

## What Was Built So Far

- Stations now expose registration requirements and costs by faction.
- Docked stations can be registered as corporation facilities through `registerWithStation`, which also promotes the chosen station to active HQ.
- `setHomeStation` is now restricted to stations already present in `registeredStations`, so HQ reassignment follows the registration flow instead of bypassing it.
- Manufacturing, blueprint research/copy, and reprocessing actions now require an active HQ in the store layer.
- Active HQ stations now grant faction-specific passive bonuses: Authority manufacturing speed, Veldris mining yield in Veldris space, Longroad market sell price, and Cartel combat loot quality.
- System, Manufacturing, and Reprocessing panels now surface HQ state directly so the gating is visible to the player.
- `pos-core` can now be manufactured as a strategic infrastructure component and consumed through `deployPOS(systemId)` to anchor a player outpost.
- Player outposts now occupy the HQ slot, satisfy manufacturing/reprocessing HQ gating, surface in the System and Overview panels, and seed the future FC-4 upgrade path via persistent outpost state plus `structures.levels` tracking.

## Files Changed

| File | Change |
|---|---|
| `src/types/faction.types.ts` | Add station registration cost/standing fields |
| `src/game/systems/factions/station.gen.ts` | Deterministic station registration requirements by faction |
| `src/stores/gameStore.ts` | `registerWithStation`; restrict HQ reassignment to registered stations; gate manufacturing/reprocessing actions behind HQ presence |
| `src/stores/initialState.ts` | Seed starter HQ as already registered |
| `src/game/persistence/saveLoad.ts` | Migrate legacy saves so `registeredStations` always includes `homeStationId` |
| `src/game/systems/factions/faction.logic.ts` | Active HQ station lookup + faction passive bonus definitions |
| `src/game/systems/manufacturing/manufacturing.logic.ts` | Authority HQ manufacturing bonus applied to effective speed |
| `src/game/systems/market/market.logic.ts` | Longroad HQ sell-price bonus applied to effective market value |
| `src/game/systems/fleet/fleet.tick.ts` | Veldris HQ mining bonus applied in Veldris-controlled systems |
| `src/game/systems/combat/combat.logic.ts` | Cartel HQ loot-quality bonus applied to victory loot rolls |
| `src/ui/panels/SystemPanel.tsx` | HQ marker, station registration flow, registered-station HQ reassignment, missing-HQ banner |
| `src/ui/panels/ManufacturingPanel.tsx` | HQ status indicator |
| `src/ui/panels/ReprocessingPanel.tsx` | HQ status indicator |
| `src/ui/panels/OverviewPanel.tsx` | HQ card now surfaces the active faction passive bonus |
| `src/game/resources/resourceRegistry.ts` | Add `pos-core` strategic infrastructure resource |
| `src/game/systems/manufacturing/manufacturing.config.ts` | Add `craft-pos-core` recipe |
| `src/game/systems/factions/faction.logic.ts` | Add outpost helpers and HQ lookup support for player outposts |
| `src/game/persistence/saveLoad.ts` | Migrate outposts to carry stable IDs |
| `src/ui/panels/SystemPanel.tsx` | Add POS deployment button, outpost strip, and outpost HQ promotion |

---

---

# 🟠 FC-5 — On-Site Reprocessing & Industrial Ships

> **Status:** Designed, not yet implemented.
> **Priority:** High — depth addition; reduces haul trips and enables deep-space industrial operations.
> **Depends on:** FC-2 (`industrial-command` L2 gate), FC-4 (HQ registration/infrastructure rules establish the baseline refining loop this extends).

## Goal

Fleets equipped with an **Ore Refinery Array** module and a commander trained in `industrial-command` can refine ore in the field. On-site yield is 65% (vs HQ 100%), but minerals weigh far less than ore — dramatically reducing haul trip frequency.

## Refinery Module

- `src/game/systems/fleet/fleet.config.ts`: New module entry:
  ```ts
  {
    id: 'ore-refinery',
    name: 'Ore Refinery Array',
    slot: 'high',
    fitsHullTypes: ['exhumer', 'industrial-barge', 'hauler'],
    gives: { onSiteRefiningEfficiency: 0.65 }
  }
  ```
- Unlocked via `industrial-command` L2 (commander skill gating).

## Industrial Barge Hull

- `src/game/systems/fleet/fleet.config.ts`: New hull `industrial-barge`:
  - High cargo hold (8,000 m³)
  - Can fit `ore-refinery` module
  - Low combat rating (not a combat ship)
  - Slow movement (higher warp time per hop)

## On-Site Refining Tick

- `src/game/systems/fleet/fleet.tick.ts`: Each tick, if fleet has ≥1 ship with `ore-refinery` module AND `fleet.commanderId` pilot has `industrial-command` level ≥ 2:
  - Process a fraction of fleet `cargoHold` ore into minerals.
  - Yield = `0.65 × (1 + getCommanderIndustrialBonus(commander))`.
  - Minerals replace ore in fleet cargoHold (minerals have lower m³/unit → frees capacity).

## UI Changes

- `src/ui/panels/FleetPanel.tsx`: Fleet card shows "Refining Active" badge when on-site refining is running. Efficiency chip: `♻ Refining at 72%`.
- `src/ui/panels/MiningPanel.tsx`: Fleet mining rows show whether ore is being stored raw or refined on-site.

## Files Changed

| File | Change |
|---|---|
| `src/game/systems/fleet/fleet.config.ts` | `ore-refinery` module; `industrial-barge` hull |
| `src/game/systems/fleet/fleet.tick.ts` | On-site refining tick logic |
| `src/game/resources/resourceRegistry.ts` | Register `industrial-barge` hull |
| `src/ui/panels/FleetPanel.tsx` | Refining active badge |
| `src/ui/panels/MiningPanel.tsx` | Raw vs refined indicator |

---

---

# 🟠 FC-6 — Dynamic Mining Threats & Fleet Defense

> **Status:** Designed, not yet implemented.
> **Priority:** High — provides ongoing tension and content generation for fleet operations.
> **Depends on:** FC-1 (fleet-based mining), FC-3 (combat wings and escort response behavior), Phase 2 combat systems that are already shipped.

## Goal

Sustained mining operations in contested space attract NPC pirate responses, creating an ongoing threat loop. Fleets with combat wings handle threats autonomously; unprotected mining fleets trigger player alerts. Resource claim beacons make territory visible to factions.

## Mining Threat Escalation

- `src/game/systems/fleet/fleet.tick.ts` / `src/game/systems/combat/combat.logic.ts`:
  - Track per-fleet `continuousMiningMinutes` counter (reset on fleet move or idle).
  - If mining in Dim space and `continuousMiningMinutes >= 20`: spawn a pirate group threat in the system.
  - If mining in Dark space and `continuousMiningMinutes >= 10`: spawn a stronger NPC group.
  - If fleet has a combat wing assigned: auto-engage (reuse existing patrol/combat order resolution).
  - If no combat wing: fire a fleet alert event — `{ type: 'mining-threat', fleetId, systemId }`; mining pauses.

## Resource Claim Beacons

- New store action: `plantResourceClaim(fleetId, systemId): void`.
- Adds a `ResourceClaim` to `FactionsState` — visible to faction NPC logic.
- If claiming systems in a faction's territory with rep `< −200`: faction dispatches an enforcement fleet to the system (existing NPC spawn mechanic) within `12–48h`.
- Creates dynamic consequence: the more ore you extract from faction space, the more active their response.

## Fleet Reputation

**Type changes** (`src/types/game.types.ts`):
```ts
interface PlayerFleet {
  // existing...
  combatReputation: number;   // earned from NPC kills
  miningReputation: number;   // earned from total ore extracted
}
```

Reputation milestones unlock fleet-specific passive bonuses:
- `combatReputation >= 100`: "Battle-Hardened" — +5% fleet combat stats
- `combatReputation >= 500`: "Veteran" — +10% combat stats, −5% hull damage taken
- `miningReputation >= 1000`: "Ore Baron" — +5% mining yield, +10% cargo capacity

## UI Changes

- `src/ui/panels/FleetPanel.tsx`: Fleet reputation bars (combat / mining) in fleet card expanded section. Active reputation bonus chips.
- `src/ui/panels/OverviewPanel.tsx`: Alert card for mining threats; "Assign Combat Wing" quick action.

## Store Actions

- `plantResourceClaim(fleetId, systemId): void`
- `dismissMiningThreat(alertId): void`

## Files Changed

| File | Change |
|---|---|
| `src/types/game.types.ts` | Add `combatReputation`, `miningReputation`, `continuousMiningMinutes` to `PlayerFleet`; add `ResourceClaim` to `FactionsState` |
| `src/stores/initialState.ts` | Default `combatReputation: 0`, `miningReputation: 0` |
| `src/stores/gameStore.ts` | `plantResourceClaim`, `dismissMiningThreat` |
| `src/game/systems/fleet/fleet.tick.ts` | Threat escalation timer; auto-engage check |
| `src/ui/panels/FleetPanel.tsx` | Reputation bars + bonus chips |
| `src/ui/panels/OverviewPanel.tsx` | Mining threat alert card |

---

---

# Phase 5 — Factions, Stations & Mission Boards

> **Status:** Designed, not yet implemented. The mission boards below are replaced by the contracts in [Idleverse_PATHS_AND_CHARTERS.md](Idleverse_PATHS_AND_CHARTERS.md).
> **Depends on:** FC-4 for station registration/HQ gating; uses already-shipped Phase 2 combat results for mission and hostility hooks.

## Goal

Faction standing becomes a core progression axis with real gameplay consequences. Stations
provide active services gated by reputation. Mission boards give active narrative tasks.
Hostile factions send NPC patrols after player fleets in their territory.

## Faction Standing Consequences

All 4 factions (Authority, Veldris, Free Longroad, Null Cartel) already track reputation.
This phase wires rep to actual gameplay:

| Standing | Threshold | Consequence |
|---|---|---|
| Hostile | < −500 | NPC groups in faction territory aggro player fleets on sight |
| Unfriendly | < −200 | Station docking refused |
| Neutral | −200 to +200 | Standard station access and prices |
| Friendly | > +200 | 5% price discount; Tier 2 mission access |
| Trusted | > +500 | 10% discount; Tier 3 missions; recruiter unlocked |
| Allied | > +800 | 15% discount; exclusive faction BPOs; intel sharing |

**Rep events** (already defined in `faction.logic.ts` — wire these):
- Complete mission: +50 to +200 rep
- Destroy faction's NPC group: −10 rep per group
- Haul goods to faction home systems: +5 rep per completed trade run
- Destroy rival faction ships: +rep with that faction's enemy

## Station Services (Activate Existing Stubs)

Services are already generated per station — this phase makes them functional:

| Service | Mechanic |
|---|---|
| **Market** | Local dynamic prices (Phase 1). Lower transaction fee with higher rep |
| **Recruiter** | Hire pilots. Pilot quality scales with rep and faction type |
| **Factory** | Manufacturing speed bonus applied while any fleet is docked here |
| **Refit** | Fit/swap modules without returning to home system |
| **Intel** | Reveals all anomalies in adjacent systems for 24h (Friendly+ only) |
| **Blackmarket** | Dark space only. Fence goods at 70% value; buy contraband modules |
| **Hangar** | Remote storage; items can be retrieved by any of your fleets |

## Mission System

```
Mission {
  id, factionId, stationId
  type: 'combat' | 'delivery' | 'mining'
  tier: 1 | 2 | 3
  description: string
  objective: MissionObjective
  reward: { isk, rep, items? }
  expiresAt: timestamp
  acceptedAt: timestamp | null
  assignedFleetId: string | null
}

MissionObjective =
  | { type: 'kill',    targetGroupId, count, current }
  | { type: 'deliver', resourceId, amount, toSystemId }
  | { type: 'mine',    resourceId, amount }
```

Mission boards: 3–5 missions per station, refreshed every 4 hours.
Tier access gated by standing (Standard = Neutral+, Advanced = Friendly+, T3 = Trusted+).

**Max active missions:** 3 default; +1 at Trade L3; +1 at Trade L5.

**Progress tracking** — each tick checks active missions automatically:
- Kill missions: fleet combat resolution increments kill count
- Delivery missions: fleet arrival at target system with required cargo
- Mining missions: cumulative ore mined since accept date

## New Data

- `game.activeMissions: Mission[]`
- `game.completedMissions: number`
- `game.factionMissionBoards: Record<stationId, Mission[]>`
- `fleet.dockedAtStationId: string | null` per fleet

## UI Changes

- **SystemPanel** — redesigned as Station Hub with tabs: Overview / Market / Missions / Services
- **FleetPanel — Fleets tab** — dock/undock button when fleet is at a station system; docked fleet shows "Refit" option
- **OverviewPanel** — Active Missions tracker with progress bars and "Assign Fleet" dropdown per mission

## Files

`faction.logic.ts`, `game.types.ts`, `fleet.tick.ts`, `gameStore.ts`, `SystemPanel.tsx`, `OverviewPanel.tsx`

---

---

# Phase 6 — Player Structures & Outposts

> **Status:** Replaced. Posts are built, and region charters take the place of the specialised structures below: see [Idleverse_PATHS_AND_CHARTERS.md](Idleverse_PATHS_AND_CHARTERS.md).

## Goal

Players construct and upgrade permanent outposts in systems they control. Structures
specialize systems for production, combat, or trade — and must be actively defended.

## Structure Types

| Structure | Key Benefit | Specialization |
|---|---|---|
| Refinery Outpost | +20% ore yield in system, ore compression | Mining base |
| Factory Outpost | +30% manufacturing speed; Advanced jobs available locally | Production hub |
| Trade Hub | +NPC trader traffic → larger demand volume + higher prices | Commerce center |
| Defense Platform | +50% fleet combat rating in system; auto-engages hostile NPCs | Security |
| Deep Space Relay | +10 LY jump range for all fleets in system | Logistics |
| Research Station | +20% research speed; +1 research slot | Science hub |

One structure type per system (specialization choice). Upgradeable Level 1–5.

**Unlock:** Engineering L3 (new skill). Level 3+ requires Advanced Engineering L1.

## New Data

- `galaxy.playerStructures: Record<systemId, PlayerStructure>`
- `PlayerStructure { systemId, type, level, health, constructionProgress }`

## UI Changes

- **SystemPanel — Structure tab** — current structure card with level, health bar, upgrade button
- **StarMapPanel** — structure icon overlay on owned systems; damaged structures in amber/red

---

---

# Phase 7 — Prestige & Meta-Progression

> **Status:** High-level design only, details TBD.

## Goal

After the endgame (Advanced fleet, Dark space operation, maxed skills), players enter a meaningful reset
loop. Prestige feels like completing a chapter — preserving identity while opening new depth.

## Prestige Requirements

- 3+ fully upgraded Level 5 outposts
- 20+ completed Tier 3 missions

---

# Initiative — Inbox And Toast Notifications
> **Status:** Active
> **Last updated:** March 2026
> **Depends on:** `gameStore` tick integration, `uiStore` navigation state, themed icon layer

## Goal

Add a player-facing command inbox that preserves important gameplay events after they happen, while pairing those durable records with short-lived toast popups when the event first fires. The system should reduce missed information without forcing the Overview panel to absorb every alert, unlock, or completion message.

## Scope

- Persist notification records in save-backed `GameState.notifications.entries`.
- Add a top-bar drawer for rapid triage and a full Inbox panel for longer-lived history.
- Generate Phase 1 notifications from progression, industry, fleet travel, combat, exploration, and economy event seams already present in the tick pipeline.
- Allow notifications to deep-link back into the relevant panel or entity when context exists.
- Explicitly out of scope: player-authored mail, faction diplomacy conversation trees, or configurable notification-rule filters.

## Implementation Outline

1. Add the canonical notification schema, save migration, and tick-result event aggregation so notifications are produced centrally rather than ad hoc in UI code.
2. Add UI-only drawer and toast state in `uiStore`, then mount a top-bar inbox affordance, scrollable drawer, toast stack, full Inbox panel, and shared nav entry from `GameLayout`.
3. Tune event coverage and toast noise after the first live slice ships, using the Inbox panel as the durable audit trail for events that should not rely on transient HUD messaging. Current tuning suppresses mining auto-haul arrival spam while keeping manually initiated fleet travel visible.

## Risks / Open Questions

- Toast noise can get out of hand quickly if too many medium-value events are surfaced as popups instead of passive inbox entries.
- Notification focus targets need to stay aligned with panel routing rules or deep links will rot as panels evolve.
- Archived versus unread behavior is intentionally lightweight in the first slice; later filtering or pinning may be warranted if the event volume grows.
- Compact feed density and a scrollable drawer solve the first usability pass, but a later slice may still want search or stronger nav-badge treatment if command traffic volume climbs further.

## Files Likely Affected

- `src/game/core/tickRunner.ts`
- `src/game/notifications/notification.logic.ts`
- `src/stores/gameStore.ts`
- `src/stores/uiStore.ts`
- `src/types/game.types.ts`
- `src/ui/components/NotificationCenter.tsx`
- `src/ui/layouts/GameLayout.tsx`
- `src/ui/panels/InboxPanel.tsx`
- `docs/Idleverse_AI_Architecture.md`
- `docs/Idleverse_SYSTEM_BLUEPRINTS.md`

---

# Initiative — First-Pass Tutorial Tour
> **Status:** Retired, December 2026. Replaced by Next moves leads; the code was removed. Kept below as history.
> **Last updated:** March 2026
> **Depends on:** Overview guidance mode, top-level shell in `GameLayout`, save/load migration, focus-target navigation

Temporary rollout note: the underlying onboarding system remains implemented, but the live tour is currently gated off by a feature flag so new or restarted saves do not receive the tutorial popup while onboarding copy and flow are being revised.

## Goal

Add a visually appealing onboarding layer for brand-new players so the opening loop is understandable without external explanation. The current direction is stricter than the original soft-tour concept: the tutorial remains skippable while active, but it holds the player on the current onboarding task, shows the live blocking progress directly in the tutorial window, unlocks the broader interface only after the required early-game action is actually complete, and does not offer guided replay once the save has fully completed the tour.

## Scope

- Add a save-scoped tutorial progression model so each new save gets its own onboarding state.
- Add a shell-mounted overlay tour with themed cards, progress framing, checklists, live metrics, and explicit skip behavior.
- Cover the real opening loop plus the first cross-panel fleet/mining expansion: welcome/orientation, command deck framing, start Trade I, wait for Trade I completion, first sale, starter-fleet inspection, star-map dispatch into a remote mining system, transit watch, mining assignment from the destination system, mining-screen interpretation, and handoff back to Overview Guidance.
- Restrict game interaction during the active tutorial so only the current highlighted control can be used.
- Add top-bar tutorial controls for active or incomplete saves, but do not allow guided replay after completion.
- Explicitly out of scope: branching narrative, long-form lore, voiceover, or a large standalone help system.

## Implementation Outline

1. Add canonical tutorial progress to `GameState` and migrate older saves to a skipped state so existing players are not forced into the tour retroactively.
2. Add a tutorial step registry plus store actions that advance the tour from real state changes rather than only from button clicks, including an explicit waiting step for Trade I completion.
3. Extend the same registry and blocker model into Fleet, Star Map, System, and Mining so the tutorial can dispatch the starter fleet to a real destination, wait on true travel state, assign mining from the destination system, and then teach how to read the mining status board.
4. Mount a premium overlay shell from `GameLayout`, wire skip/incomplete-tour controls into the top bar, surface live blocker/progress data in the card, dim the surrounding UI around the cutout target, and enforce a guided interaction lock that only exposes the current tutorial control.

## Risks / Open Questions

- Hard-gated onboarding improves clarity for first-session users but raises the penalty for stale copy or mis-targeted controls, so the highlighted targets must stay aligned with real UI affordances.
- The current blocker approach is intentionally lighter than a true masked spotlight system; later polish may still want geometry-aware cutouts if more steps become spatially complex.
- Route-planner inputs currently live in panel-local state, so the strongest automatic milestone for the Star Map slice is the real dispatched fleet order rather than every intermediate planner edit.
- Tutorial copy must stay aligned with actual opening progression as the early game evolves, or the tour will rot faster than normal system docs.

## Files Likely Affected

- `src/types/game.types.ts`
- `src/stores/initialState.ts`
- `src/game/persistence/saveLoad.ts`
- `src/game/progression/tutorialSequence.ts`
- `src/stores/gameStore.ts`
- `src/stores/uiStore.ts`
- `src/ui/components/TutorialOverlay.tsx`
- `src/ui/layouts/GameLayout.tsx`
- `docs/Idleverse_AI_Architecture.md`
- `docs/Idleverse_SYSTEM_BLUEPRINTS.md`
- 8+ Advanced blueprints researched

## What Resets

All resources, ships, manufacturing/research/skill queues, active missions, and trade routes.

## What Persists

- **Capsuleer Legacy Points (CLP)** — earned per prestige run, depth-scaled
- Skills above L3 bank a permanent +1% bonus per level in that category

## Ascension Store (CLP Spending)

- Permanent % production bonuses (stack across runs)
- Additional starting ship
- Faster early-game skill training multiplier
- New faction alignment starting options
- "Galaxy Memory" — visited system data persists across reset

## Ascension Tiers

Each prestige increments Ascension Tier (max 10). Higher tiers generate more CLP per run,
unlock cosmetic galaxy map overlays, and at Tier 3+ allow running 2 galaxy seeds simultaneously.

## New Data

- `meta.ascensionTier: number`
- `meta.capsuleerLegacyPoints: number`
- `meta.legacyBonuses: LegacyBonus[]`
- `meta.prestigeCount: number`

---

---

# Future Feature Candidates

## Candidate B — Pilot Officer System

Named elite pilots with unique trait modifiers (e.g., "Cold Precision" → +15% damage, −10% tank).
Earned via Tier 3 mission rewards or rare recruiter pulls. Officers can be killed in high-damage
combat; succession system for officer slots.

## Candidate C — Dynamic Galaxy Events

Scheduled world events visible on the galaxy map with countdown timers:
- **Faction Wars** — two factions contest a system; player can ally and earn high rep
- **Resource Boom** — system briefly offers 2× demand multiplier
- **Pirate Invasion** — Dark space group raids Dim space systems; player can intercept for bonus bounty

## Candidate D — Salvage & Reverse Engineering

Wrecked NPC ships leave debris collectible by salvage fleets:
- Salvage modules collect components from wrecks
- Wrecks can be reverse-engineered into BPC Fragments
- Combining 3 matching fragments produces a usable BPC
- Alternative path to Advanced items that bypasses research but requires more combat time

## Candidate E — Colonization & Population

- Habitable planets colonized at Engineering L5
- Colonies grow population over time; population multiplies colony output
- Colony buildings (farms, factories, labs) constructed like outposts
- Max colonies gated behind a Colonization skill tier
- Colonized systems generate passive income scaling into the late game

## Candidate F — Corporations (Multiplayer Layer)

Requires backend infrastructure — out of scope for current local-first architecture.
Shared wallet, factory, fleet coordination, corporation wars, territory consequences.

---

*Version 1.0 — March 2026*
*Next update: after Candidate A (Fleet Roles) implementation complete*
