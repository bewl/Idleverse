
# Idleverse – Resource Registry

## Purpose

This document defines the **resource catalog** for Idleverse as it is **currently implemented**.

It is the reference for:

- what resources exist in the game
- how they are obtained
- how they feed into other systems
- which tier they belong to

The actual source of truth for resource IDs, names, and categories is `src/game/resources/resourceRegistry.ts`.

---

# Tier Model

Idleverse resources follow a five-tier production chain.

| Tier | Category | Examples | Produced By |
|---|---|---|---|
| Tier 1 | Raw Ore | Ferrock, Corite, Brightspar | Asteroid belt mining |
| Tier 2 | Minerals | Ferrite, Silite, Shiftglass | Reprocessing ore |
| Tier 3 | Components / Modules / Research cores | Hull Plate, Fire Control, Research cores | Manufacturing or NPC loot |
| Tier 4 | Ships | Frigate, Hauler, Destroyer | Manufacturing components |
| Tier 5 | Advanced Components / Advanced Ships / Strategic Infrastructure | Advanced Hull Plate, Assault Frigate, Outpost Core | Advanced manufacturing |
| T0 | Currency | marks (credits) | NPC market sales |

---

# Currency

### marks (`credits`)
The universal unit of exchange. Earned by selling resources or ships to the NPC market.
Used for: market purchases, pilot payroll, future trade route operations.

---

# Tier 1 – Raw Ores

Ores are extracted from asteroid belts. Yield rates and belt availability depend on system security tier.

## Lit space Ores (available from the start)

| Resource ID | Name | Belt |
|---|---|---|
| `ferrock` | Ferrock | Lit space |
| `corite` | Corite | Lit space |
| `silisite` | Silisite | Lit space |
| `platonite` | Platonite | Lit space |

*Require: no skill gating — available by default.*

## Dim space Ores (Advanced Mining I required)

| Resource ID | Name | Belt |
|---|---|---|
| `darkstone` | Darkstone | Dim space |
| `hematite` | Hematite | Dim space |
| `voidite` | Voidite | Dim space |
| `ionite` | Ionite | Dim space |

*Require: Advanced Mining L1 unlock.*

## Dark space Ores (Advanced Mining III required)

| Resource ID | Name | Belt |
|---|---|---|
| `arkonite` | Brightspar | Dark space |
| `crokitite` | Anvilstone | Dark space |

*Require: Advanced Mining L3 unlock. Highest yield, most dangerous space.*

---

# Tier 2 – Minerals

Minerals are produced by reprocessing raw ores. They are the building block of all manufactured goods.

| Resource ID | Name | Notes |
|---|---|---|
| `ferrite` | Ferrite | Common base mineral from Lit space ores |
| `silite` | Silite | Common base mineral from Lit space ores |
| `vexirite` | Vexirite | Mid-tier mineral from diversified ore mix |
| `isorium` | Galvium | Mid-tier mineral from Dim space ores |
| `noxium` | Cindrium | Mid-tier mineral from Dim space ores |
| `fluxite` | Fluxite | Conductive midgame mineral from Ionite; used in cruiser electronics and reactors |
| `zyridium` | Lucidite | Rare mineral, primarily from Dim space/Dark space ores |
| `megacite` | Osmirite | Rare mineral from Dark space ores |
| `voidsteel` | Voidsteel | Premium mineral, Dark space exclusive; used in Standard advanced recipes |
| `morphite` | Shiftglass | Advanced Dark space mineral; required for Advanced manufacturing |
| `zydrine` | Greenglass | Advanced Dark space mineral; required for Advanced manufacturing |

---

# Tier 3 – Manufactured Components

Components are crafted in the Manufacturing queue from minerals. They are consumed by ship and module recipes.

| Resource ID | Name | Notes |
|---|---|---|
| `hull-plate` | Hull Plate | Ship construction + instant hull repair (1× per repair) |
| `thruster-node` | Thruster Node | Ship construction; propulsion systems |
| `condenser-coil` | Condenser Coil | Ship construction; energy management |
| `sensor-cluster` | Sensor Cluster | Ship construction; requires Electronics II |
| `mining-laser` | Laser Core | Ship construction; dedicated mining component |
| `shield-emitter` | Shield Emitter | Ship construction; requires Electronics I |
| `armor-honeycomb` | Armor Honeycomb | Cruiser armor bands and defensive module subframes |
| `reactor-lattice` | Reactor Lattice | Cruiser power routing and high-draw combat modules |
| `targeting-bus` | Targeting Bus | Fire-control and targeting computer signal backbone |

---

# Tier 3 – Manufactured Modules

Modules are built through Manufacturing, stored in the normal resource inventory, and consumed when fitted to a ship. Removing a module or recalling a fitted ship returns the module item back to inventory.

| Resource ID | Name | Slot | Notes |
|---|---|---|---|
| `mining-laser-i` | Cutting Beam | High | Entry mining fitting |
| `mining-laser-ii` | Heavy Cutting Beam | High | Higher-yield mining fitting |
| `salvager-i` | Salvager | High | Utility salvage fitting |
| `missile-launcher-i` | Missile Launcher | High | Baseline combat weapon fitting |
| `shield-extender-i` | Reserve Shield | Mid | Defensive buffer fitting |
| `warp-scrambler-i` | Drive Jammer | Mid | Interdiction fitting |
| `survey-scanner-i` | Survey Scanner | Mid | Belt intel fitting |
| `cargo-scanner-i` | Signal Filter | Mid | Cargo inspection fitting |
| `scan-pinpointing-i` | Narrow-Beam Array | Mid | Exploration scan-strength fitting |
| `warp-tuner-i` | Warp Tuner | Mid | Transit-speed fitting |
| `tracking-computer-i` | Fire Control | Mid | Cruiser-era combat targeting fitting |
| `tracking-computer-ii` | Heavy Fire Control | Mid | Higher-grade cruiser combat targeting fitting |
| `cargo-expander-i` | Cargo Racks | Low | Basic logistics fitting |
| `cargo-expander-ii` | Heavy Cargo Racks | Low | Improved logistics fitting |
| `mining-upgrade-i` | Ore Sorter | Low | Passive mining yield fitting |
| `hull-reinforcement-i` | Hull Bracing | Low | Passive hull survivability fitting |

---

# Tier 3 – Research cores

Research cores are rare loot resources obtained from NPC combat. They are consumed by the blueprint research queue to level up BPOs.

| Resource ID | Name | Source | Used For |
|---|---|---|---|
| `datacore-mechanical` | Machine Core | Dim space pirate loot | Research industrial/component blueprints |
| `datacore-electronic` | Signal Core | Dark space pirate loot | Research sensor/electronics blueprints |
| `datacore-starship` | Hull Core | Faction raid loot | Research advanced hull/ship blueprints |

---

# Premium Reward Items

Premium reward items are not part of the flat `resources` dictionary. They are stored in `GameState.systems.rewards.inventory` as save-backed item instances so rare drops can carry rarity, source metadata, stackability, and future rolled stats.

| Item ID | Name | Rarity | Source | Notes |
|---|---|---|---|---|
| `syndicate-signal-fragment` | Cartel Signal Fragment | Uncommon | Dim space/Dark space Cartel combat | Stackable collectible |
| `ghost-signal-array` | Ghost Signal Array | Epic | Cartel elite combat drops | Prototype module item |
| `veldris-blood-seal` | Veldris Blood Seal | Uncommon | Dim space/Dark space Veldris combat | Stackable collectible |
| `marauder-overdrive-injector` | Raider Overdrive | Epic | Veldris elite combat drops | Prototype module item |
| `encrypted-doctrine-shard` | Captured Battle Plan | Rare | Shared first-pass combat pools | Stackable research collectible |

---

# Tier 4 – Ships

Ships are the end products of manufacturing. Each manufactured ship spawns a `ShipInstance` in the fleet system.

| Resource ID | Name | Hull Class | Required Pilot Skill |
|---|---|---|---|
| `ship-shuttle` | Shuttle | `shuttle` | None |
| `ship-frigate` | Frigate | `frigate` | Ship Handling I |
| `ship-mining-frigate` | Mining Frigate | `mining-frigate` | Mining Frigate I |
| `ship-hauler` | Hauler | `hauler` | Industrial I |
| `ship-destroyer` | Destroyer | `destroyer` | Destroyer I |
| `ship-cruiser` | Cruiser | `cruiser` | Cruiser I |
| `ship-exhumer` | Exhumer | `exhumer` | Mining Barge III |

Ships are not stacked in inventory. Each manufactured ship creates one unique `ShipInstance`.

---

# Tier 5 – Advanced Components

Advanced manufactured components crafted from shiftglass, greenglass, and Standard components. Required for Advanced ship manufacturing and consumed by Advanced blueprint copies.

| Resource ID | Name | Notes |
|---|---|---|
| `advanced-hull-plate` | Advanced Hull Plate | Advanced ship construction; requires shiftglass + hull-plate |
| `advanced-thruster-node` | Advanced Thruster Node | Advanced ship construction; requires greenglass + thruster-node |
| `advanced-condenser-coil` | Advanced Condenser Coil | Advanced ship construction; requires shiftglass + greenglass + condenser-coil |
| `pos-core` | Outpost Core | Manufactured strategic structure core; consumed to deploy a player outpost and establish an independent HQ |

---

# Tier 5 – Advanced Ships

Advanced ships manufactured using Advanced components and a Advanced blueprint copies (Blueprint Copy). Represent mid-game progression pinnacles — 40–60% stronger per stat than equivalent Standard hulls.

| Resource ID | Name | Hull Class | Prerequisites |
|---|---|---|---|
| `ship-assault-frigate` | Assault Frigate | `frigate` | Advanced blueprint copies + Advanced Industry L1 |
| `ship-covert-ops` | Covert Ops | `frigate` | Advanced blueprint copies + Advanced Industry L1 |
| `ship-command-destroyer` | Command Destroyer | `destroyer` | Advanced blueprint copies + Advanced Industry L1 |

---

# Resource Economic Chains

## Full Production Chain

```
Asteroid Belts
  └─ Raw Ore (Tier 1)
       └─ Reprocessing
            └─ Minerals (Tier 2)  [+ shiftglass/greenglass for Advanced]
                 └─ Manufacturing (Standard recipes)
                      └─ Components (Tier 3)
                      └─ Modules (Tier 3)
                           └─ Ship fitting inventory and role specialization
                      └─ Manufacturing (Standard ship recipes)
                           └─ Standard Ships (Tier 4)
                           └─ Manufacturing (Advanced recipes, requires Advanced blueprint copies)
                                ├─ Advanced Components (Tier 5)
                                └─ Advanced Ships (Tier 5)
                      └─ Strategic infrastructure recipe
                           └─ Outpost Core (Tier 5)
                                └─ System deployment
                                     └─ Player Outpost / HQ
NPC Combat Loot
  └─ Research cores (Tier 3)
       └─ Blueprint Research Queue
            └─ BPO level up → Advanced BPO at level 5
                 └─ Blueprint Copy → BPC
                      └─ Advanced Manufacturing (consumed per job)
  └─ Premium Reward Items
       └─ Reward Inventory (`systems.rewards.inventory`)
            ├─ Collectible chase items
            ├─ Prototype module drops
            └─ Future mining/anomaly jackpot rewards
```

## Hull Repair Loop

```
Minerals → Hull Plate (T3)
  ├─ Used for manufacturing ships
  └─ Spent to instantly repair a damaged ship (1× hull-plate per use)
     OR: Ship idles → passive repair at ~1.5% hull integrity per minute
```

## marks Flow

```
Minerals / Components / Ships → NPC Market → marks
  └─ Used for: pilot payroll, future trade route purchases, structure costs
```

---

# Design Guidelines

When adding new resources to Idleverse:

### Do

- assign a unique lowercase hyphenated `id` matching resource registry convention
- place it in a clear tier with a clear production source
- ensure it feeds at least one downstream recipe or system
- follow the naming rules in the content guidelines (e.g. Voidsteel, Shiftglass, Greenglass)
- register it in `src/game/resources/resourceRegistry.ts`

### Avoid

- fantasy-sounding names
- resources with no upstream source or downstream consumer
- duplicate IDs that collide with existing skills or system IDs
- documenting resources here without also adding them to `resourceRegistry.ts`
