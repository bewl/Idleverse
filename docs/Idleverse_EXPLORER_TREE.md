# Explorer Skill Tree

> **Status:** Built, like the other three trees: [Mercenary](Idleverse_MERCENARY_TREE.md), [Trader](Idleverse_TRADER_TREE.md), [Industrialist](Idleverse_INDUSTRIALIST_TREE.md). Corporation skills are gone: what they opened is now bought as [licences](Idleverse_SYSTEM_BLUEPRINTS.md).
> **Last updated:** 23 December 2026
> **Code:** `src/game/tree`, screen in `src/ui/features/tree`

## In short

- **389 nodes** in six regions of six clusters: 278 skills, 84 notable skills, 15 cornerstones and 12 travel nodes. The six starts are among the travel nodes. Each path's tree has its own shape and about 400 nodes. How they are drawn is in the tree section of [Idleverse_SYSTEM_BLUEPRINTS.md](Idleverse_SYSTEM_BLUEPRINTS.md).
- **100 points at most, and every node costs 1.** Most of the tree always stays empty. Every path has its own points, so all four trees can grow at once.
- **Start in any region.** A build grows from one of six starts and every node must hang on to it.
- **At most 3 cornerstones.** Each one changes a rule and has a price in what it does, not in points. That price always counts in full; gains count up to a limit the screen shows.
- **Moving points is free.** Taking a node back also takes back whatever hung on it.
- **Every node does something in the game today.** A test proves each kind of effect.

## Points

Explorer points come only from exploring, whether the game is open or closed.

| Work | Experience |
|---|---|
| Signal found | 2 |
| System charted | 4 |
| Site worked | 10 in Lit space, 20 in Dim space, 40 in Dark space |
| Star chart finished | 5 for each system on it |
| Site chain finished | 20 for each site, on top of the sites |
| Wormhole searched on an expedition | 60 times how deep it is |

The first nine points cost 12, 25, 60, 130, 280, 600, 1,300, 2,700 and 4,500 experience. Every later point costs 9,000.

Measured with `npm run sim`, which follows every suggestion day and night, so real players will be slower:

| After | Experience | Points |
|---|---|---|
| 1 hour | 108 | 3 |
| 8 hours | 4,534 | 7 |
| 24 hours | 21,116 | 10 |
| 48 hours | 43,679 | 12 |
| 1 week | 101,612 | 19 |
| 3 weeks | 174,376 | 27 |

In the third week it earned about 4,700 experience a day. At that pace the last point comes after about half a year. That is an estimate: nothing longer than three weeks was simulated.

Saves from before the tree get the experience their earlier exploring was worth. A build made on an earlier shape of the tree gets all its points back when the save is opened. `TREE_SHAPE` in `shape.ts` has to go up whenever nodes move or go, so that this happens again.

## Balance

Net worth after 72 hours, average of 3 runs founded on different days, luck 1. Points went to the nearest notable skills of one region and no cornerstone was taken. 10 to 13 points were spent.

| Region | Worth at 72 h | Against no skills |
|---|---|---|
| No skills | 59.2M |  |
| Long Dark | 76.1M | +28% |
| Far Side | 75.2M | +27% |
| Ghost Light | 70.5M | +19% |
| Deep Seams | 78.1M | +32% |
| Tomb Breakers | 77.6M | +31% |
| Mapmakers | 68.0M | +15% |

Mapmakers varies most from day to day. Over five days it was at +18%.

### Full builds

A script filled 89 to 95 points with two or three cornerstones and the notable skills of two regions, on a one-week-old corporation. The simulated player carried on for three days. One run each, so read them as a rough size.

| Build | Income against no skills |
|---|---|
| Tombs: Nothing Else Matters, Wake the Dead, Open Book | 1.91× |
| Ore: Strip It Bare, Known Space | 1.55× |
| Expeditions: No Way Home, Caravan, Unmoored | 1.55× |

A build around Lone Wolf earned nothing extra, because the simulated player flies fleets of several ships, which that cornerstone slows down. It says nothing about playing with single ships.

### What was changed after the redesign

| Change | Reason |
|---|---|
| Small skills in Long Dark, Far Side, Tomb Breakers and Mapmakers raised by 60%, and about twenty notable skills raised | The new layout puts other skills near each start. Far Side, Tomb Breakers and Mapmakers gained almost nothing over no skills |
| Known Space makes fleets scan 150% faster in fully charted constellations. Before, they found every signal at once | An ore build worked 4,726 sites in three days instead of 217 and earned 8.2× |

`npm run sim -- --focus explorer --tree 4` plays with points spent in region 4.

## Cornerstones

| Region | Cornerstone | What it does |
|---|---|---|
| Long Dark | **Caravan** | Expeditions bring 50% more home. Expeditions take 50% more time |
| Long Dark | **Hard Vacuum** | Hull damage on expeditions stops at 60%. Expeditions bring 40% less home |
| Long Dark | **No Way Home** | Each wormhole searched adds 20% to what the later ones hold. Expeditions never turn back by themselves. At 95% hull damage the haul is lost and the fleet heads home |
| Far Side | **Held Door** | New wormholes stay open 400% longer. New wormholes let 400% more ships through before they close. Wormholes turn up 50% less often |
| Far Side | **Unmoored** | Expeditions start 2 wormholes in: those cost no time and no damage. The wormholes passed over give nothing. Expeditions take 25% more hull damage |
| Ghost Light | **Ghost Fleet** | Pirates never ambush or raid your fleets. Your fleets can’t work any guarded site |
| Ghost Light | **Lone Wolf** | A fleet of one ship scans 150% faster. Sites hold 40% more for a fleet of one ship. Fleets of two or more ships scan 40% slower |
| Ghost Light | **Running Dark** | Expeditions take 50% less time. Expeditions can’t be called back and can’t take supplies |
| Deep Seams | **Motherlode** | Working an ore pocket makes the system’s best belt 2.5 times as rich as usual for 14 days, in up to 3 systems at once. The ore pockets themselves give no ore |
| Deep Seams | **Strip It Bare** | Archives, ruins and ore pockets hold 60% more. −40% scan strength. Site guardians are 25% stronger |
| Tomb Breakers | **Grave Debt** | Ruins hold 100% more. Every ruin is guarded: a fleet must beat its guardians to work it |
| Tomb Breakers | **Nothing Else Matters** | Ruins turn up 200% more often. Ore pockets hold nothing. Archives hold nothing |
| Tomb Breakers | **Wake the Dead** | Every hideout you clear wakes once more an hour later, with twice the bounty and research cores. Site guardians are 30% stronger |
| Mapmakers | **Known Space** | Where every system of a constellation is charted, fleets scan 150% faster. Sites there hold 25% less |
| Mapmakers | **Open Book** | NPC corporations buy what every archive, ruin and ore pocket holds, for 140% of its market value. They take the goods, so sites bring marks and nothing else |

## Ideas that need more game first

These skills work today, but do something simpler than their name promises.

| Idea | Skills | What the game lacks | What they do now |
|---|---|---|---|
| Two fleets on one trip | Caravan | Expeditions take one fleet | More haul for more time |
| Holds that fill up, and swapping cargo | Deck Cargo | Expedition hauls have no size limit | More of everything, for more time |
| Learning a danger, deciding at each stop | Second Wind | Expeditions have no named dangers or choices on the way | Later turning back |
| A wormhole that never closes | Held Door | Every wormhole closes in the end | Wormholes stay open far longer |

## Notable skills

### Long Dark

| Cluster | Skill | What it does |
|---|---|---|
| Between trips | Night Shift | Idle ships repair 25% faster. Ships also repair while flying, at 50% of the idle speed. Sites hold 12% more for fleets with less than 5% hull damage |
| Cargo | Deck Cargo | Expeditions bring 14% more home. Expeditions take 5% more time |
| Cargo | False Bottom | Pirates take 25% less cargo when they get through |
| Endurance | Cannibalise | Beating site guardians repairs 5% of every ship’s hull |
| Endurance | Field Repair | Ships repair 4% of their hull after each wormhole. Sites hold 5% more for fleets with less than 5% hull damage |
| Endurance | Thick Skin | Expeditions take 6% less hull damage. From the third wormhole on, expeditions take 6% less hull damage |
| Limits | Hard Lesson | Fleets too weak to search a wormhole in full find 30% more |
| Limits | Second Wind | Expeditions turn back at 76% hull damage instead of 70% |
| Reach | Far Horizon | Expeditions can go 1 wormhole deeper. Surveying fleets look 1 jump farther for fresh signals. Archives, ruins and ore pockets hold 5% more |
| Streaks | Deep Breath | Wormholes from the third on hold 12% more |
| Streaks | Hot Hand | Each wormhole searched adds 1.5% to what the later ones hold. The last wormhole planned holds 10% more |
| Streaks | Momentum | Each wormhole searched adds 3% to what the later ones hold |

### Far Side

| Cluster | Skill | What it does |
|---|---|---|
| Holding doors | Doorkeeper | Wormholes turn up 30% more often |
| Holding doors | Keystone | New wormholes stay open 40% longer. 3% chance of one more signal in a system each time its signals renew |
| Holding doors | Light Touch | Fleets of up to 3 ships bring 12% more home from expeditions. Sites hold 8% more for fleets of up to 3 ships |
| Holding doors | Needle | Expeditions take 5% less hull damage. New wormholes let 20% more ships through before they close |
| Holding doors | Wide Frame | New wormholes let 50% more ships through before they close. Fleets surveying or charting fly 8% faster |
| Long expeditions | Seventh Door | Expeditions can go 1 wormhole deeper |
| Supplies ahead | Third Crate | Expeditions can take 1 more level of supplies. Supplies cost 10% less. Archives, ruins and ore pockets hold 8% more |
| The way back | Breadcrumbs | The next site of a chain is up to 4 jumps away instead of 5 |
| The way back | Harbour Lights | Idle ships repair 20% faster. The way back from an expedition takes 5% less time |
| The way back | Homing | The way back from an expedition takes 12% less time |
| The way back | Old Friends | Sites on a chain hold 15% more |
| Unstable paths | Edge of the Map | 15% chance of one more signal in Dark systems each time they renew |
| Unstable paths | Fault Line | Wormholes turn up 25% more often |
| Unstable paths | Long Odds | Sites in Dark space hold 12% more |
| Unstable paths | Rough Crossing | Expeditions take 6% less hull damage |
| Unstable paths | Storm Riding | Jumps into Dim and Dark space are 12% faster |
| Wormhole sense | The Hum | Wormholes are scanned 40% faster. +12% scan strength |
| Wormhole sense | Thin Places | Wormholes also turn up in Dim space, half as often as an archive. 10% chance of one more signal in Dim systems each time they renew. Archives, ruins and ore pockets hold 5% more |

### Ghost Light

| Cluster | Skill | What it does |
|---|---|---|
| Fast exits | Already Gone | Fleets surveying or charting fly 10% faster |
| Fast exits | Hot Engines | The shortest a jump can take, 45 seconds, is 8% shorter |
| Low profile | Cold Hull | Pirates ambush and raid your fleets 20% less often |
| Low profile | Dark Paint | Pirates ambush and raid your fleets 10% less often. Pirates take 15% less cargo when they get through |
| Never noticed | Dead Air | Hideouts are scanned 30% faster. Pirates ambush and raid your fleets 10% less often |
| Never noticed | Nobody Home | Fights with site guardians do 15% less hull damage |
| Skipping sites | Long Way Round | Surveying fleets look 1 jump farther for fresh signals |
| Small fleets | Skeleton Crew | Fleets of up to 3 ships scan 15% faster |
| Small fleets | Three’s Company | Sites hold 12% more for fleets of up to 3 ships |
| Speed | Full Burn | Every fleet flies 8% faster |
| Speed | No Stops | Expeditions take 10% less time |

### Deep Seams

| Cluster | Skill | What it does |
|---|---|---|
| Belt surveys | Deep Core | Belts hold 15% more ore |
| Belt surveys | Surveyors | 1 more claim at once. 5% chance of one more signal in a system each time its signals renew |
| Hauling | Big Hold | Holds of haulers and mining ships are 8% bigger. +10% cargo loading speed |
| Hauling | Empty Return | Fleets with empty holds fly 15% faster. Haulers fly 8% faster |
| New belts | Stake | New claims last 50% longer. Claimed belts are 20% richer. Belts hold 10% more ore |
| Quiet mining | Lookout | Pirates take 20% less cargo when they get through |
| Quiet mining | Muffled Drills | Pirates ambush and raid your fleets 20% less often. Fleets surveying or charting fly 6% faster |
| Quiet mining | Small Claim | Claims cost 25% less. Empty belts fill up again 10% faster |
| Rare ore | Far Quarry | Expeditions bring 20% more shiftglass |
| Rare ore | Heavy Seam | +12% ore from Dim and Dark space belts |
| Rich pockets | Clean Cut | +6% ore from every belt. Ore pockets hold 12% more |
| Rich pockets | Deep Pocket | Ore pockets hold 33% more |
| Rich pockets | Nose for It | Ore pockets are scanned 30% faster. Ore pockets turn up 10% more often |
| Rich pockets | Second Vein | Ore pockets turn up 25% more often. 5% chance of one more signal in a system each time its signals renew |

### Tomb Breakers

| Cluster | Skill | What it does |
|---|---|---|
| Breaking in | Cracksman | Archives hold 15% more. Archives are scanned 20% faster |
| Breaking in | Inner Door | 12% chance of one more research core at an archive or ruin. Archives, ruins and ore pockets hold 6% more |
| Finding relics | Divining Rod | Ruins turn up 20% more often. Ruins hold 12% more |
| Guard fights | Breach | +6% combat strength for every fleet. Archives, ruins and ore pockets hold 5% more |
| Guard fights | First Blow | Site guardians are 8% weaker. Site guardians pay 8% more bounty and drop research cores that much more often |
| Guard fights | Good Odds | Fleets fight site guardians when 10% stronger, instead of 15%. Site guardians pay 6% more bounty and drop research cores that much more often |
| Guard fights | Spoils | Site guardians pay 20% more bounty and drop research cores that much more often |
| Rematches | Old Grudge | Hideouts turn up 20% more often. Site guardians pay 10% more bounty and drop research cores that much more often |
| Rematches | Round Two | A fleet beaten at a hideout tries again 40% sooner |
| Sealed tombs | Provenance | Ruins in Dim and Dark space pay 40% more marks |
| Sealed tombs | Unsealed | Ruins hold 20% more |
| Taking hits | Patch and Go | Beating site guardians repairs 4% of every ship’s hull |
| Taking hits | Walk It Off | Sites hold 15% more for fleets with 20% hull damage or worse. Fights with site guardians do 8% less hull damage |

### Mapmakers

| Cluster | Skill | What it does |
|---|---|---|
| Forecasts | Fair Weather | 15% chance of one more signal in Lit systems each time they renew. Fleets surveying or charting fly 10% faster. Archives, ruins and ore pockets hold 5% more |
| Rare signals | Last Page | The end of a chain pays 40% more marks |
| Rare signals | Longer Story | New site chains are 1 site longer |
| Rare signals | Third Thread | 1 more site chain open at once |
| Rare signals | Whisper | Site chains start 20% more often |
| Reading guards | Easy Marks | 15% chance of one more signal in Dim systems each time they renew. Archives, ruins and ore pockets hold 10% more |
| Reading guards | Full Report | Hideouts are scanned 30% faster. Site guardians pay 10% more bounty and drop research cores that much more often |
| Reading guards | Headcount | Site guardians are 6% weaker. Site guardians pay 12% more bounty and drop research cores that much more often |
| Selling knowledge | Data Market | Archives hold 12% more. Archives turn up 10% more often |
| Selling knowledge | Headline | Each archive, ruin or ore pocket worked also pays 1,500 mk, 3 times that in Dim space and 8 times in Dark space |
| Selling knowledge | Print Run | Star charts sell for 20% more |
| Star charts | Fair Copy | Star charts sell for 25% more |
| Star charts | Folded Map | Fleets surveying or charting fly 10% faster. +5% scan strength |
| Star charts | Long Lens | A fleet reaching a new system also charts the nearest uncharted system one jump away |
| Star charts | Promising Ground | 10% chance of one more signal in a system each time its signals renew |
| Whole-region charts | Atlas | Star charts you keep add 1 more signal to each system |

# Earlier draft: trips and a smaller tree

Written before the tree was built. Trips are still only an idea. Its tree of 300 nodes, 100 points and node-by-node list was replaced by what is above.

## In short

- **The loop:** plan a trip, leave, come back to a report, change one thing, send it again.
- **The tree:** about 300 nodes for Explorer, in six constellations of 50. About 100 points at most, so two thirds always stay empty.
- **What a node does:** gives your fleets a new option or a new rule. In the constellation worked out below, 5 nodes of 50 only raise a number.
- **First test:** short trips with no tree at all. If those aren't fun, the tree won't save them.

---

# Trips

A trip sends one fleet out through a run of stops. Each stop is one site: ore, data, relic or a signal that leads nowhere. Stops get richer and more dangerous the further out they are. Any corporation can send one from the first hour.

## The plan

Four settings. None has a value that is best everywhere.

| Setting | Choices at the start | What it trades |
|---|---|---|
| **Reach** | 2 to 6 stops | Richer stops against damage and time away |
| **Turn back at** | 25, 40, 55 or 70% damage | More stops against the risk of limping home |
| **Guarded sites** | Avoid, fight when the odds are good, always fight | The best finds against most of the damage |
| **Bring home first** | Research cores, relics, ore, or whatever sells best | What fills the hold when there isn't room for everything |

A plan can run once or repeat. A repeating fleet repairs, then leaves again.

## What you see before sending

Ranges and odds, never one answer:

| | This plan | Last trip's plan |
|---|---|---|
| Haul, 8 trips in 10 | 1,100 to 1,900 | 900 to 1,400 |
| Time away | 1 h 10 m to 1 h 25 m | 55 m to 1 h 05 m |
| Turns back early | 1 in 5 | 1 in 12 |
| Limps home | 1 in 30 | under 1 in 100 |

## Rules

1. **A stop takes about 10 minutes.** See "What the numbers showed" for why it isn't 20.
2. **No ship is ever lost.** At 90% damage a fleet limps home with half its haul.
3. **Watching changes nothing.** A trip plays out the same whether the game is open or closed. You can call a fleet back early.
4. **A trip keeps the build it left with.** Changing the tree affects the next trip.

## The report

This is the part that has to be good.

> **First Survey is back. 7 of 8 stops, 1,640 haul.**
>
> 1. Ore pocket. Took 210.
> 2. Archive. Took 6 research cores.
> 3. Guarded ruin. Won, 14% damage.
> 4. Nothing there. *Rationing: used no supplies.*
> 5. Guarded ruin. Won, 31% damage. **Reached 58%.**
> 6. *Field Repair used: 58% down to 28%.* Archive, 11 research cores.
> 7. Guarded archive. Odds were poor, so it was left alone. **Worth about 700.**
>
> **What mattered:** Field Repair made stop 6 possible, worth 420.
> **Against your last trip:** 2 stops deeper, 38% more haul, 20 minutes longer.

Two rules for reports: name the node that mattered, and name what was left behind. The first shows what a point bought. The second suggests what to change.

---

# The tree

## Earning points

- Fleets earn experience for each stop. Watching doesn't matter.
- **New and harder work earns the most.** A stop deeper than you have ever been counts five times. The tenth trip to the same depth in the same place counts a fifth.
- One level is one point. Rough pace to aim for: 10 levels in the first two days, 30 in the first month, 100 after about half a year.
- Explorer points come only from exploring. Each path has its own points and its own tree, so all four paths stay open.

## Changing your mind

Moving points is free. Several builds can be saved, and a planned build spends new points along its route by itself. That keeps a 300-node tree from becoming a chore.

## Three kinds of node

| Kind | Share | What it is |
|---|---|---|
| Step | about 65% | A small rule or option on the way to something |
| Notable | about 30% | Something you can point to in a report |
| Cornerstone | about 5% | Rewrites a rule, at a price |

## What nodes can change

Hundreds of nodes only work if there are enough things to change. Trips give these:

| Group | Things a node can change |
|---|---|
| Plan | Reach, turn-back rule, guard orders, what to bring, when to repeat, where a trip starts |
| Stops | How long they take, what turns up, what is known in advance, what happens when a site is skipped |
| Fleet | Damage by kind, repairs on the way, strength against guardians, being noticed |
| Haul | Hold size, what is kept or dropped, sending goods ahead, streaks |
| Between trips | Repair time, what is remembered about a place, caches left behind |
| The galaxy | Star charts, wormholes, posts, belts for your miners, news for NPC corporations |

## Six constellations

| Constellation | Style | Mostly changes |
|---|---|---|
| **Long Dark** | Go further than anyone and come back | Damage, repair, reach, streaks |
| **Ghost Light** | Get in and out unseen | Being noticed, speed, skipping |
| **Tomb Breakers** | Fewer sites, the best ones, by force | Guardians, relics, choosing |
| **Mapmakers** | Know before you go | Forecasts, star charts, selling knowledge |
| **Far Side** | Wormholes and what is behind them | Where trips start, expeditions |
| **Deep Seams** | Bring home what industry needs | Ore, hold size, new belts |

They form a ring in that order. Neighbours are joined by bridges, so mixing two neighbours is cheap and mixing opposites costs points.

## Cornerstones

Fifteen in all. A build would hold two or three.

| Constellation | Cornerstone | You gain | You give up |
|---|---|---|---|
| Long Dark | **No Way Home** | Streaks count double | Fleets never turn back early |
| | **Hard Vacuum** | Damage on a trip can't pass 60% | The hold is 40% smaller |
| | **Caravan** | Two fleets travel as one, sharing strength and hold | Both are away, and both take the damage |
| Ghost Light | **Ghost Fleet** | Guardians never notice you | You can't fight on trips |
| | **Running Dark** | Trips take half the time | No calling back, and no news until they return |
| | **Lone Wolf** | A one-ship fleet counts as three | Bigger fleets gain nothing from their extra ships |
| Tomb Breakers | **Grave Debt** | Ruins hold twice as much | Every ruin is guarded |
| | **Nothing Else Matters** | Ruins turn up twice as often | Everything that isn't a relic is left behind |
| | **Wake the Dead** | A site you lost at waits for you, at double value | Guardians are 30% stronger |
| Mapmakers | **Known Space** | In charted systems every stop is known before you leave | Nothing rare turns up there |
| | **Open Book** | NPC corporations pay you to work the sites you find | You don't work them yourself |
| Far Side | **Unmoored** | Trips start three stops deep | You don't choose where |
| | **Held Door** | One wormhole of your choice never closes | Every other one is closed to you |
| Deep Seams | **Motherlode** | An ore pocket becomes a rich belt for your miners | The trip itself brings back no ore |
| | **Strip It Bare** | Sites are worked until empty, for triple the haul | Triple the time and damage at each |

---

# Long Dark, node by node

Five branches of ten. **N** is a notable, **C** a cornerstone, **+** a node that only raises a number.

### Endurance

| # | Node | What it does |
|---|---|---|
| 1 + | Reinforced Bulkheads | 5% less damage at every stop |
| 2 | Even Load | Damage is shared across the fleet, so one weak ship no longer ends a trip |
| 3 | Storm Sense | The first damage of a trip is halved |
| 4 | Cold Running | Sites without guardians do 20% less damage |
| 5 N | Scar Tissue | Each time a trip meets the same danger again, it does 25% less |
| 6 | Brace | New guard order: hold. The fight takes twice as long and does half the damage |
| 7 | Old Wounds | Damage from the last trip doesn't count toward the turn-back limit |
| 8 N | Second Wind | Once per trip, the fleet makes one more stop after reaching its limit |
| 9 | Veterans | Ships with ten trips behind them take 10% less damage |
| 10 C | **Hard Vacuum** | Damage can't pass 60%. The hold is 40% smaller |

### Repair

| # | Node | What it does |
|---|---|---|
| 11 | Patch Kits | Repairs 3% after every stop |
| 12 | Triage | Repairs go to the worst ship first |
| 13 N | Field Repair | Once per trip, stops for 30 minutes and repairs 30%. You set when |
| 14 | Spare Parts | Above 40% damage, ore pockets are used for repairs instead of cargo |
| 15 | Night Shift | Repairs continue on the way home |
| 16 N | Cannibalise | Beating guardians repairs 10% |
| 17 | Quick Hands | Field Repair takes 15 minutes |
| 18 | Second Kit | Two stops without damage make Field Repair ready again |
| 19 N | Dry Dock Drills | Repairs at home take half as long |
| 20 | Before the Storm | Field Repair can be set to run before a guarded site |

### Supplies

| # | Node | What it does |
|---|---|---|
| 21 + | Extra Stores | 1 more stop of reach |
| 22 | Rationing | Stops with nothing there don't count toward reach |
| 23 N | Forward Cache | Leaves a cache at the deepest stop. The next trip that way goes 1 stop further |
| 24 | Live off the Land | Once per trip, an ore pocket adds a stop |
| 25 | Light Packing | Trips of 3 stops or fewer are 20% faster |
| 26 N | Supply Line | Trips can start from any of your Depots or Outposts |
| 27 + | Deep Stores | 1 more stop of reach |
| 28 | Shared Tanks | A fifth ship adds a stop |
| 29 N | Far Horizon | New reach setting: keep going until something stops you |
| 30 C | **Caravan** | Two fleets travel as one. Both are away and both take the damage |

### Momentum

| # | Node | What it does |
|---|---|---|
| 31 | Warming Up | Opens streaks: each site worked in a row adds 5% to the next haul. A skipped or empty stop ends it |
| 32 | In the Groove | Stops get faster during a streak |
| 33 N | Rolling On | An empty stop no longer ends a streak |
| 34 | Keep Moving | A skipped site no longer ends a streak |
| 35 | Good Omens | A streak of three shows what the next stop holds |
| 36 N | Cash Out | New turn-back rule: go home when a streak ends |
| 37 | Carry Over | A quarter of a streak carries into the next trip, whenever it leaves |
| 38 | Deep Breath | Using Field Repair adds to a streak |
| 39 N | Fever Pitch | From a streak of five, every second site gives an extra find |
| 40 C | **No Way Home** | Streaks count double. Fleets never turn back early |

### Coming home

| # | Node | What it does |
|---|---|---|
| 41 + | Straight Home | The way back is 15% faster |
| 42 + | Packed Tight | The hold is 10% bigger |
| 43 N | Trade Up | When the hold is full, the least valuable cargo is swapped for better finds |
| 44 | Safe Pocket | The best find of a trip is never dropped |
| 45 N | Limping Home | A fleet at 90% damage keeps three quarters of its haul instead of half |
| 46 | Last Look | On the way back, tries one site it skipped |
| 47 N | Courier | Sends half the haul home at the midpoint. It arrives whatever happens next |
| 48 | Good Story | A new depth record earns double experience |
| 49 | Rest Stop | New repeat setting: how much damage must be repaired before leaving again |
| 50 N | Long Memory | A place that turned you back does 25% less damage next time |

That is 5 plain numbers, 15 notables, 3 cornerstones and 27 small rules or options.

---

# Three rival builds

| | **Long Hauler** | **Ghost** | **Tomb Breaker** |
|---|---|---|---|
| Constellations | Long Dark, with some Far Side | Ghost Light, with some Mapmakers | Tomb Breakers, with some Long Dark |
| Cornerstone | No Way Home | Ghost Fleet | Grave Debt |
| Plan it wants | As many stops as time allows, up to 12. No turning back | 8 quick stops, avoid all guards, repeat | 4 to 7 stops, mostly fighting, turning back at 25 to 55%. Only 2 stops with a weak fleet |
| Feels like | One big trip you wonder about all day | A steady drip, rarely a surprise | Short, violent, often worth it |
| Best when | The fleet is strong and you're away for long | The fleet is weak | You check in often with a decent fleet |

## What the numbers showed

I ran the three builds through a small model: 9 situations, three fleet strengths by three lengths of absence, thousands of tries each. Each build used the best plan the model could find for it. Only finished trips count.

Read the results with care. The numbers are invented, and each build is boiled down to a handful of them, not the 50 nodes above. I also picked the settings that split the wins most evenly out of 24 I tried. In 22 of the 24, every build still won at least one situation. This tests the shape of the idea, not the balance of the game.

Average haul over the whole absence:

| Fleet | Away for | No tree | Long Hauler | Ghost | Tomb Breaker |
|---|---|---|---|---|---|
| Weak | 90 min | 268 | 315 | **511** | 398 |
| Weak | 4 h | 498 | 675 | **1,223** | 789 |
| Weak | 10 h | 1,117 | 1,815 | **3,048** | 1,950 |
| Middling | 90 min | 541 | 497 | 511 | **954** |
| Middling | 4 h | 866 | 1,559 | 1,513 | 1,544 |
| Middling | 10 h | 1,990 | 3,531 | 3,837 | 3,812 |
| Strong | 90 min | 705 | 921 | 514 | **1,131** |
| Strong | 4 h | 1,379 | **2,550** | 1,670 | 2,447 |
| Strong | 10 h | 3,008 | **6,093** | 4,493 | 5,954 |

Rows without a winner in bold are too close to call. The two rows Long Hauler wins are within 5% of Tomb Breaker.

**What worked**

- **No build wins everywhere,** and the right one depends on your fleet and how long you'll be gone.
- **The spread differs even when the average doesn't.** With a middling fleet over 4 hours all three average about 1,550. Eight times in ten, Ghost lands between 1,125 and 1,926, and Long Hauler between 916 and 2,363.
- **The plan has to fit the build.** Tomb Breaker flying Ghost's plan earns 277 instead of 1,545. Long Hauler flying Tomb Breaker's plan earns 1,100 instead of 1,569.

**What went wrong first**

- **The first version had a fake choice.** Tomb Breaker beat Long Hauler in 8 of 9 situations, so I had to search for fairer settings. Every cornerstone will need this kind of test.
- **With 20-minute stops, short trips made the tree pointless.** With a middling or strong fleet away for 90 minutes, the best and worst builds were about 10% apart. Three to six stops aren't enough for a build to show. With 10-minute stops and nothing else changed, the best earned about twice the worst.

**What still worries me**

- **A build can be worse than no tree on short trips.** With a middling fleet away for 90 minutes, Long Hauler and Ghost both earned less than a fleet with no points at all. With a strong fleet, Ghost did too. A price is fine, but new players take short trips, so their first points must never feel like a loss.
- **Long Hauler and Tomb Breaker are too alike for strong fleets,** in average and in spread. They should bring home different things: Long Hauler research cores and experience, Tomb Breaker relics and rare modules.
- **Ghost doesn't care much about its plan.** It earns about the same with Long Hauler's. It needs a setting of its own to think about.

---

# How it fits the game now

| Already built | What happens to it |
|---|---|
| Scanning, sites, chains, charts | Stay. A trip works the same kinds of site |
| Expeditions | Stay as the long version, at Explorer rank 4. They get the same plan settings and report |
| Explorer ranks 1 to 5 | Stay. Ranks open new kinds of work, the tree shapes how you do it |
| Hacking and Archaeology | Needed for archives and ruins today. Trips would let any fleet work the simplest ones, so everyone can start |
| Ships, modules, doctrines, pilots | Stay, and hold the raw strength a trip uses |
| Today's skills | Untouched during the test. If the tree works, their unlocks move to ranks and trees, and the timed queue goes |
| Return summary | Reports come first, totals after |
| Next moves | Suggests a first trip, then steps back. It never picks a build |

# Order of work

Each step ends with playing it for a few days. Stop if it isn't fun.

1. **Trips and reports, no tree.** The four settings, ranges before sending, the report, repeating.
2. **A sampler of 12 nodes.** Four from each rival build, including its cornerstone. This tests whether builds feel different.
3. **All of Long Dark,** with its star chart screen, saved builds and free point moves.
4. **The other five constellations,** one at a time, each run through the balance model first.
5. **The other three paths,** once Explorer has shown what works.

The question for step 1: **with the game closed, do you wonder how the trip is going?**

# Decisions for you

| Question | My suggestion |
|---|---|
| One build for the whole corporation, or one per trip? | One per trip, picked from saved builds. Moving points is free anyway, and it lets different fleets have different jobs |
| Can points ever go past 100? | No. A hard cap is what makes builds worth arguing about |
| Should trips start from the map? | Yes. Pick a direction on the galaxy map and watch the fleet's trail go out |
| Should other paths get trips too? | Only the loop: plan, range, report, tweak. A trader's version would be a season of runs, a mercenary's a campaign |
