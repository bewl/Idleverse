# Idleverse – AI Architecture & Simulation Instructions

## Purpose of This Document

This document defines the preferred **technical architecture, simulation model, progression structure, save model, and coding rules** for Idleverse.

AI assistants should use this as the **global implementation reference** when generating code, proposing architecture, or extending systems.

The goal is to keep Idleverse:

- modular
- scalable
- deterministic where practical
- easy to expand
- easy to balance
- maintainable over a long project lifespan

## Architecture Principles

### 1. System-Driven Design

Idleverse should be composed of **independent gameplay systems**.

Examples:

- MiningSystem
- EnergySystem
- ResearchSystem
- ManufacturingSystem
- TerraformingSystem
- ColonySystem
- LogisticsSystem
- ExpeditionSystem

Each system should be responsible for:

- its own state
- its own progression rules
- its own unlock logic
- its own calculations
- exposing a clean interface to the rest of the game

Avoid giant all-in-one game managers.

### 2. Data-Driven Wherever Reasonable

Prefer data/config-driven definitions over hard-coded values.

Examples of things that should be configuration-based:

- resources
- upgrades
- unlock requirements
- mastery milestones
- task durations
- production formulas
- research definitions
- prestige rewards

This makes balancing and content expansion much easier.

### 3. Separation of Concerns

Keep the following layers separate:

- **simulation logic**
- **progression/unlock rules**
- **persistence**
- **UI rendering**
- **animation/presentation**

UI components should not contain core simulation logic.

### 4. Extensibility First

Every major feature should be built so that future systems can plug into the same pattern.

If one system has upgrades, timers, unlock conditions, and mastery, then future systems should be able to reuse the same architecture style.

## Actual Folder Structure

The following is the **real folder structure** as of the current implementation:

```text
src/
  App.tsx
  main.tsx
  game/
    audio/          — procedural Web Audio manager + semantic sound event helpers
    balance/        — constants.ts (tick rates, upgrade growth rate, haul times)
    core/           — tick runner, game loop
    galaxy/         — galaxy generation (positions and systems cached per seed; treat results as read-only), system graph, NPC group seeding, warp timing helpers
    hooks/          — useResourceRates and other computed hooks
    notifications/  — notification aggregation, inbox entry builders, toast policy
    offline/        — offline progress catch-up calculation
    paths/          — path ranks, contracts, hunts, surveys, partners, designs and region charters (System 18)
    persistence/    — save/load, migration, serialization
    prestige/       — stub (Phase 7)
    progression/    — unlock checks, milestone tracking
    resources/      — resourceRegistry.ts, formatters
    systems/
      combat/       — combat.logic.ts, combat.tick.ts
      energy/       — stub
      exploration/  — implemented in fleet/exploration.logic.ts
      factions/     — faction.config.ts, rep tracking, station generation
      fleet/        — commander.config.ts, commander.logic.ts,
      |               fleet.config.ts, fleet.logic.ts, fleet.tick.ts,
      |               fleet.orders.ts, fleet.gen.ts, pilot.logic.ts,
      |               exploration.logic.ts, wings.logic.ts
      manufacturing/ — manufacturing.config.ts, manufacturing.logic.ts (T1 + T2 + research)
      market/       — market.config.ts, market.logic.ts (dynamic pricing, buy quotes, trade routes),
      |               stationGoods.ts (goods waiting at stations), freight.logic.ts (fleet pickups, couriers)
      mining/       — mining.config.ts, mining.logic.ts, mining.tick.ts
      project/      — stub
      reprocessing/ — reprocessing.logic.ts
      rewards/      — rewardRegistry.ts, rewardEngine.ts, rewardTypes.ts
      research/     — implemented in manufacturing/manufacturing.logic.ts (Phase 3 done)
    utils/          — seeded RNG, math helpers
  game/licences/    — what marks open: licences.config.ts, licences.logic.ts, focusLicences.ts, corpBase.ts (starting bonuses)
  stores/
    gameStore.ts    — Zustand store (all actions, selectors)
    initialState.ts — factory defaults for a new game
  game/selectors/  — pure derived views over GameState for the shell: runningTimers (every countdown in one sorted list), attention (idle queues, full holds, fleet storage), fleets (per-fleet summaries and corp fleet totals)
  types/
    game.types.ts   — core GameState + all system state types
    galaxy.types.ts — GalaxyState, SystemNode, JumpLane
    faction.types.ts — factions, FleetOrder timed-leg transit state
    combat.types.ts  — CombatOrder, NpcGroupDef, CombatLogEntry
  ui/
    components/     — shared UI primitives (GameTooltip, GameDropdown, SystemUnlockCard, NotificationCenter)
    dev/            — DevPanel (cheat/debug panel), PrimitiveGallery (DEV-only, open with ?gallery)
    effects/        — StarField, StarfieldBackground
    features/fleets/ — FleetsPanel (docked Fleets panel), FleetList, FleetDetail, legacy/FleetLegacy (bridge to the old fleet components)
    inspector/      — inspector content for system, belt, fleet and station targets (InspectorTargetView renders one target through the Inspector frame)
    hooks/          — viewport and device-capability helpers for responsive panel layouts, useRateHistory (session-only rate samples for sparklines)
    primitives/     — command UI building blocks (Panel, ListRow, StatusDot, Meter, Timer, ActionButton, Segmented, Sheet, Inspector, HullArt, GoodArt, PlaceArt, ArtPicture, Sparkline), hullPictures, goodPictures and placePictures (which rendered picture to show for a ship class, a good or a building) and format helpers. `ArtRef` names a picture as a hull, a good or a place, and `ArtPicture` draws it. Each screen maps its own rows to an `ArtRef`: `hq/hqArt.ts`, `shell/activityArt.ts`, `licences/licencePictures.ts`, `founding/focusPlace.ts` and, for the canvas chart in the System view, `chartArt.ts`
    scene/galaxy/   — GalaxyScene (the Galaxy scale), GalaxyGridView (canvas renderer), mapControls (FilterPanel, RoutePlanner, StarSystemHoverCard), galaxyMap.model (types and pure helpers)
    shell/          — CommandShell (map-centric shell): TopBar, CreditsReadout, SceneLayer, DockRail, DockPanel, ActivityRail, SettingsMenu, NotificationLayer, OfflineSummaryBanner, dockConfig
    panels/
      InboxPanel.tsx
      ManufacturingPanel.tsx
      MarketPanel.tsx
      MiningPanel.tsx
      OverviewPanel.tsx
      ReprocessingPanel.tsx
      SystemPanel.tsx
```

    `FleetPanel` now treats each expanded fleet card as a sectioned command surface rather than one continuous control column. The panel composes a reusable section-card wrapper around major fleet domains such as overview, logistics, activity, wings, command, combat, navigation, and assembly so dense operational controls stay visually partitioned without splitting the fleet workflow across multiple views. The wings area itself now defaults to a collapsed summary state, uses the whole section header as its expand/collapse target, and opens into a master-detail surface instead of another nested dashboard layer: a compact selectable wing list on the left and a dedicated detail pane on the right for the currently selected wing's profile, command, operations, and roster management. On smaller viewports the same selection model stacks vertically instead of reopening many inline wing cards.

    Shared interaction affordances now live partially in `src/index.css` as a safety net: plain buttons, role-button targets, and Star Map filter rows all receive a baseline hover response even when a local component does not define a custom hover treatment. Dense collapsible headers should still declare their own hover surface locally, but generic interactive feedback is no longer optional.

    Older inline-styled controls in the galaxy `mapControls` and `DevPanel` are now being normalized onto shared `legacy-panel-btn` styling in `src/index.css` so hover and focus behavior stays consistent even before those panels receive a fuller visual refactor.

    Dense command-deck KPI rows are now expected to converge on a shared compact metric primitive in `ui/components` instead of panel-local `CommandMetric` copies. The architectural goal is data density, not reduced fidelity: labels, values, and one line of support meta remain available, but padding, vertical rhythm, and deck wrapper spacing should stay closer to the tighter Fleet panel baseline than to the older padded Market and Industry card style. Interactive KPI cards must remain whole-surface buttons rather than shrinking into small nested controls.

    `CommandShell` (in `ui/shell`) replaced `GameLayout` and the seven-tab bottom navigation as part of the Map-Centric Command UI Overhaul. A scene (Galaxy, System, or HQ) is always on screen behind a top bar, a left dock rail, and the activity rail on the right. Other panels open from the dock as a wide panel over the scene; on phone widths the rail becomes a bottom tab bar and the dock panel fills the screen. Responsive layout branching should happen from shared viewport hooks in `ui/hooks`, not by reintroducing panel-local shell assumptions.

    The System scale lives in `ui/scene/system`. `SystemView` owns the selection, list and cards; `useSystemChart` derives what is shown; `SystemChart` owns the canvas, camera and input; `chartModel`, `chartCamera` and `chartPaint` are plain modules with tests.

    `ui/scene/zoomLink.ts` joins the galaxy and system canvases into one zoom. Exactly one map owns the camera (`zoomLink.owner`). The owner sends its camera to the other map on every frame, converted so the star sits at the same place on screen, and hands over at `CROSS_IN` or `CROSS_OUT`. `SceneLayer` keeps the galaxy mounted under the system, and mounts the system over the galaxy while `uiStore.openSystemId` is set. The galaxy skips drawing while a system hides it completely.

### Folder Intent

#### `game/history`
What the corporation earned, spent and did, saved in the optional `GameState.history`.

- `ledger.ts`: every payment and charge goes through `payIsk` or `noteIsk`, which name its source. Runs, fights, events and records are noted here too.
- `history.tick.ts`: `payWages` charges pilots, and `recordTick` closes a stretch every 5 minutes and rolls older ones into hours and days. `runTick` calls both, so offline time is recorded like live play.
- `window.ts`: reads the history back for any period.

#### `ui/features/hq`
HQ is for review. It gives no orders; its links only open the map or another panel.

- `model/` turns `GameState` and a period into plain page data (`HqPage`: tiles, charts, tables). It holds no React, and `pages.test.ts` opens every page on several states.
- `model/nav.ts` lists the sections and views and resolves a path such as `['fleets', 'fleet:<id>']` to a page. The path lives in `uiStore`; `openHq(path)` goes to any page.
- `HqPageView` draws any page, so a new page needs a model function and a line in `nav.ts`.
- Layouts follow the width of the HQ frame (container rules in `index.css`), not the window, because a docked panel can sit beside it.
- Charts come from `ui/primitives/charts`, with one shared hover box (`ChartTipLayer`).

Tests run at a fixed date (`src/testClock.ts`, set in `vitest.config.ts`). Type check the app with `npx tsc --noEmit -p tsconfig.app.json`; the root `tsconfig.json` checks no files by itself.

#### `game/core`
Shared engine-level logic.

Examples:

- tick runner
- time math
- game loop helpers
- global state interfaces
- calculation helpers

#### `game/audio`
Client-only procedural audio runtime.

Files:

- `audioManager.ts` — lazy `AudioContext` bootstrap, master gain, muted-state handling, synth helpers for soft sci-fi cues
- `soundEvents.ts` — semantic wrappers (`playUiNavigate`, `playUiSave`, `playManufacturingComplete`) used by UI and store code

Audio is intentionally generated in code for the first pass: no asset pipeline, no music system, and no per-action spam. The runtime now uses small per-event variant pools plus very tight micro-randomization (timing, detune, filter, gain) so repeat cues stay dynamic without sounding like obviously different alternate takes. Settings live in persistent `GameSettings` as `audioEnabled` and `masterVolume`.

#### `game/resources`
Resource definitions and helpers.

Examples:

- resource registry
- resource metadata
- production/consumption helpers

#### `game/systems`
All gameplay systems.

Each system should ideally have its own folder.

Example:

```text
game/systems/mining/
  mining.types.ts
  mining.config.ts
  mining.logic.ts
  mining.selectors.ts
```

#### `game/paths`
Ranks in the four paths and everything they open. `tickPaths` runs once near the end of each tick and compares the state before and after it to count work toward rank goals, so other systems don't report to it. The rest of the game asks `charter.rules.ts`, `signal.rules.ts` and `bound.ts` what a region or a good allows, rather than working it out from `GameState.paths`. Offers, leaders and strongholds come from the seed and the clock, which keeps offline catch-up the same as live play.

#### `game/progression`
Unlocks, milestones, research, and account progression rules.

This layer now also owns state-derived progression advisory helpers. Shared recommendation logic such as specialization-lane ranking and prerequisite-aware training ETA calculation should live here so Overview, Skills, and locked-system previews do not drift into conflicting progression advice.
Recruitment timing and milestone staffing advice also belong here when they are driven by progression beats rather than by a raw UI action.

#### `game/automation`
Automation rules, worker assignment, AI behavior, clone slots, scheduling logic.

#### `game/prestige`
Timeline resets, permanent bonuses, and meta progression.

#### `game/offline`
Offline calculation rules and catch-up processing.

#### `game/persistence`
Save/load, migrations, serialization, validation.

#### `game/content`
Static content definitions used by systems.

Examples:

- upgrades
- research nodes
- expedition encounters
- colony templates

#### `ui/components`

Reusable UI primitives shared across panels.

The shared icon renderer in `src/ui/components/ThemedIcon.tsx` is responsible for semantic SVG icon output, flat multi-tone line styling, restrained glow, and parent-hover animation hooks so interactive rows and buttons can animate their icons as one unit.

This now includes the themed icon layer in `src/ui/components/ThemedIcon.tsx`, which is the preferred path for player-facing iconography in nav, panels, tooltips, and status chips.

Shared icon hover glow and particle treatment live in `src/index.css`; panels should consume the shared primitive rather than reintroducing emoji or bespoke icon effects.

Key components:

- `GameTooltip.tsx` — behavioral tooltip shell + `TT.*` composable content primitives
- `GameDropdown.tsx` — behavioral dropdown shell for searchable, filterable, portal-rendered option pickers
- `StatTooltip.tsx` — modifier breakdown tooltip (wraps GameTooltip)
- `UpgradeCard.tsx`, `ProgressBar.tsx`, `FlairProgressBar.tsx` — panel building blocks

#### `ui/hooks`

Shared viewport and input-capability hooks live here.

`useResponsiveViewport.ts` is now the preferred source of truth for phone/tablet/desktop breakpoints, compact-layout detection, and coarse-pointer detection. Responsive panels should branch from this hook instead of scattering raw `window.innerWidth` checks through render logic.

#### `ui/dev`

Development-only panel (`DevPanel.tsx`). Gated by `import.meta.env.DEV` — Vite strips it
entirely from production builds. Toggle with Ctrl+\`.

#### `ui/effects`

Visual-only components with no game logic (e.g., `StarField.tsx`).

#### `ui/shell`

The top-level shell (`CommandShell.tsx`), mounted by `App.tsx`. Zones:

- `TopBar`: cash in full digits, with net worth on hover (`CreditsReadout`), the Galaxy / System scale switch (neither is selected while HQ is open), inbox drawer button, dev toggle, settings menu, save.
- `SceneLayer`: the persistent scene. Galaxy renders `GalaxyScene` (`ui/scene/galaxy`) and stays mounted while hidden so its camera survives scale switches; System renders `SystemView`, over the galaxy while the camera is between the two; HQ renders `HqView` (`ui/features/hq`).
- `DockRail` and `DockPanel`: HQ comes first in the rail and opens the HQ scene; pressing it again returns to the HQ front page. The other dock items and their panels are declared in `dockConfig.ts` and filtered by unlock keys. A dock item with several unlocked panels (Industry: Mining, Refining, Manufacturing) shows them as tabs in the dock header.
- `ActivityRail` sits on the right on tablet and desktop widths: needs-attention items, every running timer (from `selectRunningTimers`), and fleet hold meters. Rows navigate to the owning panel or inspect the system or fleet. It starts open on desktop and collapsed below that; on phone the top bar shows a running-count button that opens the same content as a bottom sheet. `useActivitySnapshot` derives all three lists once per tick.
- `NotificationLayer` (inbox drawer and toasts) and `OfflineSummaryBanner` overlay the scene.

Shell components subscribe to narrow store slices (single fields or `useShallow` arrays) so the shell itself does not re-render on every tick. Escape closes an open dock panel unless a popover is open or focus is in a text field.

The `ResourceBar` status strip was removed in slice 3. Live economic and operational state now lives in the top bar credits readout and the activity rail.

#### `ui/scene/galaxy`

`GalaxyScene` owns the Galaxy scale: the full-bleed `GalaxyGridView` canvas, a floating toolbar (search, overlay switch, Filters sheet, Route toggle, abort-warp button), a Z-slice control, and the inspector. Route state (origin, destination, jump range, security filter, fleet, computed path) lives in the scene and persists to `panelStates.starmap`. The selected system is derived from `uiStore.inspectorTarget`; selecting a target from anywhere else moves the camera to its system. `RoutePlanner`, `FilterPanel` and `StarSystemHoverCard` keep their legacy styling until they are rebuilt on primitives. The hover card sits in a fixed spot at the bottom right of the map (left of the inspector when it is open) rather than following the pointer, so it never covers the stars being pointed at. The floating panels share the measured map width through `mapPanelLayout.ts` (tested): the lens keeps its width, and Next moves gets the rest or folds. `CommandShell` folds the Activity rail by the same `ROOMY_MAP_WIDTH` when a docked panel is open; both use the fold rules in `ui/primitives/autoFold.ts`.

#### `ui/features`

Migrated dock panels, one folder per feature. `features/fleets` holds `FleetsPanel` (header, stats strip, tabs), `FleetList`, `FleetDetail` and `fleetsView.ts` (status mappings and the `useFleetsData` hook built on `game/selectors/fleets`). Panels listed in `isDockedPanel` (`ui/shell/dockConfig.ts`) render their own header inside a fixed-width frame, and from `SIDE_BY_SIDE_MIN_WIDTH` the shell shifts the scene to sit beside them. `features/fleets/legacy/FleetLegacy.tsx` keeps the old fleet, pilot, ship and operations components as a bridge until each is rebuilt; new code must not grow it.

#### `ui/inspector`

`InspectorTargetView` takes an `InspectorTarget` and renders the matching system, belt, fleet or station content through a render prop, so the caller decides which frame (desktop side inspector or phone bottom sheet) hosts it. Each kind is its own component with narrow store subscriptions, keyed by target, so switching targets never mixes hook state.

#### `ui/primitives`

Shared building blocks for the command UI, exported from `@/ui/primitives`. They take a semantic `Status` (`active`, `done`, `pending`, `queued`, `idle`, `danger`) rather than raw colours, and use the Tailwind tokens added for the overhaul: `font-ui` and `font-num`, the `text-ui-*` type scale, and the `surface-*`, `ink-*`, and `status-*` colours. `Timer` takes an absolute end time and re-renders itself once a second through `useNow`, a single shared interval, so components that show countdowns do not need to subscribe to the per-tick game state. Pure helpers (`formatCountdown`, `formatRate`, `formatPercent`, `timerProgress`) live in `format.ts` and are unit-tested. A DEV-only gallery (`ui/dev/PrimitiveGallery.tsx`, loaded with `?gallery`) shows every primitive; it is lazy-loaded behind `import.meta.env.DEV` and is not in the production bundle.

#### `ui/panels`

One file per top-level panel. No game simulation logic lives here — panels read from stores
and call store actions only.

`OverviewPanel.tsx` is expected to separate operational triage from strategic guidance rather than stacking every card into one scroll. The default `Operations` subview should answer what needs attention now, while the `Guidance` subview holds opening-loop explanation, branch advice, and progression framing. Early-game guidance should remain state-derived and action-oriented: explain what the starter loop is currently doing, surface the nearest unlocks with truthful prerequisite-aware ETAs, and route the player directly to the panel or skill that resolves the current blocker.

## UI State Model

`uiStore.inspectorTarget` (`{ kind: 'system' | 'belt' | 'fleet' | 'station', id, systemId }`) is the map selection, set through `inspect(target)` or `inspect(null)`. It is separate from `focusTarget` because panels consume and clear `focusTarget` once they have scrolled to it, while the inspector selection has to stay put. `navigate('starmap', { entityType: 'system' | 'fleet', ... })` also sets it, so links to a system or fleet open the inspector.

UI-only state (navigation, focus, dev time scale) is kept in a **separate Zustand store**
distinct from `gameStore`. This is critical because links rendered inside
`createPortal` tooltip trees need to trigger navigation without being in the React tree.

```ts
// src/stores/uiStore.ts
interface UiStore {
  activePanel: PanelId;
  scenePanel: ScenePanelId;       // 'starmap' | 'system' | 'overview'
  focusTarget: FocusTarget | null;
  devTimeScale: number;           // DEV only
  collapsedInfoSections: Record<string, boolean>;
  dismissedProgressPrompts: Record<string, boolean>;
  panelStates: PanelStateMap;
  navigationHistory: NavigationHistoryEntry[];
  notificationDrawerOpen: boolean;
  activeToasts: ActiveToastEntry[];

  navigate(panelId: PanelId, focus?: FocusTarget): void;
  closeDock(): void;
  goBack(): void;
  restoreHistory(historyId: string): void;
  clearFocus(): void;
  setDevTimeScale(scale: number): void;
  setInfoSectionCollapsed(sectionId: string, collapsed: boolean): void;
  toggleInfoSection(sectionId: string): void;
  dismissProgressPrompt(promptId: string): void;
  restoreProgressPrompt(promptId: string): void;
  openNotificationDrawer(): void;
  closeNotificationDrawer(): void;
  toggleNotificationDrawer(): void;
  queueNotificationToasts(notificationIds: string[], durationMs?: number): void;
  dismissNotificationToast(notificationId: string): void;
  pruneNotificationToasts(now?: number): void;
  setPanelState(panelId: PanelId, nextState: Partial<PanelStateMap[PanelId]>): void;
}

type PanelId = 'overview' | 'inbox' | 'licences' | 'fleet' | 'starmap' | 'system'
             | 'mining' | 'manufacturing' | 'reprocessing' | 'market';

type EntityType = 'fleet' | 'pilot' | 'ship' | 'wing' | 'licence' | 'resource' | 'system' | 'anomaly' | 'panel';

type FocusTarget = {
  entityType: EntityType;
  entityId: string;
  panelSection?: string;
  parentEntityId?: string;
};

`collapsedInfoSections` stores panel-level progressive-disclosure preferences for static guide/context blocks.
Use `PanelInfoSection.tsx` for any non-interactive explanatory content that should be hideable to keep controls near the top of the panel.

`dismissedProgressPrompts` stores dismissible onboarding and progression callouts separately from panel info disclosure. Use it for milestone-style guidance that is derived from live game state but should be closable once the player understands the point.

`panelStates` stores restorable per-panel view context such as active tabs, current selections, and intra-panel modes. Use it for UI state that should come back when the player returns through breadcrumbs or entity-tag navigation, but should still remain outside persistent simulation state.

The Star Map uses that split directly: `panelStates.starmap` stores selection and route-planner context such as `selectedId`, `rightTab`, `routeFrom`, `routeTo`, `routeFilter`, and `routeFleetId`, while the actual in-transit position continues to come from save-backed fleet `fleetOrder` state. On remount, the panel rebuilds the highlighted route from the selected fleet's live order instead of relying on stale component-local route state.

Because the Star Map redraws a canvas scene on hover, click, route updates, and camera motion, panel-level lookup caches are required there rather than optional polish. `StarMapPanel` should memoize a `systemById` index once per generated galaxy and route click/hover/route rendering lookups through that cache instead of repeating linear scans across the full system array inside draw loops. The canvas redraw itself should also remain event-driven: redraw on real visual input changes, camera motion, or transit animation, not on every React render. Recurring transit and warp animation should use a capped redraw cadence rather than an unrestricted full-map RAF loop.

The Fleet panel now uses the same pattern for wing inspection. `panelStates.fleet.selectedWingId` stores the currently inspected wing for the expanded fleet card, while `focusTarget` and local `focusedWingId` continue to represent transient navigation or tutorial emphasis. That split lets a wing navigation target auto-open the owning fleet and select the correct wing detail pane without turning tutorial focus into the long-lived source of truth for the panel.

Shared UI telemetry should stay decision-oriented. The old `ActivityBar` presentation primitive has been retired entirely. Panels should rely on concrete counts, state chips, ETA text, throughput labels, and true completion progress bars instead of abstract activity strips. Use richer animated progress treatment only for real finish-line progress surfaces the player is actively tracking.

The Inbox follows the same separation strictly: durable notification records live in save-backed `GameState.notifications`, while the drawer-open flag, toast queue, Inbox filter state, and selected Inbox entry remain in `uiStore` because they are presentational runtime state rather than simulation state.

`navigationHistory` stores the UI-only back stack. Each history entry captures the previous panel, focus target, and the leaving panel's snapshot from `panelStates`, allowing a breadcrumb or Back action to restore the view the player actually left instead of only reopening a panel shell.

`focusTarget` is section-aware: panel navigation can land on a page, switch to the correct tab/section, and optionally expand a nested entity such as a specific fleet wing.
type FocusTarget = { entityType: EntityType; entityId: string };
```

**Rule:** never put UI-only transient state (active tab, open/closed panel, highlight state)
into `gameStore`. `gameStore` is for persistent game simulation state only.

`activePanel` still names whatever the player is looking at, so every existing `navigate()` call keeps working. Scene panels (`starmap`, `system`, `overview`) also update `scenePanel`; any other panel opens in the dock over the current scene, and the dock is open exactly when `activePanel` is not a scene panel. `closeDock()` returns to `scenePanel`. `goBack()` and `restoreHistory()` follow the same rule. The dock header shows a Back control while the history stack is non-empty; the breadcrumb row from the old layout was removed.

## Tooltip System

All tooltips flow through a single engine: `<GameTooltip>` in `src/ui/components/GameTooltip.tsx`.

### Nesting

Tooltips track depth via `TooltipDepthContext = createContext(0)`. Each rendered popup wraps
its content in `<TooltipDepthContext.Provider value={depth + 1}>`. z-index formula:

```
zIndex = 9998 + depth × 4
```

This supports tooltips inside tooltips without z-index collisions.

### Behavior

- **Hover delay:** 80ms before show
- **Smart close:** debounce fires only when mouse has left both the trigger element AND the
  tooltip body — prevents flicker when moving from trigger into the popup
- **Pin:** click trigger → toggled pin state; ESC or second click → close
- **Portal:** always rendered via `createPortal(…, document.body)` to escape parent overflow clipping
- **`pointer-events: auto`:** always set so nested interactive content (links, buttons) works

### Content

`GameTooltip` has **zero layout opinions** — `content` is `ReactNode`. The companion `TT.*`
export provides composable primitives for building layouts:

```tsx
// Example — fleet card tooltip
<GameTooltip width={280} content={
  <>
    <TT.Header accentColor="#22d3ee" title="Alpha Fleet" badge="BRAWL" />
    <TT.Grid items={[
      { label: 'Ships', value: '4' },
      { label: 'Readiness', value: '87%', accent: '#4ade80' },
    ]} />
    <TT.BadgeRow badges={[
      { text: 'T1', color: '#4ade80', bg: '#4ade8022' },
      { text: 'D2', color: '#f87171', bg: '#f8717122' },
    ]} />
    <TT.Divider />
    <TT.Footer>Click to view fleet details</TT.Footer>
  </>
}>
  <span>Alpha Fleet</span>
</GameTooltip>
```

  ## Dropdown System

  All rich dropdowns flow through a single engine: `<GameDropdown>` in `src/ui/components/GameDropdown.tsx`.

  ### Behavior

  - Portal-rendered via `createPortal(…, document.body)` so menus are not clipped by panel overflow
  - Reuses tooltip depth stacking by reading `TooltipDepthContext`, so dropdowns and tooltips layer cleanly together
  - Searchable option list with `useDeferredValue(search)` to keep filtering responsive
  - Auto-derived group filters from option content (`group` field) for contextual filtering without panel-specific logic
  - Mouse-first interaction model: open from the trigger, inspect options by hover, select by click, dismiss by outside click
  - Viewport-clamped positioning based on trigger geometry, with width anchored to trigger or an explicit menu width
  - Optional split detail pane for dense pickers such as fleet fittings and blueprint selection, so option scanning and option inspection stay in the same popup
  - Trigger height is normalized by size (`compact` vs `default`) so dropdown controls keep a consistent vertical rhythm across panels even when option metadata differs
  - Default option rows are compressed into a denser single-row-biased layout so more items remain visible in the menu at once while keeping tones, badges, and metadata styling
  - Hover selection in the option list is intentionally sticky: moving the cursor through spacing between rows or into the detail pane does not clear the current hovered option; the highlight only changes when another row is actually hovered
  - Inter-row spacing belongs to adjacent option entries rather than to the list container itself, so dense pickers do not create dead hover zones that collapse the active detail preview between rows

  ### Content Model

  `GameDropdown` is a behavioral shell like `GameTooltip`, but for selection workflows. Options are data objects rather than raw JSX:

  ```ts
  interface DropdownOption {
    value: string;
    label: string;
    description?: string;
    meta?: string;
    group?: string;
    tone?: 'cyan' | 'emerald' | 'amber' | 'violet' | 'rose' | 'slate';
    icon?: ReactNode;
    keywords?: string[];
    badges?: Array<{ label: string; color?: string }>;
    disabled?: boolean;
  }
  ```

  Panels can override `renderValue` and `renderOption`, but the default renderer already supports
  colored rows, metadata, badges, and group-aware filtering. Dense pickers can additionally provide
  `renderDetail` to render a right-hand or bottom-mounted inspection pane and `menuHeader` to mount
  custom in-menu controls such as toggle-chip sort and filter bars without rewriting the shell behavior.

  The Star Map route planner now uses that richer path directly for destination selection: sort and filter controls live inside the dropdown as toggle chips, while the dropdown's detail pane renders destination intel such as distance, threat level, station presence, and mining relevance for the currently hovered system. The Fleet panel whole-fleet movement picker now follows the same pattern so both travel-entry surfaces expose comparable in-menu destination sorting, filters, and intel instead of drifting into separate UX rules.

## Focus Routing

Links call `useUiStore.getState().navigate(panel, { entityType, entityId })`. The routing table:

| `entityType` | Target panel | Focus behavior |
|---|---|---|
| `'fleet'` | `'fleet'` | Expand matching fleet card + scroll + 3s pulse |
| `'pilot'` | `'fleet'` | Switch to Pilots tab + highlight pilot row |
| `'ship'` | `'fleet'` | Switch to Ships tab + highlight ship row |
| `'licence'` | `'licences'` | Scroll to the licence and ring it |
| `'resource'` | `'mining'` | Scroll to relevant section |
| `'system'` | `'system'` | (already on system panel) |
| `'anomaly'` | `'system'` | Switch to Anomalies tab |

## State Model

State is managed via **Zustand** with a single `GameState` object. The store lives in
`src/stores/gameStore.ts`; initial values in `src/stores/initialState.ts`.

Actual top-level GameState shape (from `src/types/game.types.ts`):

```ts
interface GameState {
  version: number;
  lastUpdatedAt: number;
  corp: CorpState;
  pilot?: PilotState;    // legacy migration field only
  resources: Record<string, number>;
  notifications: NotificationState;
  tutorial: TutorialState;
  licences?: LicencesHeld;
  systems: {
    mining: MiningState;
    reprocessing: ReprocessingState;
    manufacturing: ManufacturingState;
    market: MarketState;
    fleet: FleetState;
    rewards: RewardsState;
    structures: StructuresState;
    factions: FactionsState;
  };
  unlocks: Record<string, boolean>;
  modifiers: Record<string, number>;
  settings: GameSettings;
  galaxy: GalaxyState;
}
```

Avoid deeply tangled state relationships when possible.

Fleet state now includes fleet commanders, wing commanders, hauling-wing cargo holds, and typed `wings` on each `PlayerFleet`. New-game defaults in `src/stores/initialState.ts` seed a starter fleet, starter ship, HQ, and an initial populated mining wing so the opening state is immediately operational.

`notifications.entries` is the durable player-facing event log. New entries are aggregated centrally from the tick seam in `gameStore.tick()` using `src/game/notifications/notification.logic.ts`, then capped to a rolling history window. `ui/shell/NotificationLayer.tsx` consumes that state to drive the top-bar Inbox drawer and the transient toast layer, and the Inbox dock item opens the full Inbox panel.

The notification UI intentionally stays summary-first. `NotificationCenter.tsx` renders dense shared rows for both the drawer and the Inbox feed, while `InboxPanel.tsx` keeps the full message body and archival metadata in a separate detail pane with its own scroll container. User-facing `Dismiss` controls still map to the save-backed archive model instead of introducing a second delete state.

Notification noise is tuned centrally rather than in UI code. `src/game/notifications/notification.logic.ts` suppresses whole-fleet mining auto-haul arrival updates by checking `miningOriginSystemId`, preserving manually issued fleet-travel arrivals while keeping automation loops from spamming the durable command log.

A new save starts from `createUnfoundedState` with `corp.awaitingFounding` set. `App.tsx` then shows `FoundingScreen` in place of `CommandShell` and does not tick, reconcile or auto-save. The store action `foundCorporation` builds the real starting state for the chosen focus (`src/game/focus/founding.ts`) on top of `createInitialState`. All focus data (starts, faster skills, training plans) is in `src/game/focus/focus.config.ts`; read `corp.focus` to follow it, and never use it to lock anything. `corp.focus` is missing on older saves.

The scripted tutorial was retired in December 2026; new players are guided by Next moves leads (`selectors/leads.ts`, `selectors/growthLeads.ts`, and `selectors/focusLeads.ts` for work that belongs to one focus). A lead's `line` says which focus it belongs to; `selectFocusLeads` orders them. `loadGame` deletes the `tutorial` field from older saves.

`systems.market` now carries a two-sided lightweight economy model instead of a sell-only panel wrapper. Local prices still come from deterministic per-system demand plus live pressure, but manual sells now resolve against the player's current local market and goods bought away from HQ stay at their station (`stationGoods`) until a fleet collects them (`PlayerFleet.freight`) or a paid courier takes them (`shipments`). The save-backed market state still stays intentionally small: base prices, auto-sell posture, lifetime sale totals, lifetime buy spend, goods at stations and courier shipments live in `GameState`, while search filters and browser emphasis remain panel-local presentation state inside `MarketPanel.tsx`. `market.logic.ts` owns the quote math and pressure effects, `stationGoods.ts` owns stored goods and their cost, `freight.logic.ts` owns couriers and fleet pickups and their ticks, `gameStore.ts` owns immediate buy and sell mutations, and the rebuilt `MarketPanel` uses compact collapsible sections rather than a single always-open dense table.

`systems.rewards` now carries the first-pass premium reward model. Commodity rewards still land in `resources` or fleet cargo as before, while premium drops are written into a save-backed inventory list plus a rolling reward-history feed. The shared resolver in `src/game/systems/rewards/rewardEngine.ts` keeps source definitions, RNG resolution, inventory stacking, and discovery tracking out of combat/mining-specific logic so later systems can plug into the same pattern.

## Tick / Simulation Model

### Core Requirement

Idleverse is an idle game, so simulation must be deterministic and stable over time.

Use a central simulation tick.

### Recommended Tick Model

Use a **fixed logical tick** for simulation.

Example:

- simulation tick every 1 second for core economy
- UI can animate more frequently, but simulation should remain logically stable

Alternative:
- run smaller internal ticks if necessary for fine control, but expose a clean top-level tick pipeline

### Tick Flow

Recommended order:

```text
1. determine elapsed time
2. split into simulation steps if needed
3. process passive production
4. process consumption costs
5. process queues/timers
6. process unlock checks
7. process automation decisions
8. process mastery/experience gains
9. process event generation
10. update derived values/selectors
```

### Important Rules

- avoid UI-driven calculations
- avoid side effects hidden in selectors
- keep simulation math centralized
- prefer deterministic formulas over ad hoc mutation scattered throughout components

## System Contract Pattern

Each gameplay system should follow a similar contract.

Example conceptual interface:

```ts
interface GameSystem<TState> {
  id: string;
  initialize(): TState;
  tick(state: GameState, deltaSeconds: number): void;
  getUnlockStatus(state: GameState): boolean;
  getDerivedState?(state: GameState): unknown;
}
```

This does not need to be used literally everywhere, but the architecture should **feel consistent**.

Each system should support:

- initialization
- ticking/updating
- unlock evaluation
- calculation helpers
- selectors for UI consumption

## Resource Model

Resources should be generic and reusable.

Each resource should have metadata such as:

- id
- display name
- category
- rarity
- icon key
- precision / formatting rules

Example:

```ts
interface ResourceDefinition {
  id: string;
  name: string;
  category: string;
  precision?: number;
  isHidden?: boolean;
}
```

Prefer a registry-based model so resources can be referenced by ID.

## Production Model

Production should be formula-driven.

Typical production flow:

```text
base production
× multiplicative bonuses
+ additive bonuses
× global modifiers
− consumption costs
= net output
```

Formulas should be clear and inspectable.

Avoid burying important balance math deep inside UI code.

## Unlock Model

Unlocks should be explicit and data-driven.

Possible unlock conditions:

- resource thresholds
- previous system level
- completed research
- completed milestones
- prestige requirements
- expedition discoveries

Prefer unlock definitions like:

```ts
interface UnlockRequirement {
  type: "resource" | "research" | "systemLevel" | "milestone" | "prestige";
  target: string;
  value: number | string;
}
```

This makes content authoring much easier.

## Upgrades & Research

Upgrades and research should be represented as content definitions plus logic.

Each should generally include:

- id
- display name
- description
- cost
- prerequisites
- effect payload
- repeatable or not
- category/system ownership

Avoid hard-coding unique upgrade logic into random components unless absolutely necessary.

## Mastery Model

Each major system should have long-term mastery progression.

Suggested mastery data:

```ts
interface SystemMasteryState {
  level: number;
  xp: number;
  milestonesClaimed: string[];
  specializationPath?: string;
}
```

Mastery should grant:

- efficiency boosts
- unlocks
- quality-of-life automation
- system specialization

## Automation Model

Automation must be progression-based.

Early game should have limited or no automation.
Later game should unlock automation slots and rules.

Potential automation structures:

```ts
interface AutomationRule {
  id: string;
  systemId: string;
  enabled: boolean;
  condition?: string;
  action: string;
  priority?: number;
}
```

Examples of automations:

- auto-start mining task
- auto-buy upgrade when affordable
- auto-switch resource focus
- auto-assign clones
- auto-run expedition category

Automation should never feel like an afterthought. It is a major progression layer.

## Prestige Model

Prestige should reset selected portions of state while preserving others.

Define clearly what is reset:

- temporary resources
- system progress
- selected unlocks

Define what is preserved:

- prestige currency
- permanent doctrines
- codex entries
- special discoveries
- account-wide bonuses

Prestige should be implemented through explicit reset rules, not one-off mutations.

## Offline Progress Calculation

Offline progress is critical for an idle game.

### Requirements

- saves must store a timestamp
- resume flow should compute elapsed time on save-load and again when the app regains focus after browser throttling or background suspension
- offline gains should be bounded if needed
- automation and queue completion rules should still make sense offline

### Preferred Approach

Use the same simulation logic as live play whenever practical.

Do not write a completely separate economy model for offline progress unless necessary.

Possible approach:

```text
1. load save
2. compute elapsed seconds
3. cap elapsed time if desired
4. process simulation in chunks
5. apply resulting state
6. generate offline summary
```

### Balance Simulations

`npm run sim` plays the game by itself and prints what each path is worth over time. The code is in `src/sim`, the command in `sim/run.mjs`, and results go to `.sim`, which git ignores. `npm run sim -- --help` lists the options.

- **The player.** It checks Next moves every five minutes, day and night, and follows up to six suggestions each time.
- **Same start, same result.** `src/sim/world.ts` takes over the clocks and `Math.random`. Ship and fleet ids are random and decide fights, so without this two runs of the same code ended up to half apart. `--luck 1,2,3` plays the same game with different luck, and `--day 0,3,8` founds the corporation on different days, which changes the contracts on offer and the market events. Luck does not move the Industrialist or the Trader, so judge those by day.
- **Proving a speed-up is safe.** Run with `--name base` before the change, then `--compare base` after. It says "identical" when every value in the save matches at every hour reported.
- **Checkpoints.** `--from 24 --of base --name late` carries on from hour 24 of an earlier run, and gives the same result as playing straight through. Use it to test late-game changes only: a change that matters earlier needs a full run.
- **Skill trees.** `--tree 4` spends skill points in region 4 of the focus's own tree, nearest notable skills first. It never takes a cornerstone. Judge the Mercenary by at least six days (`--day 0,1,3,5,8,12`): single runs jump by 10M to 40M. Without it no skill is taken.
- **Finding slow code.** `--profile` writes a CPU profile next to the results, which Chrome DevTools opens.
- **Tick length.** Keep the default of 10 s. With `--step 60` a run saves about a quarter of the time but moves results after 72 hours: Industrialist +23%, Explorer +5% to +13%, Trader −4%, and the Mercenary's spread between luck values doubles.

Four paths for 72 hours take about 35 s, down from about 170 s. The time went into working out the same things again: paths between systems (`shortestTree`, `jumpCounts`), price leans (`getRoleLean`), market sizes, star charts and running market events. Each is now worked out once and kept. These run in the live game too.

### NPC Trade While Away

NPC trade routes are a pure function of the galaxy seed, base prices and the clock, so they need no replay. Only `galaxy.npcLanes`, the routes the player's trades have cut back, is saved. `tickNpcTrade` moves it on by whole minutes inside `runTick`, so live and offline play share one path. When the offline cap cuts the simulation short, one last call covers the rest of the time away. Its news goes into Activity through `npcNewsEntries`.

Corporations keep a small record each in `galaxy.npcCorps`: size, usual business, contact and history. `tickNpcCorps` runs after `tickNpcTrade` and does its work once per game hour; an absence is split into at most 30 steps, plus the hours past the cap. The cast itself comes from the seed and is never saved.

The first list of every route in the galaxy takes about 0.7 s to build. `useNpcTradeWarmup` builds it in 6 ms slices a few seconds after loading, so the first hourly tick does not stall the map.

### Offline Summary

Player should see:

- resources gained
- completed tasks
- completed research
- unlocked systems
- automation actions taken

## Save / Load Model

Persistence should be versioned from the beginning.

### Save Requirements

- version number
- timestamp
- serialized game state
- future migration support

Example:

```ts
interface SaveFile {
  version: number;
  savedAt: number;
  state: GameState;
}
```

### Save Design Rules

- always support migration paths
- validate loaded data
- fail gracefully on corrupted saves
- prefer explicit defaults over assuming fields exist

### Persistence Targets

Initial MVP:

- LocalStorage or IndexedDB

Future:

- cloud save
- account sync
- server-side profiles

## Balancing Philosophy

Idleverse should feel generous but not trivial.

Balance goals:

- early progression is satisfying and quick
- midgame introduces bottlenecks and choices
- long-term progression becomes about optimization, synergy, and specialization
- there is always a meaningful next milestone

AI should prefer formulas and systems that can be tuned easily from config.

## UI Architecture Guidance

The UI should be built as a modern polished app, but remain separated from simulation.

### Prefer

- reusable panels
- clean page layout
- presentational components fed by selectors
- motion effects isolated from game logic
- clear visual hierarchy

### Avoid

- resource calculations inside React components
- large monolithic page files
- tightly coupling animations with business logic

## Animation Guidelines

Animations should reinforce state.

Examples:

- active production glows softly
- new unlocks animate in
- bottlenecks pulse subtly
- notifications slide and fade cleanly
- major milestones receive stronger animated emphasis

Use Framer Motion for panel transitions and microinteractions where it improves clarity.

## Naming Conventions

AI should use consistent names.

Prefer:

- `MiningSystem`
- `calculateMiningOutput`
- `getMiningDerivedState`
- `miningConfig`
- `researchDefinitions`

Avoid vague names like:

- `doStuff`
- `handleEverything`
- `tempData`
- `miscLogic`

## Code Generation Rules for AI

When generating code for Idleverse, AI should:

1. keep logic modular
2. prefer config-driven content
3. separate simulation from rendering
4. create reusable patterns for future systems
5. include types/interfaces
6. avoid unnecessary abstraction layers
7. keep functions small and understandable
8. make offline and save compatibility easier, not harder

## MVP Architecture Recommendation

The first playable slice should include:

- one global game store
- one tick loop
- one save/load path
- one offline progress path
- 3 to 4 core systems only

Recommended first systems:

- Asteroid Mining
- Energy Grid
- Research Lab
- one prestige/timeline mechanic

This is enough to prove:

- simulation stability
- progression feel
- UI identity
- extensibility

## Final Instruction to AI

When helping with Idleverse, always optimize for:

- long-term extensibility
- clean architecture
- deterministic simulation
- excellent UX
- strong sci-fi identity
- layered progression depth

Do not generate throwaway architecture unless explicitly asked for a prototype.
