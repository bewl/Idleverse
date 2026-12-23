# Idleverse – Core System Blueprints

## Purpose

This document defines the **implemented gameplay systems** of Idleverse.
It is the reference for how each system behaves, what it depends on, and how it integrates with
the rest of the game.

For the forward-looking feature pipeline (upcoming phases), see `Idleverse_DESIGN_PLAN.md`.

---

# System 1 – Asteroid Mining

## Role

The starting system and foundation of the resource economy. Players activate ore belts to
continuously produce raw ore that accumulates in an ore hold, then gets hauled to inventory.

## State

`src/game/systems/mining/`

```ts
MiningState {
  targets: Record<beltId, boolean>     // legacy field — no longer drives mining production
  beltPool: Record<beltId, number>     // remaining ore before depletion
  beltRespawnAt: Record<beltId, ms>    // when a depleted belt respawns
}
```

> Note: `oreHold` has been removed. All ore production flows through fleet `cargoHold` via `fleet.tick.ts` → `oreDeltas` → `tickRunner` step 8. `tickMining()` now only manages belt pool respawn timers.

## Mechanics

- **10 ore belts** across 3 security tiers (Lit space ×4, Dim space ×4, Dark space ×2)
- Richer Lit space belts need the Rich ores licence, Dim space belts Dim space ores and Dark space belts Dark space ores
- **Belt licences**: a belt's licence is checked in `setShipActivity()` before a ship can be assigned to mine it; without the licence the assignment is rejected. The `SystemPanel` now surfaces those locked belts inside the adaptive inspector with a 🔒 disabled button and a `GameTooltip` showing the licence it needs, while unlocked belts expose live assignment status instead of a legacy mining toggle.
- The `SystemPanel` is the operational assignment surface for mining: the main view is now a camera-driven 3D system scene with constrained orbit, pan, zoom, and hover inspection, and selecting a belt routes the player into the inspector detail that can assign a configured mining wing in the current system to that belt, pushing the wing's ships into `activity: 'mining'` with the selected `assignedBeltId`. Asteroid belts render as a projected nebulous ribbon instead of a hard orbit ring so the belt reads as a local dust field while still remaining selectable.
- The `MiningPanel` now groups active operations by mining wing rather than showing a single fleet-level cargo bar, so belt assignments and storage fill are presented in the same wing section. Storage is framed everywhere as a `Storage Target`: either shared fleet storage when no hauling wing exists, a single hauling-wing cargo hold, or a multi-wing hauling network.
- Each belt has a `poolSize` — it depletes as ore is extracted, then respawns
- Ore accumulates in the storage target for the fleet: `fleet.cargoHold` for legacy fleets, or `haulingWing.cargoHold` when a hauling wing exists. The active hold has a capacity derived from assigned hull cargo.
- Auto-haul at 80% cargo fill — see System 7 Fleet Cargo Hold for the full round-trip logic

UI notes: the `FleetPanel` storage module and the Mining HUD tooltip use the same storage-target language so fleets, mining wings, and the top data bar no longer describe the same storage pool using different labels.

## Dependencies

- Licences: Rich ores, Dim space ores, Dark space ores
- Fleet: ships assigned to a belt via `setShipActivity('mining', assignedBeltId)` drive ore production through `fleet.tick.ts`; belt licence enforced at assignment time

---

# System 2 – Reprocessing

## Role

Converts raw ores into refined minerals — the input material for all manufacturing.

## State

`src/game/systems/reprocessing/`

## Mechanics

- Works as a job queue (up to 3 simultaneous jobs)
- Each job processes a batch of ore into minerals over time
- The Dim space `Ionite` branch adds `Fluxite` as a midgame conductive mineral for cruiser reactors and combat electronics
- **Efficiency** grows with the starting bonus and the Industrialist tree
- Auto-reprocessing: per-ore toggle + configurable minimum-keep threshold
- Yield improved by `reprocessing-efficiency` modifier
- Without the Refinery licence the panel names it, with its price and a Buy button

---

# System 3 – Manufacturing

## Role

Converts minerals and intermediate parts into manufactured components, modules, and ships via a recipe queue.

## State

`src/game/systems/manufacturing/`

## Recipes

Current live recipes cover:

- Tier 3 shared components, including the cruiser-support set: Armor Honeycomb, Reactor Lattice, and Targeting Bus
- Craftable ship fittings for every current Standard module definition
- Tier 4 Standard ships from Shuttle through Cruiser and Exhumer
- Advanced components, Advanced ships, and the Outpost Core strategic structure item

## Mechanics

- Recipe queue with up to 5 parallel jobs
- Manufacturing speed grows with the starting bonus and the Industrialist tree
- Ship recipes produce a `ShipInstance` (not a stackable resource)
- Module recipes produce stackable resource inventory, and fitting now consumes module stock while removal or ship recall returns modules to inventory
- Some recipes need a licence, such as Electronics for the Sensor Cluster
- Without the Factory licence the panel names it, with its price and a Buy button

---

# System 4 – Licences

## Role

What a corporation is allowed to do. A licence is bought with marks and works at once. There is no training and no waiting. Licences only open things: ships, ores, recipes, orders, routes, posts and forecasts. Power comes from the skill trees (System 19) and from a fixed set of starting bonuses.

They replaced the corporation's timed skills in December 2026. Pilots still train their own skills, through the Pilots tab.

## State

`GameState.licences`: the number of steps held of each licence. Code in `src/game/licences/`:

| File | What it holds |
|---|---|
| `licences.config.ts` | Every licence, its steps, prices and unlock keys |
| `licences.logic.ts` | `holds`, `meets`, `licencePrice`, `buyLicence`, `licenceUnlocks` |
| `focusLicences.ts` | What each focus starts with, what is 20% cheaper for it, and the order Next moves suggests |
| `corpBase.ts` | The bonuses every corporation has from its first day |
| `hullLicence.ts` | The licence a hull needs |
| `fromSkills.ts` | Turns the skills of an older save into licences |

## Licences

24 licences with 43 steps, 68.7M mk for all of them.

| Licence | Step | Price | Opens |
|---|---|---|---|
| Broker seat | 1 | 5K | Ends the 10% broker fee on every sale |
| Trade routes | 1 | 15K | 1 trade route |
|  | 2 | 300K | 1 more trade route |
|  | 3 | 2M | 1 more trade route |
| Market forecasts | 1 | 20K | Market events 8 hours ahead, by region |
|  | 2 | 250K | Market events 12 hours ahead, by system |
|  | 3 | 1M | Market events 20 hours ahead, by system |
| Corporation intel | 1 | 20K | Size and trade of identified corporations |
|  | 2 | 80K | Their home and reach |
|  | 3 | 300K | When they leave a route and come back |
|  | 4 | 1.2M | Closer estimates, and their routes in uncharted space |
|  | 5 | 5M | Exact numbers, and the next route they open |
| Posts | 1 | 100K | 1 post |
|  | 2 | 500K | 1 more post |
|  | 3 | 2M | 1 more post |
|  | 4 | 6M | 1 more post |
|  | 5 | 15M | 1 more post |
| Factory | 1 | 5K | The factory at HQ |
| Refinery | 1 | 5K | The refinery at HQ |
| Electronics | 1 | 20K | Building Sensor Clusters, Shield Emitters, Reactor Lattices and Targeting Buses |
| Blueprint lab | 1 | 10K | Blueprint research and copies |
|  | 2 | 500K | 1 more lab job at once |
|  | 3 | 3M | 1 more lab job at once |
| Advanced parts | 1 | 1.2M | Building Advanced Hull Plates, Thruster Nodes and Condenser Coils |
|  | 2 | 8M | Building Outpost Cores |
| Rich ores | 1 | 15K | Mining Silisite and Platonite |
| Dim space ores | 1 | 80K | Mining Darkstone and Hematite |
|  | 2 | 500K | Mining Ionite and Voidite |
| Dark space ores | 1 | 2.5M | Mining Brightspar |
|  | 2 | 8M | Mining Anvilstone |
| Frigates | 1 | 5K | Building and deploying Frigates |
|  | 2 | 1.5M | Building and deploying Assault Frigates and Covert Ops |
| Haulers | 1 | 8K | Building and deploying Haulers |
| Mining frigates | 1 | 60K | Building and deploying Mining Frigates |
| Destroyers | 1 | 60K | Building and deploying Destroyers |
|  | 2 | 3M | Building and deploying Command Destroyers |
| Cruisers | 1 | 400K | Building and deploying Cruisers |
| Exhumers | 1 | 6M | Building and deploying Exhumers |
| Patrols | 1 | 5K | Patrols and hunts for pirate leaders |
| Raids | 1 | 10K | Raids on a chosen pirate group |
| Scanning | 1 | 5K | Scanning systems for hidden signals |
| Archives | 1 | 10K | Working archives |
| Ruins | 1 | 15K | Working ruins |

## Mechanics

- Steps are bought in order. The first unheld step is the one for sale.
- Licences of a followed focus cost 20% less. With several focuses each brings its own list. The founding screen and the Ranks tab name them.
- A ship needs its licence both to be built and to be deployed. Ships already flying are never grounded.
- Buying is booked under Licences in the ledger and listed in What happened.
- `state.modifiers` is rebuilt on load as the starting bonuses plus the skill trees.
- An older save gets every licence its skills had already opened, so nothing closes. The skills themselves are dropped.

## Suggestions

`selectors/licences.ts` picks the next licence. Next moves shows it only when it takes at most a quarter of the bank, or half for licences up to 10K. More trade routes or posts are only suggested when the ones held are all in use. The same step is marked "Next on your plan" in the Licences panel.

## Screens

- **Grow, Licences**: every licence under its heading, with what the next step changes and a Buy button.
- **Locked things** show the licence they need, its price and a Buy button in place: recipes, the lab, the hangar, belts, orders, routes, posts, forecasts and corporation intel.
- **HQ, Crew, Licences**: steps held by field, their list price and the cheapest next one.

---

# System 5 – Market

## Role

NPC buy/sell orders for all resources and ships. Provides the primary marks income loop.
Prices are dynamic per system, driven by seeded demand and a live pressure model. The first living-market slice now also supports buying at any visited station market. Bought goods wait at that station until one of the corporation's fleets collects them or a paid courier is hired.

## State

`src/game/systems/market/`

`galaxy.systemPressure: Record<systemId, Record<resourceId, number>>` — live price pressure per system

`galaxy.npcCorps?: Record<corpId, NpcCorpRecord>` — size, contact and history of each NPC corporation (`src/game/systems/corporations/`)

## Mechanics

### Static Prices & Sell Bonuses
- Base NPC buy prices per resource defined in `market.config.ts`
- Auto-sell: per-resource toggle with configurable keep-threshold
- `sell-price-bonus` raises what HQ sales pay
- Lifetime marks tracking per resource
- Lifetime buy spend tracking per resource

### Dynamic Per-System Pricing (Phase 1)

```
localPrice(resource, system) = basePrice × demandMultiplier × systemPressure
```

- **`demandMultiplier`** — seeded [0.5, 2.0] from `galaxySeed + systemId + resourceId`; static per galaxy
- **`systemPressure`** — starts at 1.0; trade buys raise it, trade sells depress it; decays to 1.0 at **5%/hr**
- **Price clamp:** `[base × 0.6, base × 1.4]` — absolute ±40% floor/ceiling
- **`systemDemandVolume`** = `max(5, round(500_000 / basePrice))` — ~500k marks saturates any market

Functions: `getDemandMultiplier`, `getSystemPressure`, `getLocalPrice`, `tickPricePressure`

### Buying Away From HQ

- Search scope is visibility-bounded rather than omniscient: the Market panel searches visited systems with station-backed market access.
- Goods bought at HQ go into the hangar. Goods bought anywhere else stay at that station in `market.stationGoods`, with what they cost, and can be sold there, collected or sent on.
- Purchases use the sliding `marketTradeValue` price, and goods sold from a station get no price bonus, so buying and selling back never earns marks.
- **Fleet pickup** (`PlayerFleet.freight`): a fleet flies to the goods, loads what fits, unloads at HQ or a chosen visited station and repeats until all is moved. It costs nothing; pirates can ambush the laden legs. A fleet that was mining goes back to its belt. An empty fleet sent elsewhere drops the run; a loaded one unloads at the next station it stops at.
- **Courier** (`market.shipments`): an optional paid service to HQ or a chosen visited station. The fee depends on distance and danger, is paid up front and added to the goods' cost. Couriers take flight time and never lose cargo.
- Remote buys raise price pressure in the seller system for the purchased resource, so repeated sourcing from the same market pushes later quotes upward.

Functions: `getPurchaseQuote`, `calculateDeliverySurcharge`, `quoteCourier`, `hireCourier`, `tickCouriers`, `planFreight`, `sendFleetForGoods`, `tickFreight`, `sellGoodsAt`; storage helpers in `stationGoods.ts`

### Trade Routes (Phase 1)

Automated fleet buy/haul/sell loops registered as `TradeRoute` records in `fleet.tradeRoutes`.

```ts
TradeRoute { id, name, fleetId, fromSystemId, toSystemId, resourceId, amountPerRun,
             enabled, inTransit, buyCostForTransit, lastRunProfit, totalRunsCompleted }
```

**Loop:**
1. Fleet idle at `fromSystemId` → buys up to `amountPerRun` at local price, or as much as the bank can pay for, and dispatches to `toSystemId`
2. Fleet arrives at `toSystemId` → sells cargo, records profit, dispatches back
3. Repeat while `enabled`. A change waiting in `nextRun` (good, destination, amount) takes effect as soon as nothing is in transit

**Unlock:** the Trade routes licence; each of its three steps adds a route

Function: `tickTradeRoutes` (called in tick step 8b)

**Store actions:** `createTradeRoute`, `changeTradeRoute`, `deleteTradeRoute`, `toggleTradeRoute`

## UI

- **MarketPanel** — tab bar: "Market Listings" | "Trade Routes"
- **Listings tab** — compact command deck, remote buy browser, sell inventory sections, regional price tape, spread board, and auto-sell watch
- **Buy tab** — goods waiting at stations and couriers under way, then offers by good and region with the price there and the courier fee to HQ
- **Map system card, "Buy & trade" tab** — views Buy, Your goods (sell, send a fleet, hire a courier, choose the destination, and "On the move") and Routes, each with its main button pinned; opened on a view and a good through `TradeEntry`
- **Trade Routes tab** — quota display, route cards (status/profit/run count), create-route form
- **StarMapPanel Intel panel** — "Trade Opportunity" block showing top-3 minerals by buy-here/sell-there ratio (only if ratio > 1.05)
- The Broker seat licence ends the 10% broker fee on every sale

---

# System 6 – Galaxy & Fleet Navigation

## Role

A 400-system procedurally generated galaxy with jump lanes. Player fleets travel between
systems via BFS shortest-path or Dijkstra least-cost routing.

## State

`src/game/galaxy/`, `src/types/galaxy.types.ts`

## Mechanics

- 400 systems procedurally generated from a seed; 3 security tiers (Lit space, Dim space, Dark space)
- Jump lanes form a connected graph; fleets and detached hauling/escort wings now advance across timed warp legs derived from the same warp-duration model used by manual travel
- Fleet `fleetOrder` drives movement; `maxJumpRangeLY` constrains which hops are valid, while each active leg stores departure time plus computed duration so ETA/progress can be rendered consistently in simulation and UI
- Fleet and wing warp timing now composes four live speed sources: corporation `warp-speed`, hull warp bonus, assigned-pilot Navigation skill, and fitted/commander travel bonuses (`warp-tuner-i`, `logistics-command`)
- RoutePlanner in StarMapPanel: calculates and dispatches multi-hop routes
- RoutePlanner destination selection is now navigator-oriented instead of a flat system list: the destination picker supports sort modes such as nearest-first, alphabetical, security-tier, belt-rich, and hostile-first ordering, plus filters for security tier, threat profile, visited-only, direct-reachable, stations, asteroid belts, and same-region routing. The dropdown also exposes a hover-detail intel pane so players can inspect distance, security, threat count, belts, station presence, and travel posture before selecting a target.
- StarMapPanel now persists route-planner context across panel navigation, including the selected fleet, route endpoints, and route filter. When the map remounts, it reconstructs the visible route overlay from the fleet's live `fleetOrder` so in-transit fleets still show their travel path and animated position.
- While the Route tab is open, clicking a system directly on the map now sets the route destination in-place instead of kicking the user back to Intel view
- Changing the route origin, destination, or route filter clears the currently rendered route preview so the map never shows a stale path after planner inputs change
- Fleet-group dispatch now recalculates effective jump range from the fleet's live hull mix before issuing an order and refreshes stale cached range values, so saved fleets cannot silently fail valid routes because of outdated `maxJumpRangeLY` data
- StarMapPanel right panel: Intel tab (system info, threats) | Route tab (route planning)
- FleetPanel navigation now surfaces the selected route posture's consequence inline (`Direct`, `Safest`, `Avoid Dark`, `Lit only`) so movement policy reads as a tradeoff between speed and exposure instead of a hidden dropdown value
- FleetPanel whole-fleet movement now uses the same richer destination-selection model as the Star Map route planner. The destination picker keeps nearest-first, alphabetical, security-tier, belt-rich, and hostile-first ordering plus security, threat, visited-only, direct-reachable, station, belt, and same-region filters inside the dropdown itself as toggle chips. Hovering a destination in the dropdown detail pane exposes travel distance, security, threat count, belts, and station presence before issuing a move order.
- StarMap route summaries now estimate total travel time, average hop time, and route exposure from the solved hop sequence so players can compare fast-vs-safe posture before dispatching a fleet; when a fleet is bound as the route origin, the estimate uses that fleet's live warp profile instead of a generic hull-only assumption
- Route summaries now surface inline dispatch acceptance/failure messaging so route-planning clicks resolve into a visible fleet-order state instead of a silent no-op when a move is rejected
- FleetPanel now exposes in-transit destination, next jump, current-leg progress, and aggregate ETA for whole-fleet movement, while dispatched hauling wings surface convoy ETA based on their detached ship orders
- StarMapPanel defaults to rendering a name label for every visible system, including unvisited systems, so the galaxy canvas matches route-planning dropdown intel. A Display filter can hide labels for a cleaner view, and the canvas now reintroduces zoom-adaptive decluttering at wide zoom levels so non-critical labels thin out before they become unreadable. Highlighted systems (selected/current/hovered/route) still receive stronger alpha and optional secondary security/star-type text.
- StarMapPanel hover detail is now rendered as a React overlay anchored to the projected star position instead of a canvas text box. Hover cards can show richer system intel such as fleets present, body counts, active threats, trade spreads, and route-hop context while the canvas remains responsible only for hit-testing and highlight rings.
- StarMapPanel right rail now gives more room to route planning and system inspection: the rail is wider, the current-location summary is condensed into a compact header strip, and route controls use larger task-oriented controls with a more legible route-summary card.

---

# System 7 – Fleet Management

## Role

The player's ships, pilots, and named fleets. All fleet operations (mining assignment, hauling,
combat) flow through this system. The player acts as a **CEO director** — no personal location.
All ore production and hauling runs through fleet storage → HQ. That storage is either `fleet.cargoHold` or a hauling wing's `cargoHold`.

## State

`src/game/systems/fleet/`

## Key Types

```ts
ShipInstance {
  activity: 'idle' | 'mining' | 'hauling' | 'transport'
  role: 'tank' | 'dps' | 'support' | 'scout' | 'unassigned'
  hullDamage: number   // 0–100%; >80% = offline
  assignedPilotId, fleetId, fittedModules, systemId, ...
}

PlayerFleet {
  shipIds, currentSystemId, fleetOrder, doctrine, combatOrder, isScanning
  cargoHold: Record<string, number>   // legacy ore hold for non-wing fleets
  miningOriginSystemId?: string       // set during haul trip; used to route return + restore mining
  hqOffloadStartedAt?: number | null  // set while HQ unloading is in progress for whole-fleet auto-haul
  // cargoCapacity computed via computeFleetCargoCapacity(fleet, ships)
}
```

## UI Notes

- `ShipCard` now surfaces a `Hull Identity` block with the hull description, warp bonus, slot layout, and a compact summary of currently fitted bonus directions (mining, combat, cargo, scan, warp) so players can read hull tradeoffs before optimizing deeper fitting behavior
- `FleetPanel` expanded fleet cards now use a command-deck layout instead of a single undifferentiated control slab. Each fleet opens into a command overview header plus distinct section cards for logistics, current activity, wings, commander/doctrine, combat response, navigation, and fleet assembly so movement, combat, and staffing actions read as separate operational areas.
- Fleet wings inside `FleetPanel` now use a master-detail operations surface instead of nested expandable dashboards. The wing network section itself is collapsible and defaults closed, exposing only a compact network summary until the player chooses to expand it, and the entire section header acts as the expand/collapse target instead of a small toggle button. Once open, the left side becomes a compact wing list with whole-row selection, readiness, posture, transit, and commander context, while the right side becomes a dedicated detail pane for the currently selected wing's profile, command/escort control, live activity, and roster assignment. Wing selection is persisted in Fleet panel UI state so returning to the panel restores the inspected wing, and focused wing navigation routes into that same detail pane rather than relying on row-level expansion.
- Fleet deletion is surfaced as a visible header action in `FleetPanel` rather than a hidden footer-only control. Choosing it opens an inline review block that explains deletion semantics (the fleet shell is removed, ships remain in-system as idle standalone hulls), warns when staffed wings and their assigned ships will be dissolved, and blocks the confirmation path while hauling wings are still dispatched.
- Independent hull assignment in `FleetPanel` now uses a click-open flyout menu instead of a tooltip-style popout or implicit fleet creation. Clicking an unassigned hull opens a first-level fleet menu, and moving onto a fleet row opens a second-level wing flyout so the player can choose a reserve join or a specific wing assignment without showing the menu on plain hover. The flyout is viewport-aware: long fleet or wing lists scroll internally and the second-level menu clamps upward when needed so the control never falls off the bottom of the screen.

## Corporation Identity

The corporation state lives in `GameState.corp: CorpState { name, foundedAt }`.
The deprecated `state.pilot` field is migration-only and no longer written to.

## Corporal HQ

`GameState.systems.factions.homeStationId / homeStationSystemId` tracks the designated HQ.
Starter saves seed `station-home` as an already-registered HQ. Additional stations must be docked and registered through `registerWithStation(stationId)` before `setHomeStation(stationId, systemId)` can promote them to active HQ.
Player-built outposts now occupy the same HQ slot: consuming one manufactured `pos-core` via `deployPOS(systemId)` anchors a player outpost in that system, records it in `factions.outposts`, and promotes it to the active HQ immediately.
The active HQ station also grants one faction-specific passive bonus:

- Authority HQ: +10% manufacturing speed
- Veldris HQ: +15% mining yield in Veldris-controlled systems
- Longroad HQ: +10% market sell price
- Cartel HQ: +20% combat loot quality

Player outposts currently provide the infrastructure baseline without a faction passive bonus. They act as a neutral full-access HQ for manufacturing and reprocessing gating, and their level/storage hooks establish the upgrade path for the remaining FC-4 POS work.

## Fleet Cargo Hold

Each `PlayerFleet` has a legacy `cargoHold: Record<string, number>` for non-wing mining. Fleets that define a hauling wing instead store mined ore in `FleetWing.cargoHold` on that hauling wing. `computeFleetCargoCapacity(fleet, ships)` still sums total fleet capacity, while `getWingCargoCapacity(wing, ships)` computes hauling-wing capacity.

**Auto-haul trigger**: Every tick, the auto-haul block chooses one of two paths:

- **Hauling wing present**: when the hauling wing cargo reaches ≥90% of hauling-wing capacity and the wing is not already dispatched, only the hauling wing and its optional escort wing are sent to HQ.
- **Escort-aware route policy**: unescorted hauling wings now prefer the safest available route to HQ and only fall back to more direct routes when needed. Hauling wings with an active escort wing prefer direct routing first and fall back to safer paths if no direct route exists.
- **No hauling wing present**: when the fleet cargo reaches ≥80% capacity and no active movement order exists, the original whole-fleet auto-haul path fires.

- **Fleet already at HQ with no active haul return** (`currentSystemId === homeSystemId` and `miningOriginSystemId` is unset): ore is dumped inline immediately into `state.resources`. No haul trip is dispatched and no `Cargo Transfer` phase is started. This keeps stationary HQ miners from pointlessly entering the transfer loop.
- **Fleet away from HQ**: `fleet.miningOriginSystemId` is set to `fleet.currentSystemId`, and a haul route to HQ is dispatched via `issueFleetGroupOrder`.

**HQ cargo transfer on arrival**: When a whole fleet arrives at the HQ system carrying ore after a haul trip (indicated by `miningOriginSystemId` being set), or when a detached hauling wing arrives at HQ, unloading now starts a timed `Cargo Transfer` window instead of resolving instantly. The trip remains parked at HQ while cargo drains continuously into `state.resources` across the transfer window, then the return leg can begin only once the transfer completes. Transfer speed is now progression-aware: corporation Industrial training, Logistics Command bonuses, and better hauling hulls all reduce HQ dwell time.

**Return to origin**: After offloading completes, either the whole fleet or the dispatched hauling wing group is automatically sent back to its origin.

**Mining restored**: When the return trip completes, ships only resume `'mining'` if their `assignedBeltId` exists in the system they actually returned to. If an older save leaves a whole fleet stranded at HQ with remote belt assignments, the tick loop now idles those ships and only reissues the return leg from authoritative state (`miningOriginSystemId`, or the fleet's most recent arrival into HQ) instead of guessing from reused belt template IDs.

**Manual haul**: FleetPanel expanded card shows a fill bar and a "Haul to HQ" button. For whole fleets without hauling wings, this now uses the same `miningOriginSystemId` round-trip stamp as auto-haul so the fleet dumps at HQ and returns to its mining system correctly.

## Mechanics

- Ships have activity assignments and combat roles
- Named fleets group ships for travel and combat orders
- **Fleet Doctrines** (Balanced, Brawl, Sniper, Shield Wall, Stealth Raid) adjust combat multipliers
- Hull damage accumulates in combat; passive idle repair at ~1.5% hull integrity/min
- Instant repair costs 1× Hull Plate resource
- Ships with `activity: 'hauling'` reduce the mining haul interval
- Pilot morale tracked; morale affects combat effectiveness + training speed
- The Recruitment Office no longer relies only on manual contract posting. Progression milestones can now auto-post targeted contracts, with offers biased toward the live bottleneck: first-sale expansion, storage-pressure hauling support, combat-ready patrol staffing, or exploration staffing after scanning unlocks
- These one-time milestone contracts are tracked in fleet state so they only trigger once per save. Offers carry source metadata and an in-UI rationale so the player can see why a pilot is being recommended now instead of seeing recruitment as a disconnected generic shop

---

# System 8 – Fleet Combat

## Role

Fleets earn marks bounties and resource loot by engaging NPC pirate groups. Resolution is automatic.
Combat now also feeds the first-pass premium reward layer: victories can generate chase-item drops that bypass fleet cargo and land directly in the save-backed reward inventory.

## State

`src/game/systems/combat/`, `src/types/combat.types.ts`

## NPC Groups

- Spawned deterministically per system from `seed + systemId`
- Dim space: 1–3 groups, strength 25–160; Dark space: 2–5 groups, strength 120–500
- Respawn timer: 45 minutes to 2 hours after destruction

## Combat Resolution

```
powerRatio = fleetCombatRating / npcGroup.strength
variance   = seededRandom × 0.4 − 0.2         (±20%, reduced by scout ships)
adjusted   = powerRatio × (1 + variance) × doctrineMultipliers

VICTORY (adjusted ≥ 1.0):
  loot        = rollLootTable(npcGroup.lootTable)
  bounty      = npcGroup.bounty
  fleetDamage = 5%  + 15%  × (1 − adjusted)

DEFEAT (adjusted < 1.0):
  no loot, no bounty
  fleetDamage = 20% + 30% × (1 − adjusted)
```

## Reward Integration

- Resource loot still resolves from the NPC group's `lootTable` and is deposited into `state.resources`.
- Premium drops now resolve through `src/game/systems/rewards/rewardEngine.ts` using a source ID stamped on generated NPC groups.
- The first implemented reward sources are faction-and-security-specific combat pools for Cartel and Veldris pirate groups in Dim space and Dark space.
- Premium drops are written into `GameState.systems.rewards.inventory` instead of fleet cargo so rare hits are not blocked behind hauling logistics.
- Every combat reward grant also writes a capped history row to `GameState.systems.rewards.history`, including source, credits earned, resource rewards, and premium item rewards.
- Existing loot multipliers still scale normal resource loot directly. Premium item-drop chance scales separately and more conservatively so doctrine/HQ bonuses do not double-amplify chase rewards.

## First-Pass Premium Combat Drops

- `Cartel Signal Fragment` — stackable uncommon collectible from Cartel combat pools.
- `Ghost Signal Array` — epic prototype module drop from Cartel elites.
- `Veldris Blood Seal` — stackable uncommon collectible from Veldris combat pools.
- `Marauder Overdrive Injector` — epic prototype module drop from Veldris elites.
- `Encrypted Doctrine Shard` — rare research collectible shared by the first combat pools.

## Orders

- **Patrol** — fleet engages the strongest group it beats by 15%, regroups for 10 minutes, then moves on by itself to the next charted fight within 5 jumps of where it was sent (`tickRoaming`; requires Ship Handling II)
- **Raid** — single engagement with a specific NPC group (requires Combat Drill I)

## Combat Log

Last 50 engagements tracked in `combat.log` with outcome, bounty, and damage taken.

---

# System 9 – Factions

## Role

Four galactic factions with reputation tracking, docking rules, and the first HQ registration consequences. Broader standing consequences still expand in Phase 5.

## Factions

| ID | Name | Territory |
|---|---|---|
| `concordat` | The Authority | Lit space core systems |
| `veldris` | Veldris Corporation | Lit space industrial systems |
| `free-covenant` | Free Longroad | Dim space border systems |
| `null-syndicate` | Null Cartel | Dark space deep space |

## Current State

Reputation (`standing`) is tracked per faction and already affects two live station behaviors:

- docking access through `minRepToDock`
- HQ registration through station-specific `registrationRepRequired`

Stations also expose deterministic registration credit costs. The broader consequence layer (station services, hostile patrols, mission boards) remains designed but not yet active.
The active HQ faction bonus is already live and feeds manufacturing, mining, market, or combat depending on the registered HQ station's faction.

---

# System 10 – Pilots

## Role

Individual crew members assigned to ships. Each pilot has skills, morale, a training focus,
and specialisations that affect their ship's combat/mining/hauling effectiveness.

## Mechanics

- Pilots are generated with seeded names, stats, and skill levels
- Assigned to ships via FleetPanel → Ships tab
- Pilot skills trained individually on a per-pilot queue
- Training focus (`mining`, `combat`, `hauling`, `exploration`, `balanced`) guides auto-training
- Morale: 0–100%, affected by combat outcomes and pilot events
- `getPilotCombatBonus()`, `getPilotMiningBonus()`, `getPilotHaulingBonus()` compute effectiveness

---

# System 11 – Blueprint Research & Advanced Manufacturing

## Role

Converts NPC combat loot (research cores) + Science skill + time into Advanced blueprints. Advanced ships
and components are 40–60% stronger and represent the mid-game manufacturing plateau.
The research loop closes the combat → manufacturing → combat cycle.

## State

`src/game/systems/manufacturing/` (extended)

```ts
ManufacturingState {
  // existing fields ...
  blueprints:   Blueprint[]
  researchJobs: ResearchJob[]
  copyJobs:     CopyJob[]
}

Blueprint {
  id: string
  itemId: string            // links to manufacturing recipe
  tier: 1 | 2
  type: 'original' | 'copy'
  researchLevel: number     // 0–10 (originals only); level 5 unlocks T2 BPO
  copiesRemaining: number | null  // null = unlimited (originals)
  isLocked: boolean         // true while being researched or copied
}

ResearchJob {
  id: string              // unique job id
  blueprintId: string     // which BPO is being researched
  progress: number        // seconds accumulated
  totalTime: number       // computed by getResearchTimeForLevel(currentLevel)
}

CopyJob {
  id: string
  sourceBlueprintId: string
  runs: number            // BPC run count chosen at copy time
  progress: number
  totalTime: number
}
```

## Mechanics

### Blueprint Library
All players start with 12 Standard BPOs (one per Standard recipe) at `researchLevel 0`.

### Research Queue
- Default 3 concurrent slots; +1 at Science L3; +1 at Science L5 (max 5)
- Each level consumes 1 research core of the matching type and takes `300 × 1.5^currentLevel` seconds
- Progress rate: `1 unit/s × researchSpeedMultiplier`; speed from the `blueprint-research-speed` modifier
- At `researchLevel 5` on a Standard BPO → corresponding Advanced BPO automatically unlocked
- BPO is `isLocked = true` while being researched or copied

### Copy System
- Select a BPO + number of runs (1–10); occupies one research slot
- Copy time: `150 × runs` seconds
- On completion: BPO unlocked; new BPC added to `blueprints` with `copiesRemaining = runs`
- BPC consumed one-per-job on manufacturing completion (decrements `copiesRemaining`; removed at 0)

### Advanced Manufacturing
- Advanced recipes require Advanced blueprint copies + shiftglass/greenglass + Standard components
- Queuing an Advanced job via `queueManufacturingWithBpc` validates the BPC and deducts resources
- Advanced jobs show blueprintId in the job card; amber color theme in UI

## Dependencies

- Licences: Blueprint lab (research, and one more job per step), Advanced parts
- Resources: research cores (research cost), shiftglass + greenglass (Advanced material inputs)
- Combat: NPC loot tables (research core source)

## Key Functions (`manufacturing.logic.ts`)

| Function | Description |
|---|---|
| `getResearchSpeedMultiplier(state)` | Returns `1 + blueprint-research-speed` modifier sum |
| `getMaxResearchSlots(state)` | Lab jobs at once: the steps held of the Blueprint lab licence, plus the Industrialist tree |
| `getResearchTimeForLevel(level)` | Returns `round(300 × 1.5^level)` |
| `getCopyTime(runs)` | Returns `round(150 × runs)` |
| `tickResearch(state, delta)` | Advances all research/copy jobs; handles completions |

## Store Actions (`gameStore.ts`)

| Action | Description |
|---|---|
| `queueManufacturingWithBpc(recipeId, qty, blueprintId)` | Advanced manufacturing job with BPC validation |
| `researchBlueprint(blueprintId)` | Start research on a BPO (deducts research core, checks slots) |
| `cancelResearchJob(jobId)` | Cancel active research; unlock BPO; no research core refund |
| `copyBlueprint(blueprintId, runs)` | Start copying; checks slots; locks BPO |
| `cancelCopyJob(jobId)` | Cancel copy; unlock source BPO |

## UI

**ManufacturingPanel** — two tabs:
- **Jobs tab** — active + queued jobs; Advanced blueprint copies info rows; Advanced amber color accent
- **Blueprints tab** — research slot counter, active research/copy job cards (violet/green progress), BPO/BPC library with research level pips, Improve/Copy/Queue buttons

---

# System 12 — Exploration & Anomaly Scanning

**Phase:** 4 (Shipped July 2025)

## Purpose

Give unexplored systems a sense of genuine mystery. Fleets equipped with sensor modules can scan down hidden anomalies that yield unique rewards — bonus ore, research cores, relics, and wormhole connections that temporarily reshape the galaxy.

## Anomaly Types

| Type | signatureRadius | Reward |
|---|---|---|
| `ore-pocket` | 40–80 | About 15 minutes of a belt's base output, in an ore from the system's security tier |
| `data-site` | 15–40 | Needs Hacking. Electronic and Mechanical research cores, more per Hacking level and in riskier space |
| `relic-site` | 10–30 | Needs Archaeology. Starship and Mechanical research cores plus salvage marks |
| `combat-site` | 50–90 | Guardians (`siteGuardian`) fought only by a fleet that beats them by the patrol margin; a win pays the bounty and research cores |
| `wormhole` | 5–20 | Jumped by order (`jumpWormhole`): the fleet goes straight to the far side, which gets charted; 300 mass per ship |

Scanning fleets work every site they can on their own (`tickSiteWork` in `sites.logic.ts`). The manual buttons on the System map run the same `workSite`. A fleet that has worked out its system flies on to the next one with fresh signals within 3 jumps of where it was sent, never into riskier space (`tickRoaming`).

## Scan Formula

```
percentPerSecond = fleetScanStrength × anomaly.signatureRadius / 1000
fleetScanStrength = Σ ships × hull.baseSensorStrength × (1 + scanStrengthModules × Module Tuning) × (1 + scan-speed + sensor-strength + scan-strength)
```

- `scan-speed`, `sensor-strength` and `scan-strength` modifiers add up: the starting bonus, the Explorer tree and each pilot's own skills
- `scan-strength` from modules: `cargo-scanner-i` (+10% of the hull's strength), `scan-pinpointing-i` (+20%)
- Anomaly revealed when `scanProgress >= 100`
- A smaller signature takes longer: wormholes and ruins are the slowest, hideouts and ore pockets the fastest

## Scan Feedback

- `selectScans` (`selectors/scans.ts`) gives each system being scanned its signals left, time left and progress. It feeds the Scanning lines under Running and the violet ring with a percentage on the galaxy map.
- `scanOdds` gives the chance of a workable site, the average research cores, the average worth at HQ prices and the scan time, shown wherever a scan is offered.
- `tickSurveyReports` (`survey.logic.ts`) writes one `SurveyReport` when a scanning fleet's system is scanned out, empty or not. Each becomes one notice, such as "Firstlamp: 1 archive". The last 20 are listed in HQ.

## Anomaly Generation

A system's signals are rolled when a scanning fleet ticks there in a new signal cycle (`refreshSignals`):

- Seed: `FNV(systemId) XOR cycle` where `cycle = Math.floor(nowMs / (SIGNAL_CYCLE_HOURS × 3_600_000))`, 6 hours a cycle; `galaxy.signalCycles` records each system's last roll
- Revealed sites not yet worked, and open wormholes, carry over into the next cycle
- Pools and count ranges vary by security tier:
  - Lit space: 0–2, bias ore-pocket/data-site
  - Dim space: 1–3, bias combat-site/relic-site
  - Dark space: 2–4, bias wormhole/combat-site

## Licences

Scanning opens scans, Archives and Ruins open the work on those sites.

## Advanced Hulls Added

| Hull | baseSensorStrength | Role |
|---|---|---|
| `assault-frigate` | 8 | Advanced combat frigate |
| `covert-ops` | 15 | Best scanner; exploration specialist |
| `command-destroyer` | 7 | Advanced fleet command destroyer |

## State Shape

```ts
// GalaxyState
anomalies: Record<string, Anomaly[]>   // systemId → daily anomaly pool

// FleetState
discoveries: DiscoveryEntry[]          // last 50 discovery events

// PlayerFleet
isScanning: boolean                    // scanning mode toggle
```

## Tick Integration

Step 8c in `tickRunner.ts` (gated by `unlocks['system-exploration']`):
1. Iterates scanning fleets
2. Lazily generates anomalies for each fleet's current system
3. Advances `scanProgress` per anomaly
4. Emits `DiscoveryEntry` on revelation
5. Merges results back into `state.galaxy.anomalies` and `state.systems.fleet.discoveries`

## Files

- `src/game/galaxy/anomaly.gen.ts` — deterministic generation
- `src/game/systems/fleet/exploration.logic.ts` — tick logic + scan strength helper
- `src/stores/gameStore.ts` — `setFleetScanning`, `lootSite`, `activateOrePocket`
- `src/ui/panels/SystemPanel.tsx` — Anomalies tab with scan progress bars & action buttons
- `src/ui/panels/OverviewPanel.tsx` — `DiscoveriesCard` feed

---

# System 13 — Navigation, Tooltip & UI Framework

## Role

Horizontal UI infrastructure layer providing content-aware navigation, composable nested
tolltips, and a consistent visual language of glows, entity tags, and data-rich panel layouts
across all 9 game panels.

## Components

- `src/ui/scene/system/SystemView.tsx` is the System scale: header, "In this system" list, cards and zoom buttons around the chart. `useSystemChart.ts` gathers what the chart shows from the selectors in `systemLanes.ts`, `system.ts` and `convoys.ts`.
- `src/ui/scene/system/SystemChart.tsx` is the canvas and its controls. `chartModel.ts` lays the system out, `chartCamera.ts` projects it and `chartPaint.ts` draws it and returns the clickable places. While the camera is between the maps, `zoomLink.ts` keeps this canvas and the galaxy canvas on matching cameras, and only one of them takes input.
- Fleets in transit move along the lane to or from the neighbour they are flying towards, at the position the simulation gives them.
- NPC convoys travel the same lanes at their real positions.

### `useUiStore` — UI State Store

`src/stores/uiStore.ts`

```ts
interface UiStore {
  activePanel: PanelId;          // which panel is visible
  focusTarget: FocusTarget | null; // entity to highlight after navigation
  devTimeScale: number;          // DEV only — tick speed multiplier

  navigate(panelId: PanelId, focus?: FocusTarget): void;
  clearFocus(): void;
  setDevTimeScale(scale: number): void;
}

type PanelId = 'overview' | 'licences' | 'fleet' | 'starmap' | 'system'
             | 'mining' | 'manufacturing' | 'reprocessing' | 'market';

type EntityType = 'fleet' | 'pilot' | 'ship' | 'licence' | 'resource' | 'system' | 'anomaly';

type FocusTarget = { entityType: EntityType; entityId: string };
```

Held in its own Zustand store (separate from `gameStore`) so that navigation calls from inside
portal-rendered tooltips work without being in the React component tree.

### `<GameTooltip>` — Behavioral Shell

`src/ui/components/GameTooltip.tsx`

Props: `content: ReactNode`, `pinnable?: boolean`, `delay?: number`, `width?: number | 'auto'`

- Uses `TooltipDepthContext` (React Context) to track nesting depth
- z-index formula: `9998 + depth × 4` (supports tooltips inside tooltips)
- 80ms hover delay with **smart close**: fires only after mouse leaves both trigger AND tooltip body
- Optional `pinnable`: click-to-pin, ESC or second click to close
- Viewport-clamped position via `getBoundingClientRect()`
- Renders via `createPortal(…, document.body)`
- **Zero layout opinions** — content is 100% caller-defined

### `TT.*` — Composable Tooltip Primitives

Named export from the same file as `GameTooltip`. Stateless presentational building blocks
for assembling rich tooltip layouts. All accept `ReactNode` children.

| Primitive | Purpose |
|---|---|
| `TT.Header` | Accent-colored header bar with icon, title, subtitle, badge slots |
| `TT.Section` | Labeled section with optional right-side adornment |
| `TT.Grid` | 2–4-column key/value data grid |
| `TT.Row` | Single label/value row with optional accent color |
| `TT.Divider` | Thin separator with optional centered label |
| `TT.ProgressBar` | Labeled inline mini progress bar |
| `TT.BadgeRow` | Horizontal row of colored status badges |
| `TT.Footer` | Muted hint/tip text section |
| `TT.Spacer` | Fixed vertical gap |

Design principle: primitives compose freely. A fleet tooltip uses `TT.Header` + `TT.Grid` +
`TT.BadgeRow` — no structure is imposed.

### `<GameDropdown>` — Behavioral Selection Shell

`src/ui/components/GameDropdown.tsx`

Props include: `value`, `options`, `onChange`, `placeholder`, plus search/filter/layout controls such as
`searchable`, `filterable`, `menuWidth`, `size`, `renderValue`, `renderOption`, and `renderDetail`.

- Portal-rendered dropdown popup with viewport clamping; avoids clipping in narrow panels and scroll containers
- Shares popup depth behavior with tooltips via `TooltipDepthContext`
- Option model supports `description`, `meta`, `group`, `tone`, `keywords`, and badge chips for rich rows
- Search input and group-filter chips are derived from the option content instead of being reimplemented per panel
- Optional split detail pane supports high-information selectors without reverting to bespoke modal pickers
- Mouse-first interactions: open from the trigger, inspect by hover, select by click, dismiss by outside click
- Initial adopters: `StarMapPanel` route planner, `MarketPanel` trade-route creation form, `FleetPanel` navigation + wing/fitting controls, `ManufacturingPanel` Advanced blueprint picker, `ReprocessingPanel` ore selector, `DevPanel` galaxy utilities

### Overview Progression Shell + `<SystemUnlockCard>`

`src/ui/panels/OverviewPanel.tsx`, `src/ui/components/SystemUnlockCard.tsx`

- `OverviewPanel` now uses an explicit in-panel tab strip between `Operations` and `Guidance` so the default surface stays focused on command triage while heavier progression coaching lives one click away in the same route
- `OpeningOperationsCard` gives the first-hour loop a live checkpoint briefing: extraction status, storage / haul pressure, first-sale guidance, and the first-branch prompt are all derived from current game state instead of hard-coded tutorial copy
- `ProgressPromptStrip` adds dismissible milestone callouts for the current opening state, including first-haul-in-progress, first-haul-complete, first-sale-ready, and first-branch prompts. These are UI-state persisted so players can clear guidance that is already understood without mutating game state.
- The same prompt strip now advertises milestone recruitment contracts when the game auto-posts targeted specialists, routing the player directly to the Fleet operations recruitment office.
- The same Overview surface now lists the nearest early system unlocks (Manufacturing, Market, Reprocessing, Exploration) with chain-aware ETAs that include missing prerequisite skills rather than only the final skill's direct training time
- `AdvisoryLanesCard` ranks the best near-term specialization directions for the current save instead of treating all five paths as equally urgent. This is intentionally advisory only: it recommends a best-fit lane and one strong alternative without hard-locking the player into a branch.
- `ProgressionShellCard` surfaces current opportunities plus explicit specialist and hybrid system chains so early-game players can see multiple valid next moves
- `ProgressPathGrid` renders five parallel tracks — Mining, Industry, Trade, Combat, Exploration — each with current status, next unlock target, ETA, payoff, and synergy text
- The `Operations` subview keeps only urgent or current-state cards such as alerts, active training, resource income, fleet/manufacturing summaries, and optional collapsed activity feeds so the player is not forced to parse strategic planning content during routine play
- The `Guidance` subview groups opening checkpoints, advisory lanes, and long-form progression framing into a dedicated planning mode without adding a new top-level sidebar destination
- `<SystemUnlockCard>` provides a shared locked-system preview for early branch panels (`ManufacturingPanel`, `ReprocessingPanel`, `MarketPanel`) with requirement, ETA, payoff explanation, and a Skills-panel CTA. Its ETA helper is prerequisite-aware, so chained unlocks no longer under-report time by ignoring missing precursor skills.
- The intent is onboarding clarity without forcing a single tutorial path; focused specialisation and jack-of-all-trades play are both surfaced as legitimate strategies

### Shared Progression Advisor

`src/game/progression/specializationAdvisor.ts`

- Centralizes prerequisite-aware training ETA calculation for UI progression surfaces
- Ranks the five early specialization lanes (Mining, Industry, Trade, Combat, Exploration) from current game state
- Uses current inventory, fleet activity, unlock state, and first-sale/first-branch context to generate advisory ordering plus lane rationale
- Exists specifically to keep `OverviewPanel`, `SkillsPanel`, and locked-system previews aligned on what the game thinks the best near-term branch actually is

### Recruitment Milestone Advisor

`src/game/progression/recruitmentAdvisor.ts`

- Detects staffing-relevant progression beats by comparing the previous and next game state during the tick loop
- Current triggers: first completed sale, active storage pressure, Ship Handling II patrol readiness, and exploration unlock
- Produces targeted recruitment directives consumed by `gameStore.tick`, which prepends milestone offers into the Fleet recruitment office without overwriting existing contracts
- Keeps staffing pivots tied to actual game progression instead of a static manual refresh button

### UI History + Breadcrumbs

`src/stores/uiStore.ts`, `src/ui/layouts/GameLayout.tsx`

- The UI layer now keeps a bounded back stack of navigation entries rather than only the current panel ID
- Each history entry stores panel ID, focus target, and a snapshot of the panel's current UI state (tab, selection, expanded row, viewed system, and similar high-value context)
- `GameLayout` renders a compact breadcrumb row plus a Back button immediately under the data bar
- Breadcrumb restoration is context-aware: returning to Skills, Fleet, Market, System, Manufacturing, or Star Map restores the tab/selection state that was active when the user left that page
- This history is intentionally UI-only and session-scoped; it does not write into save data or alter simulation state

### Focus Handling in Panels

When `focusTarget` is set after navigation, the target panel should:
1. Read `useUiStore(s => s.focusTarget)` on mount + on change
2. Find the matching entity card, expand it if collapsed
3. Scroll it into view (`scrollIntoView({ behavior: 'smooth' })`)
4. Apply `.focus-pulse` class for ~3s (CSS keyframe: 3-cycle cyan glow then fade)
5. Call `useUiStore.getState().clearFocus()` after consuming

## CSS Utilities Added

`src/index.css`

| Class | Effect |
|---|---|
| `.glow-cyan` | `box-shadow: 0 0 10px rgba(34,211,238,0.18), 0 0 20px rgba(34,211,238,0.08)` |
| `.glow-amber` | Same pattern, amber RGB |
| `.glow-violet` | Same pattern, violet RGB |
| `.glow-emerald` | Same pattern, emerald RGB |
| `.glow-rose` | Same pattern, rose RGB |
| `.entity-tag` | Base chip style: `rounded-sm px-1.5 py-0.5 text-[9px] font-mono uppercase tracking-wide border cursor-pointer transition-colors` |
| `.focus-pulse` | Keyframe: 3-cycle cyan glow pulse fading to 0 over ~3s |

## Dependencies

- All panels use `useUiStore`
- `StatTooltip`: thin wrapper over `GameTooltip` — external API unchanged
- `GameDropdown`: shared rich selector for content-heavy picking flows
- `ResourceBar`: private `Tooltip`/`HoverCard` replaced by `GameTooltip` + `TT.*`; the top bar now behaves as a slim single-row live data bar with summary chips for credits, mining, fleets, training, manufacturing, reprocessing, corporation status, and grouped inventory instead of a tier-sorted raw resource tape
- `DevPanel`: `devTimeScale` field from `useUiStore`; game loop multiplies `delta` in DEV guard

## Files

- `src/stores/uiStore.ts` — store
- `src/ui/components/SystemUnlockCard.tsx` — shared early-system unlock preview card + skill ETA helper
- `src/ui/components/GameTooltip.tsx` — shell + TT.* primitives
- `src/ui/primitives/FullTextLayer.tsx` — mounted once in `App.tsx`; shows the full text of anything cut off with an ellipsis on hover or keyboard focus (measuring and placement in `fullText.ts`, tested)
- `src/ui/components/GameDropdown.tsx` — shell for searchable/filterable dropdowns
- `src/ui/components/StatTooltip.tsx` — refactored to use GameTooltip
- `src/index.css` — glow utilities + entity-tag + focus-pulse + dropdown popup styles

---

# System 14 — Fleet Commander Skills

## Role

Any pilot in a player fleet can be designated **Fleet Commander**. Commanders train a separate skill queue called *command skills* whose trained levels apply fleet-wide bonuses passively during the game tick. Command skills are additive with corporation skills and pilot skills.

## Data Model

```ts
interface CommanderSkillQueueEntry {
  skillId: string;
  targetLevel: 1 | 2 | 3 | 4 | 5;
}

interface CommanderSkillState {
  levels: Record<string, number>;     // commandSkillId → trained level 0–5
  queue: CommanderSkillQueueEntry[];  // manually ordered training queue
  activeSkillId: string | null;
  activeProgress: number;             // seconds elapsed on current level
}

// On PlayerFleet:
commanderId: string | null;   // pilotId of designated commander

// On PilotInstance:
commandSkills: CommanderSkillState;
```

## Command Skill Definitions

File: `src/game/systems/fleet/commander.config.ts`

| Skill ID | Effect per level |
|---|---|
| `mining-command` | +4% fleet mining yield per level (max +20%) |
| `combat-command` | +5% fleet DPS and +3% fleet tank per level |
| `logistics-command` | +8% fleet cargo capacity, −5% haul trip duration, and +2% warp speed per level |
| `industrial-command` | +6% on-site refining yield per level |
| `recon-command` | +10% scan strength and −8% anomaly signature radius per level |

Training times: **7200 / 14400 / 28800 / 57600 / 172800 seconds** (2h / 4h / 8h / 16h / 48h per level).

Active fleets (moving, in combat, or hauling cargo) train at **1.5× speed**.

## State Transitions (Tick)

`tickCommanderSkillTraining(pilot, fleet, deltaSeconds)`:
1. If `activeSkillId` is null, pop next entry from queue and set it.
2. Compute `effectiveDelta = delta × (fleetIsActive ? 1.5 : 1)`.
3. Add `effectiveDelta` to `activeProgress`. If `activeProgress ≥ totalTime`: advance level, clear active, repeat for remainder (offline multi-level catch-up).
4. Returns `{ newCommandSkills, advanced }`.

## Mining Bonus Wiring

Inside `fleet.tick.ts`, `commanderFleetMap: Map<pilotId, PlayerFleet>` is built once per tick from all `fleet.commanderId` values. For each fleet's ore production loop:

```ts
const commanderPilot = commanderFleetMap.get(pilot.id) ? pilot : null;
const commanderMult = 1 + getCommanderMiningBonus(commanderPilot);
oreYield *= commanderMult;
```

## UI

Fleet Commander section appears above Doctrine in each fleet card:

- **No commander assigned**: empty state + "Designate…" dropdown listing fleet pilots.
- **Commander assigned**: pilot name chip + dismiss button (×).
- **Active training bar**: skill name, target level (Roman numeral), ETA countdown, progress bar (amber).
- **Queue**: one row per entry — skill name, target level, ETA, × remove.
- **Add-skill buttons**: one per skill × level not yet queued; disabled if skill already in queue.
- **Bonus chips**: amber chips for each non-zero bonus — e.g. `Mining Yield +8%`.

## Store Actions

| Action | Signature | Notes |
|---|---|---|
| `designateFleetCommander` | `(fleetId, pilotId \| null) => boolean` | Validates pilot is in fleet |
| `queueCommanderSkill` | `(pilotId, skillId, targetLevel) => boolean` | Prevents duplicates; auto-starts if idle |
| `removeCommanderSkillFromQueue` | `(pilotId, index) => void` | Filters by index |

## Files

| File | Change |
|---|---|
| `src/types/game.types.ts` | `CommanderSkillQueueEntry`, `CommanderSkillState`; `commandSkills` on `PilotInstance`; `commanderId` on `PlayerFleet` |
| `src/game/systems/fleet/commander.config.ts` | *(new)* `COMMANDER_SKILL_DEFINITIONS`, `COMMANDER_SKILL_LEVEL_SECONDS`, `COMMANDER_BONUS_LABELS` |
| `src/game/systems/fleet/commander.logic.ts` | *(new)* bonus getters + `tickCommanderSkillTraining` |
| `src/game/systems/fleet/fleet.tick.ts` | Commander training tick, `commanderFleetMap`, mining yield multiplier |
| `src/stores/initialState.ts` | Default `commandSkills` on pilot-0, `commanderId: null` on fleet-starter |
| `src/stores/gameStore.ts` | 3 new actions + static import |
| `src/ui/panels/FleetPanel.tsx` | Fleet Commander section with queue, training bar, bonus chips |
| `src/game/persistence/saveLoad.ts` | Migrate old saves: patch missing `commandSkills` / `commanderId` |

---

# System 15 — Fleet Wings

## Role

Fleet Wings subdivide a player fleet into role-based ship groups so that hauling can detach from the mining line instead of forcing the entire fleet to travel. The shipped implementation covers hauling-wing automation, escort pairing, wing commanders, and operational gating for unwinged ships.

## Data Model

```ts
type WingType = 'mining' | 'hauling' | 'combat' | 'recon' | 'industrial';

interface FleetWing {
  id: string;
  name: string;
  type: WingType;
  shipIds: string[];
  commanderId: string | null;
  escortWingId: string | null;
  isDispatched: boolean;
  haulingOriginSystemId: string | null;
  lastEscortCombatAt: number;
}

// On PlayerFleet:
wings: FleetWing[];
```

Each ship can belong to at most one wing. Ships not assigned to any wing remain available in the fleet card's Unassigned row, but they are inactive for wing-driven systems until assigned.

Hauling wings additionally carry their own ore inventory:

```ts
interface FleetWing {
  // ...
  cargoHold: Record<string, number>;
}
```

## Automation Model

File: `src/game/systems/fleet/wings.logic.ts`

- `getWingCargoCapacity(wing, ships)` computes wing-local cargo capacity from the assigned hulls.
- `getWingCargoUsed(wing)` computes current wing-held ore.
- `dispatchHaulerWing(state, fleetId, wingId, homeSystemId)` issues per-ship fleet orders for a specific hauling wing and its optional combat escort wing, selecting the best available route from an escort-aware security preference stack.
- `processWingArrivalAtHQ(state, fleetId, wingId, homeSystemId)` deposits the specified hauling wing cargo hold once its dispatched ships reach HQ, then issues return orders.
- `processWingReturn(state, fleetId, wingId)` clears dispatch state and restores the specified wing's ships to mining or idle once they return to origin.
- `tickEscortedHaulingWingCombat(state)` resolves detached convoy skirmishes for escorted hauling wings when they traverse hostile systems, throttled by `lastEscortCombatAt`.

## Tick Integration

Inside `tickRunner.ts`:

1. If a fleet has one or more hauling wings, mining ore is distributed across non-dispatched hauling-wing cargo holds before any remainder stays in the legacy fleet cargo hold.
2. Fleet ships without a wing assignment are ignored by fleet mining, scanning, and combat resolution.
3. Auto-haul checks each hauling wing independently instead of assuming a single logistics group.
4. At `≥ 90%` full, only the selected hauling wing and its escort wing are dispatched.
5. Route selection for dispatched hauling wings is escort-aware: escorted trips prefer direct routing, while unescorted trips prefer safer routing.
6. Fleets without a hauling wing still use the original FC-1 whole-fleet auto-haul path.
7. After `advanceFleetOrders`, escorted hauling wings can auto-resolve a detached combat skirmish against local NPC threats without involving the rest of the fleet.
8. After detached escort combat and route advancement, the tick checks every dispatched hauling wing for HQ arrival and later for return completion.

## Wing Commanders

- Every wing can designate a `commanderId` that must belong to a pilot whose ship is assigned to that wing.
- Wing commanders use the same `PilotInstance.commandSkills` data as fleet commanders.
- Command bonuses are resolved by combining the fleet commander and the wing commander for the relevant ship or wing calculation.
- If the same pilot is both fleet commander and wing commander, their skill bonuses are deduplicated rather than double-stacked.
- Pilots assigned as either fleet commander or wing commander train command skills at the accelerated active-fleet rate.

## UI

Fleet Wings appears as a dedicated section in each expanded fleet card:

- Create buttons for all five wing types.
- Newly created fleets are seeded with an initial populated wing so ships are operational immediately.
- Per-wing master rows showing name, type badge, ship count, hauling fill state, route posture, and dispatch status.
- A dedicated selected-wing detail pane exposes rename, commander assignment, escort assignment, dispatch, and roster-management controls for one wing at a time.
- Hauling wing rows now surface route posture directly so players can tell whether a trip is running under escort cover or safe-route protocol.
- Fleet and Overview summaries surface live escort-response state when a detached convoy is actively skirmishing in hostile space.
- Wing selection persists through `panelStates.fleet.selectedWingId`, while `focusTarget` still provides transient tutorial/navigation emphasis.
- The top storage module switches from fleet Cargo Hold to Hauling Hold or Hauling Network when hauling wings exist.
- Manual dispatch is available from the selected-wing detail pane; single-hauler fleets also keep the top-card shortcut.
- Escort selector populated from the fleet's combat wings.
- Ship assignment selector for every ship in the fleet.
- Unassigned ship chips at the bottom for quick visual auditing.
- Fleet-level summaries show total fleet members separately from operational wing-assigned ships so inactive members remain visible without being counted as active for mining, scanning, or combat.

## Store Actions

| Action | Signature | Notes |
|---|---|---|
| `createFleetWing` | `(fleetId, type, name) => boolean` | Creates an empty wing with persisted dispatch fields |
| `renameFleetWing` | `(fleetId, wingId, name) => boolean` | Renames a wing without changing assignments |
| `deleteFleetWing` | `(fleetId, wingId) => boolean` | Removes the wing and clears escort references to it |
| `designateWingCommander` | `(fleetId, wingId, pilotId \| null) => boolean` | Pilot must be flying a ship assigned to the wing |
| `assignShipToWing` | `(fleetId, shipId, wingId \| null) => boolean` | Ensures a ship belongs to at most one wing |
| `setWingEscort` | `(fleetId, wingId, escortWingId \| null) => boolean` | Only combat wings may be assigned as escorts |
| `dispatchHaulingWingToHQ` | `(fleetId, wingId?) => boolean` | Manual dispatch for a specific hauling wing to HQ |

Mutation safety rules:

- Wings cannot be deleted, reassigned, renamed, re-commanded, or have escort mappings changed while dispatched or while the whole fleet has an active fleet-order movement.
- Whole-fleet move and cancel-order actions are blocked while any hauling wing is dispatched, preventing fleet-level travel from trampling the dispatched wing's ship-level orders.
- Reassigning a ship out of a wing automatically clears that wing commander if the commander no longer has a ship in the wing.
- A combat escort wing can only be assigned to one hauling wing at a time.
- Deleting a non-dispatched wing transfers any stored `cargoHold` contents back into the fleet legacy hold.

## Files

| File | Change |
|---|---|
| `src/types/game.types.ts` | `WingType`, `FleetWing`, `commanderId` on `FleetWing`, and `wings` on `PlayerFleet` |
| `src/stores/initialState.ts` | Starter fleet seeded with an initial populated wing |
| `src/stores/gameStore.ts` | Wing CRUD + rename + commander assignment + escort assignment + targeted hauling-wing dispatch |
| `src/game/systems/fleet/wings.logic.ts` | New wing automation helpers |
| `src/game/core/tickRunner.ts` | Multi-hauler storage distribution plus wing-aware dispatch, HQ arrival, and return processing |
| `src/game/systems/fleet/fleet.tick.ts` | Mining yield and training integration for fleet + wing commanders |
| `src/game/systems/fleet/exploration.logic.ts` | Scan strength integration for fleet + wing commanders |
| `src/ui/panels/FleetPanel.tsx` | Fleet Wings management UI with master-detail wing selection, a dedicated detail pane, persisted selected-wing context, and per-wing dispatch |
| `src/game/persistence/saveLoad.ts` | Save migration for missing `wings` arrays and wing commander defaults |

---

# Planned Future Systems

See `Idleverse_DESIGN_PLAN.md` for detailed specs on:

| System | Phase |
|---|---|
| Factions & Stations (mission boards were replaced by System 18's contracts) | Phase 5 |
| Structures (specialised structures were replaced by System 18's region charters) | Phase 6 |
| Prestige / New Game+ | Phase 7 |

---

# System 16 — Notifications & Inbox

## Role

Provide a durable command-history layer for important gameplay events while pairing it with short-lived toast popups when those events first happen. This keeps Overview and panel headers focused on current operational status instead of becoming the only home for alerts, completions, and updates.

## State

`src/game/notifications/`, `src/stores/gameStore.ts`, `src/stores/uiStore.ts`

```ts
NotificationState {
  entries: NotificationEntry[]
}

NotificationEntry {
  id: string
  category: 'progression' | 'industry' | 'fleet' | 'combat' | 'exploration' | 'economy' | 'faction' | 'system'
  kind: 'alert' | 'message' | 'update'
  severity: 'critical' | 'warning' | 'success' | 'info' | 'queued'
  title: string
  body: string
  createdAt: number
  readAt: number | null
  archivedAt: number | null
  sourceSystem: string
  actionLabel?: string
  focusTarget?: NotificationFocusTarget
}
```

 Durable entries live in save-backed `GameState.notifications.entries`. UI-only state for the top-bar drawer, toast queue, Inbox view filters, and current Inbox selection lives in `useUiStore`.

## Mechanics

- Notifications are generated centrally in `gameStore.tick()` after simulation changes have been applied.
- `tickRunner.ts` now returns additional completion metadata for research, copy, and reprocessing so industry notifications can be emitted without UI-side polling.
- `notification.logic.ts` converts state deltas and tick-result telemetry into normalized `NotificationEntry` records, caps the rolling history, and decides which entries should also surface as toasts.
- Toasts are transient: they are stored only in `uiStore.activeToasts`, auto-expire, and can be dismissed manually.
- Toast dismissal is visually softened in `NotificationToastStack`: entries stay mounted briefly in a local exit state so auto-expiring or manually dismissed toasts fade out instead of disappearing abruptly.
- The Inbox drawer is a top-bar triage surface for rapid review; it now exposes a bounded scrollable feed instead of a fixed six-item preview so recent command traffic remains accessible without leaving the current panel.
- The full Inbox panel is the durable history surface with unread, alert, message, and archived filtering. Its left feed now uses denser summary rows, while the detail pane preserves the full body and metadata for the selected entry.
- Active notification rows and detail actions use `Dismiss` wording, but continue to map to the lightweight archive/restore model backed by `archivedAt`.
- Notifications can deep-link back into the relevant panel or entity through `focusTarget`, reusing the same navigation model as breadcrumb history.
- Fleet-arrival notifications intentionally suppress whole-fleet mining auto-haul and return-trip arrivals by checking `miningOriginSystemId`, while user-initiated travel and other logistics updates still flow into the Inbox.

## Phase 1 Event Coverage

- Progression: skill advances, unlock deltas, recruitment directives
- Industry: manufacturing completions, blueprint research completion, blueprint copy completion, reprocessing batch completion
- Fleet: user-visible arrivals, hauling-wing delivery completion
- Combat: new combat log entries
- Exploration: newly discovered sites
- Economy: first sales, large sales, trade-route completed runs

## UI

- `GameLayout.tsx` mounts the top-bar Inbox button, scrollable drawer, toast stack, and a first-class Inbox navigation entry in the shared sidebar/mobile nav shell.
- `InboxPanel.tsx` exposes the full archive with compact feed rows, independent feed/detail scrolling, dismiss/restore actions, and deep-link actions back to source panels.
- `NotificationCenter.tsx` provides the shared list, filter tabs, drawer, and toast primitives so notification styling stays consistent across all surfaces.

---

# System 18 — Paths and Region Charters

## Role

Four paths (Mercenary, Explorer, Trader, Industrialist) with five ranks each. Every rank opens new content, rank 3 opens another focus and 2 fleet slots, and rank 5 opens a branch in every region charter. Nothing locks: ranks are never lost, and a corporation can follow all four paths. The design is in [Idleverse_PATHS_AND_CHARTERS.md](Idleverse_PATHS_AND_CHARTERS.md).

## Data Model

`GameState.paths` (`PathsState` in `src/types/paths.types.ts`) is optional, so older saves load as they are. It holds the counts behind rank goals, loans, contracts, chains, expeditions, partners, designs, claims, influence and charters. `corp.moreFocuses` lists the focuses followed besides the first.

What can be worked out from the galaxy seed and the clock is not saved: contract offers, leaders, strongholds and star chart areas. Only what the player did to them is.

## Files

| File | Role |
|---|---|
| `ranks.ts`, `focuses.ts` | Rank goals and what they open; focus and fleet slots |
| `credit.ts` | Loans |
| `contracts.ts`, `contract.rules.ts` | Protection, supply, bulk, Advanced and warship contracts |
| `leaders.ts`, `strongholds.ts` | Named leaders and staged assaults |
| `chains.ts`, `charts.ts`, `expeditions.ts`, `signal.rules.ts` | Site chains, star charts, expeditions and how often signals appear |
| `partners.ts` | Trading partners and routes with several stops |
| `designs.ts` | Ship designs. `syncDesigns` adds them to the hull, goods and recipe lists on load |
| `pairs.ts`, `supplyLines.ts` | What two paths open together |
| `charters.ts`, `charter.rules.ts`, `regions.ts` | Charters, and what a charter in force changes for the rest of the game |
| `bound.ts` | Goods that can't be sold: ore bound to a region and cargo aboard trade fleets |
| `fleetJobs.ts` | What keeps a fleet from taking a path job |
| `paths.tick.ts` | `tickPaths`, called once by the tick runner |

## UI

- The **Paths** panel (`src/ui/features/paths/PathsPanel.tsx`) has seven tabs: Ranks, Contracts, Hunts, Survey, Trade, Designs, Charters. Ranks shows every rank and turns focuses on and off. A part that is not open shows the rank that opens it and progress toward the next goal.
- HQ's Progress section shows the same ranks, read-only.
- Next moves takes leads from `selectors/pathLeads.ts` and has a filter for one path at a time. Unspent charter points and charters that can be opened rank with a path's main work, so they are not crowded out.
- Trade suggestions come from `selectors/runSearch.ts`. `bestRunsNearby` prices the 60 nearest known markets within 12 jumps, ranks every pair by an estimate, then works out the best 8 in full with `tradeOpportunities`. Known markets further out are not compared. An answer is kept for a minute of game time.
- A system's panel names its region's charter and opens the Charters tab.
- "Build in Industry" on a design opens its recipe.

---

# System 19 — Skill Trees

## Role

One large tree per path, filled with points earned from that path's own work. They are where the corporation's power comes from; what it may do is opened by licences (System 4). All four trees can be filled at once, each with its own points. The shared rules are in [Idleverse_EXPLORER_TREE.md](Idleverse_EXPLORER_TREE.md), next to the Explorer's numbers. The other three have their own documents: [Mercenary](Idleverse_MERCENARY_TREE.md), [Trader](Idleverse_TRADER_TREE.md) and [Industrialist](Idleverse_INDUSTRIALIST_TREE.md).

## Data Model

`GameState.paths.trees` holds one `TreeBuild` (`src/types/paths.types.ts`) per path: the start, the nodes taken, the experience and the points Activity last told of. It is optional, so older saves load as they are. It also holds the version of the shape it was made on: `withCurrentShape` in `build.ts` gives every point back when that is not `TREE_SHAPE`, so raise `TREE_SHAPE` whenever a file in `shapes` changes.

## Files

| File | Role |
|---|---|
| `shapes/*.json`, `shape.ts` | Where every node of each tree is and what it is linked to. `treeShape(path)` reads one. No two paths share a shape |
| `layout/*.ts` | The drawings the shapes are made from, and the tools for them. Not part of the game: only `npm run trees` and the tests use them |
| `mercenary.ts`, `explorer.ts`, `trader.ts`, `industrialist.ts` | Names and effects of each tree, in the form `content.types.ts` sets out. No name may be used twice across the four |
| `*.keys.ts` | Every kind of effect a path adds: its text, its limits and what it needs before it works. `keyText.ts` has the shared wording |
| `keys.ts` | Joins the four lists. An effect can be used by any tree |
| `nodes.ts` | Joins shape and content; writes effects as text |
| `route.ts` | The shortest way to a node, around cornerstones nobody asked for, the 100-point cap and the 3-cornerstone cap |
| `build.ts` | Experience, points, taking and taking back nodes |
| `effects.ts` | What a build adds up to. `treeValue(state, key)` is what the rest of the game asks |
| `siteRules.ts`, `mercenaryRules.ts`, `traderRules.ts`, `industrialistRules.ts` | Rules that depend on a tree and need more than one number |

## Drawing a tree

Each path has its own drawing with its own rules. Nothing is turned, mirrored or stretched from one tree to another.

| Path | File | Rules of the drawing | Nodes | Loops |
|---|---|---|---|---|
| Mercenary | `layout/mercenary.ts` | A grid of equal triangles: lines run flat or at 60°. Nested triangles and diamonds inside a shield. Left and right mirror each other | 410 | 75 |
| Explorer | `layout/explorer.ts` | Curves only: six spiral arms, all turning the same way, that open into two large orbits, a nautilus and a small moon. No symmetry | 389 | 48 |
| Trader | `layout/trader.ts` | Lines run flat, upright or at 45°. Nested diamonds and ringed hubs on a wide network with parallel routes | 417 | 93 |
| Industrialist | `layout/industrialist.ts` | Ducts run flat or upright and join separate modules: honeycombs, chips, a rack and a stepped grid | 399 | 106 |

A drawing only says where lines run. `kit.ts` turns it into nodes and links: skills sit at even distances along a line, and wherever two lines meet they share a skill, so nothing can cross by accident. `check.ts` then looks for nodes closer than 27, links that pass within 15 of another node, links longer than 90 without a skill, crossings, nodes that cannot be reached and nodes that can only be reached through a cornerstone. It also counts loops. `assign.ts` shares the drawing out: six regions of about the same size, one around each start, and six connected clusters in each, with room for every skill and the right number of cornerstones. Notable skills go where lines meet, apart from each other.

The six starts form a ring in the middle of every tree. The first stop beside a start is a travel node; every other node is a skill.

To change a tree, edit its drawing and run `npm run trees`. It writes `shapes` only when a tree has no faults, and a test fails when a drawing and its shape no longer match. Changing how many skills a cluster has also needs a new run. Then raise `TREE_SHAPE`.

Effects on shared corporation bonuses are added to `state.modifiers` when a node is taken and removed when it is taken back. On load they are added again on top of the starting bonuses.

Gains are added up and held to the effect's limit first; what skills take away is then taken off in full. Otherwise a full build would not feel a cornerstone's price.

To add an effect: add a key in the path's `*.keys.ts`, read it with `treeValue` where it matters, and add a probe to that path's test (`effects.test.ts` for the Explorer), which fails for any key without one.

## Experience

- The Explorer earns through `earnXp` where the work happens.
- The other three earn from the counters in `paths.counts`. `earnCountXp` runs each tick, compares them with `paths.treeCounts` (what was already paid for) and pays the difference at the rates in `COUNT_XP`.
- Two counters exist only for this: `fightLessons`, which weighs a won fight by the pirates' strength, and `factorySeconds`, finished factory work by its base time. Trade profit, fights and factory work are worth less as their totals grow.

`paths.bought` remembers which goods in the HQ hangar were bought, so selling skills don't pay for reselling them. `paths.leftovers` keeps parts of a unit that skills give back.

## UI

- **Grow** has two tabs, Licences and Skill trees. Skill trees has one tab for each path, with the points left to spend, and opens on the Main focus. The tree fills the view. With points to spend, Grow shows a dot and opens the trees.
- The tree is drawn on a canvas: drag to move, scroll to zoom, hover for details, click to pick. Each path has one colour, set in its content file; reinforced lines are double, notable skills are rings with a dot, cornerstones are diamonds and starts are large white rings. The cluster of the picked skill glows. Far out only regions and cornerstones are named; clusters, notable skills and skills follow while zooming in. The six start buttons stand in the same order as the starts on the tree. "Find a skill" searches names, clusters and effects, and works with the keyboard.
- Picking a skill lights the cheapest way there. The side panel shows its cost, the points left after, the build's numbers before and after, and the most an effect can add up to. A skill that would add nothing because the limit is reached says so.

---

# System 17 — First-Pass Tutorial Tour (retired)

Retired in December 2026. The scripted tour (`tutorialSequence.ts`, `TutorialOverlay.tsx`, `TutorialLayer.tsx`, `GameState.tutorial`, `uiStore.tutorialOverlayOpen`) had been switched off since the command shell replaced `GameLayout`, and it has now been removed. Guidance now comes from Next moves leads on the map (`selectors/leads.ts`, `selectors/growthLeads.ts`): train the next skill, sell, refine or build, chart a system, and the road to a first Hauler one step at a time. On load, `loadGame` deletes the `tutorial` field from older saves.
