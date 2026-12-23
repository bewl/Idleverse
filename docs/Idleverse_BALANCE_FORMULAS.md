
# Idleverse – Balance & Progression Formulas

## Purpose

This document defines the **mathematical progression rules** for Idleverse.

Idle games succeed or fail based on progression balance. These formulas ensure:

- predictable scaling
- long‑term progression (months/years)
- controllable economy tuning
- easy content balancing

All systems should follow these **standardized formulas** unless there is a clear reason not to.

---

# Core Economic Principles

Idleverse should follow these balancing rules:

1. Early progression is **fast and rewarding**
2. Midgame introduces **optimization and bottlenecks**
3. Late game emphasizes **automation and synergy**
4. Endgame relies on **prestige and specialization**

Avoid:

- flat linear progression
- sudden hard walls
- runaway exponential explosions without limits

---

# Resource Production Formula

Base resource production follows this structure:

```
Production = BaseRate × Multipliers + Additive Bonuses
```

Where:
- `BaseRate` = system base rate (defined in config)
- `Multipliers` = skills, modules, pilot bonuses
- `AdditiveBonuses` = flat modifiers from upgrades

**Actual mining formula:**

```
OreYield = belt.baseRate
         × (hull.baseMiningBonus + moduleMiningBonus + pilotMiningBonus)
         × moraleMultiplier
         × (1 + modifiers['mining-yield'])
         × beltRichnessMultiplier
         × deepOreMultiplier
         × commanderMultiplier
```

Ionite midgame branch constants:

- `belt-ionite.baseRate = 0.75 ore/s`
- `ionite → { isorium: 18, noxium: 14, fluxite: 20 }` per 100-ore batch at 1.0 reprocessing efficiency
- `Fluxite` is priced below Dark space rares but above standard Dim space minerals to create a cruiser-era bottleneck rather than a Dark space wall

Module manufacturing timing bands:

- Low-slot modules: base `60s`
- Mid-slot modules: base `70s`
- High-slot modules: base `80s`
- `-ii` module variants add `35s` over the slot baseline

Cruiser baseline manufacturing target:

- `recipe-ship-cruiser.timeCost = 1200s`
- Inputs combine legacy hull parts with `Armor Honeycomb`, `Reactor Lattice`, and `Targeting Bus` so cruiser production stresses both Dim space mineral sourcing and midgame electronics throughput

---

# Upgrade Cost Scaling

Upgrade costs scale exponentially.

```
Cost = BaseCost × GrowthRate^Level
```

**Actual value used:** `UPGRADE_GROWTH_RATE = 1.15` (from `src/game/balance/constants.ts`)

Example:

```
Mining upgrade, BaseCost = 500, GrowthRate = 1.15
  Level 1 → 575
  Level 5 → 1,006
  Level 10 → 2,023
```

---

# Resource Storage Scaling

Storage upgrades should grow slower than cost scaling to create logistical decisions.

Formula:

StorageCapacity = BaseCapacity × (1 + 0.25 × Level)

Example:

Level 1 → 125% capacity  
Level 2 → 150% capacity  
Level 3 → 175% capacity

---

# Research Time Scaling

Research duration should increase with complexity.

Formula:

ResearchTime = BaseTime × TierMultiplier × NodeDepth

Where:

TierMultiplier examples:

Tier 1 = 1x  
Tier 2 = 2x  
Tier 3 = 5x  
Tier 4 = 10x

NodeDepth increases deeper into the research tree.

---

# Mastery XP Progression

Mastery systems should require increasingly more experience.

Formula:

XPRequired = BaseXP × Level^1.5

Example:

BaseXP = 100

Level 1 → 100 XP  
Level 2 → 282 XP  
Level 3 → 520 XP  
Level 10 → 3162 XP

This ensures long‑term progression without exponential runaway.

---

# Prestige Scaling

Prestige rewards should grow logarithmically so resets remain meaningful but controlled.

Formula:

PrestigePoints = floor(log10(TotalLifetimeProduction))

Example:

Lifetime Production = 1,000 → 3 points  
Lifetime Production = 1,000,000 → 6 points

Prestige bonuses should provide multipliers such as:

ProductionBonus = 1 + (PrestigePoints × 0.02)

Example:

50 Prestige Points → +100% production

---

# Living Market Formulas

The first-pass living market keeps simulation intentionally light. Prices remain deterministic per system with pressure feedback, and goods bought away from HQ wait at their station until a fleet collects them or a courier is paid to move them.

## Local Market Price

```
LocalPrice(resource, system) = clamp(BasePrice × DemandMultiplier × SystemPressure,
                                    BasePrice × 0.6,
                                    BasePrice × 1.4)
```

Where:
- `DemandMultiplier` is seeded per `galaxySeed + systemId + resourceId` in the range `[0.5, 2.0]`
- `SystemPressure` starts at `1.0`, rises when that system is used as a buy source, falls when it is sold into, and decays toward neutral over time

## Effective Local Sell Price

```
EffectiveSellPrice = floor(LocalPrice × (1 + SellBonus + BrokerReduction + TaxReduction + HQSellBonus))
```

This keeps player-facing sell value tied to the current market while still rewarding Trade progression and HQ specialization.

## NPC Trade

```
Gap(buyShare, sellShare) = SellLean × StockFactor(sellShare) / (BuyLean × StockFactor(buyShare)) − 1

FullFlow   = largest flow where Gap(1 − flow/Produces, 1 + flow/Uses) ≥ (1 − GapTaken) × StandingGap,
             at most 25% of what either end makes or uses
Flow       = FullFlow × Schedule × PlayerShare × Staffed
StockShift = Added/Uses − Taken/Produces, limited to ±35% of normal stock
Load       = Flow × RoundTripHours / Convoys

WantedShare = clamp((Gap − ExitGap) / (0.25 × StandingGap), 0, 1)
Staffed     = clamp((CorpLevel − RouteRank) / 0.06, 0, 1)
```

Where:
- `Schedule` grows from 0 to 1 over 8 hours and falls to 0 over the last 4 of a route's 48
- `GapTaken`, `ExitGap`, `LeaveHours` and `ReturnHours` are the owning corporation's traits, below
- `PlayerShare` moves down to `WantedShare` by at most 1/`LeaveHours` an hour while the player's trades cut the gap by 10% or more
- after the player stops, it holds and then grows back:

| Posts on the route | Stays away | Grows back over |
|---|---|---|
| None | `ReturnHours` | 8 h |
| One end | 3 × `ReturnHours` | 24 h |
| Both ends | while they stand | – |

These are starting numbers. They are constants at the top of `npcTrade.ts`.

### NPC Corporations

| Trait | Range |
|---|---|
| Longest route | 20–50 LY |
| Smallest gap it opens on | 3–12%, more with distance to risky space |
| Share of the gap it closes | 30–50% |
| Hours to leave | 3–12 |
| Hours before it returns | 2–36 |
| Trip time, 1 is average | 0.7–1.35 |

```
Business   = marks its running routes earn an hour; losses to the player count 4 times
Usual      = moving average of Business over 240 h
WantedSize = clamp(StartSize + Ambition × (Business / Usual − 1), 0.3, 1)
Size      += (WantedSize − Size) × (1 − e^(−hours / 72))
```

About 80% of a corporation's routes carry its speciality, and about 20% of a market's stretches go to a guest corporation.

| Contact (5 identifies) | Amount |
|---|---|
| Route run on its market, same good | 1 |
| Purchase or sale there by hand, at most every 10 min | 1 |
| Fleet parked where it calls | 0.25 an hour |
| Working post where it calls | 0.5 an hour |
| Archive looted in space it works | 3 |
| Pushed out of a route | identified |

| Competitor Analysis level | 1 | 2 | 3 | 4 | 5 |
|---|---|---|---|---|---|
| Width of an estimate, share of the true value | 80% | 60% | 40% | 15% | exact |

The true value always lies in the range, but rarely in its middle. With starting markets, the best route a new player can run earns about 1% less with NPC trade than without, and the median route the same.

## Run Search Estimate

`selectors/runSearch.ts` ranks every pair of known markets with this estimate before working out the best few in full:

```text
climb = 0.5 × buyPrice ÷ (buyShare × makesPerHour) + 0.5 × sellPrice ÷ (sellShare × usesPerHour)
flow  = min(margin ÷ (2 × climb), loadsPerHour × unitsPerLoad)
earns = flow × (margin − climb × flow)
```

Prices and shares are the ones the two markets settle at with your other routes counted in. `climb` is how much the margin shrinks for each unit per hour moved, so a longer flow never earns more than the lane can give.

## Courier Fee

Buying has no freight cost. A courier, when the player hires one, charges by route distance and route danger.

```
DeliveryRate = clamp(0.04 + (TotalLy × 0.003) + (LowsecHops × 0.025) + (NullsecHops × 0.06),
                     0.04,
                     1.25)

CourierFee = max(1, round(GoodsCost × DeliveryRate))
```

Where:
- `GoodsCost` is what the corporation has paid for the goods being sent, earlier freight included
- `TotalLy`, `LowsecHops`, and `NullsecHops` come from the shortest route between where the goods wait and the chosen destination

Collecting with a fleet costs no marks. It takes the fleet's flight time over `ceil(volume / free hold)` trips, and laden legs can be ambushed.

---

# Automation Unlock Curve

Automation should unlock in stages.

Example progression:

Stage 1 → Manual operation  
Stage 2 → Basic automation  
Stage 3 → Conditional automation  
Stage 4 → AI optimization

Each stage should require significant research investment.

---

# Offline Progress Calculation

Offline simulation should reuse the same formulas as live play.

Steps:

1. Load saved timestamp
2. Calculate elapsed time
3. Simulate production in chunks
4. Apply automation rules
5. Cap extremely long offline gains if necessary

Recommended cap:

OfflineCap = 24 hours

This prevents economy breakage.

---

# Resource Tier Value Scaling

Higher tier resources should follow a multiplier pattern.

Example:

Tier 1 → value 1  
Tier 2 → value 10  
Tier 3 → value 100  
Tier 4 → value 1000  
Tier 5 → value 10000

This supports meaningful conversion chains.

---

# Bottleneck Design

Every stage of the game should introduce at least one bottleneck.

Examples:

Early game → energy supply  
Mid game → logistics throughput  
Late game → exotic materials

Bottlenecks create strategic planning and progression pacing.

---

# Discovery Drop Rates

Rare discoveries should feel exciting but attainable.

Example rarity table:

Common = 60%  
Uncommon = 25%  
Rare = 10%  
Epic = 4%  
Legendary = 1%

Legendary discoveries should unlock unique gameplay features.

---

# Implemented Balance Constants

These values are live in the codebase (`src/game/balance/constants.ts`):

| Constant | Value | Role |
|---|---|---|
| `UPGRADE_GROWTH_RATE` | 1.15 | Per-level upgrade cost multiplier |
| `OFFLINE_CAP_SECONDS` | 86,400 (24 h) | Maximum offline catch-up window |
| `SKILL_LEVEL_SECONDS` | [60, 300, 1800, 10800, 64800] | Base training time per pilot skill level (×skill rank) |
| `BASE_ORE_HOLD_CAPACITY` | 5,000 | Ore hold before auto-haul triggers |
| `IDLE_REPAIR_RATE_PER_SEC` | 1.5/60 (~0.025) | Hull % repaired per second while idle |
| `BASE_HAUL_SECONDS` | 120 | Default ore haul interval |
| `MIN_HAUL_SECONDS` | 10 | Minimum possible haul interval |
| `BASE_RESEARCH_TIME` | 300 | Base seconds for blueprint research level 0→1 |
| `BASE_COPY_TIME_MULTIPLIER` | 0.5 | Multiplier for copy time vs research time |
| `DEFAULT_RESEARCH_SLOTS` | 3 | Most research/copy jobs the Blueprint lab licence opens |

---

# Starting Bonuses

Every corporation has these from its first day (`CORP_BASE_MODIFIERS`). They stand in for what the old corporation skills added in the first days. Skill trees add on top.

| Bonus | Modifier | Value |
|---|---|---|
| Combat strength | `combat-bonus` | +55% |
| Warp speed | `warp-speed` | +12% |
| Haul speed | `haul-speed` | +20% |
| Hauler holds | `hauler-cargo-bonus` | +40% |
| Loading and unloading at HQ | `cargo-transfer-speed` | +16% |
| Manufacturing speed | `manufacturing-speed` | +28% |
| Refining yield | `reprocessing-efficiency` | +18% |
| Blueprint research | `blueprint-research-speed` | +12% |
| Sale prices | `sell-price-bonus` | +20% |
| Scan strength | `scan-speed` | +70% |
| Mining yield | `mining-yield` | +35% |
| Mining Frigate yield | `mining-frigate-bonus` | +12% |
| Ore in belts | `belt-pool-size` | +40% |

Simulated corporations without tree skills are worth within 4% of the old game after a week, licences paid (four runs per focus). Early on they are further apart: the Trader is 22% behind after 8 hours and 13% after a day, the Industrialist 13% behind after three days, the Mercenary 20% ahead after 8 hours. After two weeks (two runs per focus) the Trader and Industrialist are within 3%, the Mercenary is 14% ahead and the Explorer 31% ahead, mostly from one run.

---

# Licence Price Formula

```
price = round(step price × (0.8 if a followed focus owns the licence, else 1))
suggested when price <= bank × 0.25, or bank × 0.5 for prices up to 10,000
```

Prices are listed under System 4 in [Idleverse_SYSTEM_BLUEPRINTS.md](Idleverse_SYSTEM_BLUEPRINTS.md).

---

# Pilot Skill Training Time Formula

```
SecondsToTrain = SKILL_LEVEL_SECONDS[targetLevel - 1] × skill.rank
```

Example — Mining (rank 2), Level 3:

```
1800 s × 2 = 3,600 s = 60 minutes
```

Example — Cruiser (rank 5), Level 5:

```
64,800 s × 5 = 324,000 s = 90 hours
```

Only pilots train skills. A corporation's focus does not change how fast.

---

# Skill Point Formula

```
Points 1 to 9 cost: 12, 25, 60, 130, 280, 600, 1300, 2700, 4500 experience
Every later point:  9000 experience
Most points in a tree: 100
```

```
Mercenary:      1 × wins + lessons + 400 × leaders + 130 × protection contracts + 1500 × strongholds
  lessons:      (14 + 0.34 × pirate strength) per win, × (750 / wins)^1.5 after 750 wins
Trader:         0.0019 × 18M × ln(1 + trade profit / 18M) + 400 × loans repaid + 200 × supply contracts + 1500 × most partners at once
Industrialist:  0.112 × factory seconds (each worth less after 290,000, down to a tenth)
                + 600 × bulk orders + 350 × Advanced orders + 200 × designs sold
```

The Explorer's experience is in [Idleverse_EXPLORER_TREE.md](Idleverse_EXPLORER_TREE.md).

---

# Skill Tree Effect Formula

```
effect = min(limit, sum of gains) - sum of prices
bonus on one run's profit = min(0.5, sum) + 0.2 × max(0, sum - 0.5) - prices
```

---

# Haul Interval Formula

```
totalReduction = min(0.70, modifiers['haul-speed'] + haulingShipBonus)
haulingShipBonus = Σ (0.05 × hull.baseCargoMultiplier) per piloted hauling ship
haulInterval = max(MIN_HAUL_SECONDS, floor(BASE_HAUL_SECONDS × (1 - totalReduction)))
```

## HQ Cargo Transfer Duration Formula

When an auto-haul trip reaches HQ from another system, cargo no longer transfers instantly. The fleet or hauling wing enters a `Cargo Transfer` phase, stays parked at HQ for a computed duration, then only begins the return leg once that transfer completes.

```
baseTransferSeconds = clamp(
  BASE_HAUL_OFFLOAD_SECONDS + cargoUnits × HAUL_OFFLOAD_SECONDS_PER_UNIT,
  BASE_HAUL_OFFLOAD_SECONDS,
  MAX_HAUL_OFFLOAD_SECONDS,
)

totalTransferReduction = min(
  MAX_HAUL_OFFLOAD_SPEED_REDUCTION,
  modifiers['cargo-transfer-speed'] + commanderTransferBonus + haulerHullTransferBonus,
)

cargoTransferSeconds = clamp(
  baseTransferSeconds × (1 - totalTransferReduction),
  MIN_HAUL_OFFLOAD_SECONDS,
  MAX_HAUL_OFFLOAD_SECONDS,
)
```

Where:

- `BASE_HAUL_OFFLOAD_SECONDS = 8`
- `MIN_HAUL_OFFLOAD_SECONDS = 3`
- `HAUL_OFFLOAD_SECONDS_PER_UNIT = 1 / 250`
- `MAX_HAUL_OFFLOAD_SECONDS = 24`
- `MAX_HAUL_OFFLOAD_SPEED_REDUCTION = 0.70`
- `cargoUnits` is the total quantity currently stored in the arriving fleet or hauling wing cargo hold
- `modifiers['cargo-transfer-speed']` comes from the starting bonuses and the skill trees
- `commanderTransferBonus` comes from Logistics Command on the active fleet or hauling-wing commander
- `haulerHullTransferBonus` is derived from the cargo profile of the ships performing the transfer

---

# Warp Travel Formula

Manual warp and autonomous fleet travel now share one duration model.

```
corpWarpMultiplier = 1 + modifiers['warp-speed']
pilotWarpBonus = assignedPilotNavigationBonus
moduleWarpBonus = Σ fittedModules['warp-speed']
commanderWarpBonus = activeFleetOrWingCommander['warp-speed']

shipWarpMultiplier = 1 + hull.warpSpeedBonus + pilotWarpBonus + moduleWarpBonus + commanderWarpBonus
fleetWarpMultiplier = 1 + average(
  hull.warpSpeedBonus + pilotWarpBonus + moduleWarpBonus + commanderWarpBonus
  across fleet ships
)

warpDurationSeconds = clamp(
  systemDistance(from, to) / (BASE_WARP_SPEED × corpWarpMultiplier × extraWarpSpeedMultiplier),
  MIN_WARP_SECONDS,
  MAX_WARP_SECONDS,
)
```

Where:

- `BASE_WARP_SPEED = 0.020` galaxy units/sec
- `MIN_WARP_SECONDS = 6`
- `MAX_WARP_SECONDS = 120`
- `extraWarpSpeedMultiplier` is the ship's live travel profile for solo orders or the fleet-average live travel profile for grouped fleet orders

Travel-speed sources currently in code:

- Corporation `Navigation`: `+0.03 warp-speed` per level
- Pilot `Navigation`: contributes that same `warp-speed` effect to the assigned ship's transit profile
- Hull warp bonuses: built into the ship definition
- `warp-tuner-i`: `+0.08 warp-speed` fitted module bonus
- `logistics-command`: `+0.02 warp-speed` per commander level in fleet/wing scope

This same duration is stamped onto each active fleet-order leg so `FleetPanel` ETA, StarMap interpolation, and simulation advancement all reference the same travel clock.

---

# Combat Rating Formula

```
fleetCombatRating = Σ (
  hull.baseCombatRating
  × pilotCombatModifier
  × combatModuleMultiplier
) × doctrineMultipliers

pilotCombatModifier = 1.0 + (0.05 × gunneryLevel) + moraleBonus
```

**Doctrine multipliers** (from DOCTRINE_DEFINITIONS in fleet.config.ts):

| Doctrine | DPS Mult | Tank Mult | Loot Mult | Variance |
|---|---|---|---|---|
| Balanced | ×1.0 | ×1.0 | ×1.0 | ±20% |
| Brawl | ×1.25 | ×0.7 | ×1.0 | ±15% |
| Sniper | ×1.15 | ×0.85 | ×1.0 | ±10% |
| Shield Wall | ×0.85 | ×1.4 | ×0.9 | ±25% |
| Stealth Raid | ×0.75 | ×1.0 | ×1.5 | ±10% |

---

# Hull Repair Formula

```
// Passive (idle, not in active combat fleet):
hullDamage -= IDLE_REPAIR_RATE_PER_SEC × deltaSeconds   // ~1.5%/min

// Instant (spend 1× hull-plate):
hullDamage = 0
```

Ships go offline at `hullDamage > 80%` (no combat contribution).

---

# Combat Outcome Formula

```
powerRatio = fleetCombatRating / npcGroup.strength
variance   = seededRandom × 0.4 − 0.2   (±20%, reduced by scout ships)
adjusted   = powerRatio × (1 + variance)

VICTORY (adjusted ≥ 1.0):
  fleetDamage% = 5 + 15 × (1 − adjusted)
  bountyEarned = npcGroup.bounty
  loot         = rollLootTable(npcGroup.lootTable, adjusted)

DEFEAT (adjusted < 1.0):
  fleetDamage% = 20 + 30 × (1 − adjusted)
  no loot, no bounty
```

Bounties are `strength × multiplier`:

| Group | Multiplier |
|---|---|
| Dim space Cartel / Veldris | 200 / 230 |
| Dark space Cartel / Veldris | 300 / 350 |
| Hideout guardians | 180 |

A patrol regroups for `PATROL_REGROUP_SECONDS` (600 s) after each fight, so one fleet fights at most 6 times an hour. A raid waits only `COMBAT_TICK_INTERVAL_SECONDS` (30 s).

Research core base prices: Mechanical 1,000, Electronic 1,600, Starship 2,500 mk.

First-pass reward resolution now splits combat payout into two lanes:

```text
resourceChanceMultiplier = doctrineLootMult × corpHqLootQualityMultiplier
itemChanceMultiplier     = 1 + max(0, resourceChanceMultiplier - 1) × 0.35
```

- Resource loot keeps the existing full combat loot multiplier path.
- Premium item drops use a damped multiplier so loot-quality bonuses still matter without flooding the chase pool.
- Example: `lootMult = 1.5` and `hq bonus = 1.2` gives `resourceChanceMultiplier = 1.8`, but `itemChanceMultiplier = 1.28`.

## Pilot Wages

```
Wages = min(marks held, sum of each pilot's PayrollPerDay × seconds / 86,400)
```

A hired pilot costs 1,000 to 5,000 mk a day. The founder costs nothing. Unpaid wages are not owed later.

## First-Pass Combat Chase Drop Rates

| Source Pool | Stackable Chase Drops | Epic Chase Drop |
|---|---|---|
| Dim space Cartel | Signal Fragment 18%, Doctrine Shard 4.5% | Ghost Signal Array 1.2% |
| Dark space Cartel | Signal Fragment 24%, Doctrine Shard 7.5% | Ghost Signal Array 2.0% |
| Dim space Veldris | Blood Seal 18%, Doctrine Shard 4.0% | Raider Overdrive 1.2% |
| Dark space Veldris | Blood Seal 24%, Doctrine Shard 7.5% | Raider Overdrive 2.0% |

---

# Paths and Region Charters

The design is in [Idleverse_PATHS_AND_CHARTERS.md](Idleverse_PATHS_AND_CHARTERS.md). Constants are in `src/game/paths/`; rank goals are `RANK_STEPS` in `ranks.ts`.

```
FocusSlots = 1 + (paths at rank 3 or more), up to 4
FleetSlots = maxFleets (5) + 2 × (paths at rank 3 or more)
```

## Credit

```
CreditLeft = 0.75 × value of ships and stock − what is owed      (0 while a loan is late, or with 3 loans)
Owed       = ceil(amount × (1 + fee))
```

| Term | Fee |
|---|---|
| 4 h | 3% |
| 12 h | 6% |
| 24 h | 10% |

A loan is at least 5,000 mk. A late one costs 10% more and gets 12 more hours. Only loans held for an hour or more count toward the Trader's rank.

## Contracts

Offers change every 6 hours, 3 of each kind, from corporations within 8 jumps of HQ. Up to 6 can be under way.

| Kind | Pays, times the market price |
|---|---|
| Supply | 1.5 to 1.8 |
| Bulk | 1.5 to 1.8 |
| Advanced | 1.35 to 1.6 |
| Warship | 1.6 to 1.9 |

Protection runs for 4 to 8 hours of guard duty, pays by the hour, and adds 3 hours' pay at the end. A filled contract earns 2 influence in its region.

Next moves suggests an order only when it costs at most 80% of the bank and fits in 70% of the time left, and when it makes money:

```
profit = units still needed × pay each − cost of missing inputs at HQ − worth of inputs in stock
gain   = profit − (what an hour of the best ordinary job earns × factory hours)
```

An order with no profit is never suggested. One with a profit but no gain is suggested only while it counts toward the next Industrialist rank. The best gain comes first. Advanced orders also need a blueprint copy with runs left.

## Hunts

| | Value |
|---|---|
| Leader bounty | 900 mk for each point of strength (ordinary groups pay 200 to 350) |
| Leader stays | 3 h in a system, 12 h in a region |
| Stronghold | every 7 days, a round every 10 minutes, 10 health for each point of strength |
| Stronghold pay | 2,000 mk for each point of a cleared stage, 6,000 for each point when taken |
| Pull back and return | at 50% average hull damage, back in at 5% |

## Survey

- A worked site starts a chain 25% of the time, up to 3 at once. Loot rises by 75% of the base with each step.
- A finished chain pays 6,000 mk (Lit space), 12,000 (Dim space) or 24,000 (Dark space) for each step, by where it started.
- A star chart sells for 2,000, 4,000 or 6,000 mk for each system. Sold: NPC trade ×1.5 there. Kept: NPC trade ×0.5 and one more signal in each system.

| Expedition depth | 1 | 2 | 3 | 4 | 5 |
|---|---|---|---|---|---|
| Hours out and back | 24 | 36 | 48 | 60 | 72 |
| Strength to search in full, whatever the luck | 96 | 156 | 264 | 384 | 540 |
| marks added by that wormhole, at most | 900K | 1.2M | 2.4M | 3.6M | 5M |

Strength is combat rating plus scan strength. From depth 3 the space is Dark space. Each level of supplies (up to 2) costs 40,000 mk for each wormhole, prevents 25% of hull damage and adds 15% to what is found. A fleet turns back at 70% average hull damage.

## Trading partners

A partner pays 0.15% of its hourly trade. Its daily delivery is worth 4 hours of that pay, at least 100,000 mk, and is bought at the base price. It leaves after 3 days in a row without a full delivery. Up to 5 partners; a route can have up to 4 stops.

## Ship designs

Each trait adds 18% to the hull's market price and 7% of that price to its inputs. Two traits, or three under the fourth Great Foundry step. Up to 8 designs.

## Paths that work together

| Pair | Value |
|---|---|
| Convoy escort | 25 mk a jump for each point of the security wing's rating, up to 5,000 a jump |
| First to market | 48 h without NPC traders |
| Claims | 400,000 mk, richness 2.5 for 14 days, up to 3 |

## Charters

```
PointCost(n) = 4 + 2 × (n − 1) influence and n × 1,000,000 mk
```

12 points cost 180 influence and 78M mk. The Capital can have 16. Up to 5 charters, and a plan that takes a step back is in force after 24 hours.

| Work | Influence in its region |
|---|---|
| Filled contract | 2 |
| Finished chain | 3 |
| Beaten leader | 3 |
| Stronghold taken | 10 |
| Expedition from Dark space | 5 |
| Partner's full daily delivery | 1 |

---

# Progression Pacing Targets

Example player milestones:

First 30 minutes:
- First ore belt active, reprocessing running
- First mineral sell order for marks

First few hours:
- Manufacturing queue producing components
- First ship built and deployed
- First fleet formed, first NPC patrol attempted

First day:
- Dim space belts unlocked
- Multiple pilots trained, fleet combat viable
- Hull repair loop established

First week:
- Dark space access, Exhumer fleet
- Multiple named fleets specialised by doctrine
- Phase 1 trade routes (upcoming)

---

First month:
- multiple colonies

Long term:
- megastructures and cosmic research

---

# Anomaly Scan Progress Formula

Scan progress per second for an anomaly being scanned by a fleet:

```
percentPerSecond = fleetScanStrength × anomaly.signatureRadius / SCAN_DIFFICULTY
fleetScanStrength = Σ ships × hull.baseSensorStrength × (1 + Σ scan-strength modules) × (1 + scan-speed modifier)
SCAN_DIFFICULTY = 1000
```

An anomaly is **revealed** when `scanProgress >= 100`.

| Variable | Range | Notes |
|---|---|---|
| `hull.baseSensorStrength` | 3 (shuttle) – 15 (covert-ops) | Per hull definition |
| `scan-strength` module bonus | +0.10 (cargo-scanner-i) … +0.20 (scan-pinpointing-i) | A share of the hull's own strength: +10% or +20% per module |
| `scan-speed` modifier | Starting bonus, Explorer tree and pilot skills | Applied as `(1 + total_modifier)` |
| `signatureRadius` | 5–90 | Smaller = slower to scan. Combat 50–90, ore 40–80, data 15–40, relic 10–30, wormhole 5–20 |

**Example:** the starting fleet (strength 5.5):

| Site | Typical radius | Time |
|---|---|---|
| Hideout | 70 | 4m 20s |
| Ore pocket | 60 | 5m 03s |
| Archive | 27.5 | 11m 01s |
| Ruin | 20 | 15m 09s |
| Wormhole | 12.5 | 24m 15s |

3 Covert Ops (strength 15), each with one `scan-pinpointing-i` (+20%), and a +30% scan bonus have `3 × 15 × 1.2 × 1.3 = 70.2`, and scan the same ruin in 1m 11s.

Every signal in a system is scanned at once, so the slowest one sets how long the system takes.

---

# Blueprint Research Time Formula

Research duration grows exponentially with level to create a meaningful mid-game time investment.

```
ResearchTime(level) = round(BASE_RESEARCH_TIME × 1.5^level)
```

Where `BASE_RESEARCH_TIME = 300` seconds.

Each level also consumes 1 research core of the appropriate type. Progress is scaled by:

```
effectiveRate = 1 / (researchTime × (1 / researchSpeedMultiplier))
researchSpeedMultiplier = 1 + modifiers['blueprint-research-speed']
```

Example research durations:

| Level | Base Time | With +20% research speed |
|---|---|---|
| 0 → 1 | 300 s (5 min) | ~250 s |
| 1 → 2 | 450 s (7.5 min) | ~375 s |
| 2 → 3 | 675 s (11 min) | ~562 s |
| 3 → 4 | 1,013 s (17 min) | ~844 s |
| 4 → 5 (Advanced unlock) | 1,519 s (25 min) | ~1,266 s |

Total time to unlock an Advanced BPO (levels 0–5): ~3,957 s base (~66 min) — 45 min with Science L5.

---

# Blueprint Copy Time Formula

```
CopyTime(runs) = round(BASE_RESEARCH_TIME × BASE_COPY_TIME_MULTIPLIER × runs)
             = round(300 × 0.5 × runs)
             = 150 × runs  (seconds)
```

Example copy times:

| Runs | Copy Time |
|---|---|
| 1 | 150 s (2.5 min) |
| 5 | 750 s (12.5 min) |
| 10 | 1,500 s (25 min) |

A copy loses one run for every batch built from it. A ship is a batch of one and Advanced parts come in batches of ten, so a copy with 10 runs makes 10 ships or 100 parts. Runs promised to queued jobs cannot be used twice.

---

# Blueprint Research Slot Formula

```
maxResearchSlots = DEFAULT_RESEARCH_SLOTS + (science ≥ 3 ? 1 : 0) + (science ≥ 5 ? 1 : 0)
DEFAULT_RESEARCH_SLOTS = 3
```

Maximum: 5 slots (at Science L5).

---

# Balancing Guidelines

When designing new systems:

Prefer formulas that:

- scale predictably
- are easy to tune
- maintain long‑term progression

Avoid mechanics that produce:

- infinite loops
- uncontrolled exponential growth
- trivial late game economies

---

# Final Rule

All progression formulas should prioritize:

- longevity
- strategic decision making
- scalable complexity

Idleverse should remain engaging for **years of progression**.
