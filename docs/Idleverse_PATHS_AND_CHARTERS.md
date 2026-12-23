# Paths and Region Charters

> **Status:** Built, first pass. Every section below is in the game; numbers come from simulation, not from people playing.
> **Last updated:** December 2026
> **Depends on:** Main focus, posts, NPC corporations, exploration sites (all built)

## In short

- **Early game:** learn one path and earn from it.
- **Middle game:** climb ranks in any path. Each rank opens something new to do. More focuses open until all four run at once.
- **End game:** open charters in regions of the galaxy and push each region toward the mechanics you like most, as far as you dare.

The code is in `src/game/paths/`, the screens in `src/ui/features/paths/` (the **Paths** panel) and `RanksSection` in HQ. Prices, pay and formulas are in the "Paths and Region Charters" section of [Idleverse_BALANCE_FORMULAS.md](Idleverse_BALANCE_FORMULAS.md).

Two things differ from the first draft: most rank goals from rank 3 up are higher, because simulated corporations finished the first ones in a day, and rank 3 in a path also opens 2 more fleet slots.

## Rules this follows

1. **Nothing locks.** Any corporation can earn every rank in every path. Ranks are never lost, and changing focus costs nothing.
2. **Nothing open today gets closed.** Ranks only add new content. Licences, ships, posts and Advanced stay as they are.
3. **Every rank brings a new decision, place or opponent.** A bigger number alone is not a rank.
4. **From rank 3 on, a rank's goal is to use what the last rank opened.** The ladder teaches itself, and it can't be finished while asleep.
5. **It keeps running while you are away.** Everything follows the galaxy seed and the clock, or the same steps as live play.
6. **NPC corporations never attack the player.** They compete for markets and jobs. Pirates do the fighting.

## What the game did before this

A script founded one corporation per path and followed its Next moves for three days. It checked every five minutes, so real players will be slower.

| Path | Worth: 24h | Worth: 72h | What stopped changing |
|---|---|---|---|
| Mercenary | 8.9M | 31.1M | 26 ships since the first day. 1,748 fights won, but the best bounty has been the same 31.5K since hour 3 |
| Explorer | 7.1M | 25.9M | 5 ships since hour 3. 2,981 sites worked, all of the same three kinds |
| Industrialist | 5.0M | 25.4M | 2 ships since the first hour |
| Trader | 2.4M | 7.3M | 3 ships and 3 routes since day 2 |

What this says about the middle game:

- **Income keeps growing, but the challenge doesn't.** The Mercenary fights the same pirates on day 3 as on day 1.
- **There is nothing to spend on.** None of the four was led to a post, the largest thing marks can buy.
- **Counting work makes a poor goal.** "Win 500 fights" finishes itself overnight.
- **The Trader is slow because of cash.** It had one Hauler for its first three hours, and a route only loads what the bank can pay for.

## What it does now

The same script, following Next moves for three days, checking every five minutes. Ranks are listed as Mercenary, Explorer, Trader, Industrialist.

| Path | Worth: 24h | Worth: 48h | Worth: 72h | Ranks at 72h |
|---|---|---|---|---|
| Mercenary | 9.2M | 23.8M | 44.1M | 4, 1, 1, 1 |
| Explorer | 16.7M | 38.7M | 56.1M | 1, 4, 1, 1 |
| Trader | 13.4M | 31.1M | 51.4M | 1, 1, 4, 1 |
| Industrialist | 12.1M | 37.7M | 63.0M | 1, 1, 1, 4 |

- Measured with `npm run sim`, luck 1. Only the Mercenary depends much on luck: with four different luck values it ended between 43.9M and 54.7M, and earlier runs ranged from 39.7M to 65.0M. The Explorer depends on the start day: over four it ended between 54.5M and 72.4M (measured 22 December 2026, after scan times changed). The Trader and Industrialist did not change.
- **The Trader caught up.** It used to end at 12M to 19M, because a route could only be changed to runs from the system it already bought in. Two of its three routes sat on a worn-out lane at about 33K mk an hour while known markets nearby offered about 300K. Suggestions now compare runs between any two known markets nearby. No price or payout was changed.
- **The Industrialist caught up.** It used to end at 21.5M. Suggestions took orders by how far the pay was above the market price and never looked at what the inputs cost, so one order paying 6.2M used 14.6M of inputs. They also left finished goods unsold for a day or more. Orders are now picked by profit, finished goods get a sell suggestion at ordinary prices, Electronics is in the skill plan, and the lab is steered toward every Advanced good that orders ask for.
- **The start day matters little.** Founded on eight different days (`--day 0,1,2,3,5,8,11,17`), the Industrialist ended between 53.2M and 64.0M. The other paths, founded on days 0 and 8, ended between 44.1M and 63.8M.
- **Every Advanced order is worth building.** Parts used to take four to six times their price in inputs and only Covert Ops paid, so a run hung on how often those came up (45.7M to 83.0M over the same eight days). Advanced recipes now follow the same pricing rule as everything else. At the old premium of 1.8 to 2.2 times the market price that made 85M to 105M, so Advanced orders now pay 1.35 to 1.6 times. Market prices did not change.
- No simulated corporation reached rank 5, so charters are covered by tests and by hand in the browser, not by a long simulated run.

---

# End game: region charters

The galaxy has named regions. Two sample galaxies had 13 each, from 62 to 707 systems. A **charter** lets the corporation decide what one region is like: what turns up there, how dangerous it gets and what it pays.

## Opening a charter

- Rank 5 in any path.
- A working Outpost in that region (the top tier of a post).

The post limit already allows up to 5 posts, so a corporation can hold up to 5 charters. That is enough for one region per path and one to experiment with.

## Influence

- Working in a region earns influence there, whichever path the work belongs to: leaders beaten, chains finished, contracts filled, orders delivered.
- Influence buys charter points in that region, up to **12**. Each point costs more than the last: the first is 4 influence and 1M mk, the twelfth 26 influence and 12M mk.
- Points can be moved for free. New steps count at once. A plan that takes a step back is in force after 24 hours.

## The four branches

Each branch has 5 steps, one point each. Rank 5 in a path opens its branch in every charter. Every step raises both the reward and the trouble. The fifth step is a **law**, which changes the rules of the region.

| Step | Pirate war (Mercenary) | Deep survey (Explorer) | Free port (Trader) | Great Foundry (Industrialist) |
|---|---|---|---|---|
| 1 | One more pirate group in every Dim and Dark system. Each group adds 20% ambush chance, as today | New signals every 4 hours instead of 6 | Markets hold 40% more stock | Belts yield 25% more and run dry 25% sooner |
| 2 | Three named leaders at once instead of one | Site chains run 5 to 8 steps instead of 3 to 5 | Prices swing up to 60% from base instead of 40% | A factory line at the region's Outpost, beside the one at HQ |
| 3 | Pirate strength and bounties ×1.8 | Dark space site guardians are 2.1 times as strong, and their loot is worth 2.1 times as much | A market event is always running in the region | Bulk orders come at twice the size |
| 4 | Strongholds return every 3 days instead of 7 | Twice as many wormholes, and expeditions can start here | NPC corporations run twice as many routes here | Ship designs made here get a third trait |
| 5: law | **Open war** | **Dark sky** | **One market** | **Company region** |

The "instead of" values for leaders, chains and strongholds come from the ladders below.

### The laws

| Law | What changes | What it costs |
|---|---|---|
| **Open war** | Leaders appear in pairs. Beating both within an hour drops a Warlord Core, a module that exists nowhere else | No trade routes or NPC convoys in the region |
| **Dark sky** | Once a week the region hides one site with a Dark Sky Lens, a module that exists nowhere else, and only a fresh survey finds it | The region's charts go blank every week |
| **One market** | Every market in the region shares one price and one pool of stock, so a route can load huge amounts at any system | Nothing can be earned by trading inside the region, only across its border |
| **Company region** | The region's own factory line runs twice as fast | Ore and minerals mined there can't be sold, only used |

### How 12 points shape a region

- 12 points buy two laws with 2 points left, or 3 steps in all four branches and no law.
- That limit is what makes a region's style a real decision. It applies to one region at a time, so the corporation as a whole can still do everything.

### Quiet rules

One point each. They turn off something you don't enjoy in that region, along with what it pays:

- No raids on your posts.
- No ambushes on trade routes, and no protection contracts.
- No guardians at sites, and no loot from guarded sites.

## Example regions

| Region style | Points | How it plays |
|---|---|---|
| Hunting ground | Pirate war 5, Deep survey 5, 2 quiet | Combat only: paired leaders, and deep chains that end in hard guardians |
| Smugglers' coast | Free port 4, Pirate war 4, 4 spare | The widest price gaps, on routes that need real escorts |
| Company town | Great Foundry 5, Free port 5, 2 quiet | Everything mined is built there, then sold across the border from one pool |
| Crossroads | 3 in each | A bit of everything, with no law |

## What keeps it alive

- **Trouble grows with your choices.** Every step makes the region harder. The difficulty is yours to set.
- **A raided post pauses its charter** until it is repaired. Points are never lost.
- **Places differ.** A region that is mostly Lit space has few pirates to make stronger, and one that is all Dark space has few markets. Which region gets which style matters.

---

# The middle game: four ladders

## Rank 1 to 5 at a glance

| Rank | Mercenary | Explorer | Trader | Industrialist |
|---|---|---|---|---|
| 1 | Patrols | Scanning | Trade routes | Refining and building |
| 2 | Named leaders | Site chains | Credit | Bulk orders |
| 3 | Protection contracts | Star charts | Supply contracts | Advanced orders |
| 4 | Strongholds | Expeditions | Trading partners | Ship designs |
| 5 | Pirate war branch | Deep survey branch | Free port branch | Great Foundry branch |

Target pace: rank 2 in the first two hours, rank 3 in the first days, rank 4 after about a week, rank 5 after two to three weeks. The simulated corporations are much faster, since they act every five minutes day and night: rank 4 came on day 1 to 3.

## Mercenary

| Rank | Goal to reach it | What it opens |
|---|---|---|
| 1 | Start | Patrols and bounties |
| 2 | Win 10 fights | **Named leaders.** Each region with lawless space has one, with a known strength and a big bounty. They move every 3 hours and leave after 12, so you track them, then decide whether your fleet is ready |
| 3 | Beat 3 named leaders | **Protection contracts.** A corporation pays by the hour for a fleet that guards a system for 4 to 8 hours |
| 4 | Complete 12 protection contracts | **Strongholds.** Pirate bases fought in stages by one or several fleets. Damage carries over. One appears in a region every 7 days |
| 5 | Take 4 strongholds | The Pirate war branch |

## Explorer

| Rank | Goal to reach it | What it opens |
|---|---|---|
| 1 | Start | Scanning, relic and archives |
| 2 | Work 10 sites | **Site chains.** Some sites point to the next one, over 3 to 5 systems. The loot gets better and the space gets worse, and you can stop at any step |
| 3 | Finish 8 chains | **Star charts.** Chart a whole constellation, then sell the chart or keep it. Selling pays at once and brings NPC traders in. Keeping it leaves the markets to you and adds a signal to each system |
| 4 | Complete 25 charts, sold or kept | **Expeditions.** Send a fleet through up to 5 wormholes for one to three days. You pick the fleet, the supplies and how far to push before turning back |
| 5 | Bring 3 expeditions home from Dark space | The Deep survey branch |

## Trader

| Rank | Goal to reach it | What it opens |
|---|---|---|
| 1 | Start | Trade routes |
| 2 | Earn 25K mk from trade runs | **Credit.** Borrow against your ships and stock at a stated fee and date, to fill holds and buy Haulers sooner |
| 3 | Repay 4 loans on time, each held an hour or more | **Supply contracts.** Deliver a set amount by a set time for a fixed price |
| 4 | Fill 25 supply contracts | **Trading partners and routes with several stops.** A partner corporation pays a share of its trade in return for daily deliveries of a good it wants |
| 5 | Keep 3 partners at once | The Free port branch |

## Industrialist

| Rank | Goal to reach it | What it opens |
|---|---|---|
| 1 | Start | Mining, refining and the factory |
| 2 | Finish 10 factory jobs | **Bulk orders.** A corporation asks for a large batch by a date. You choose between building it all and buying part of it |
| 3 | Deliver 5 bulk orders | **Advanced orders.** Better pay for advanced parts. Advanced itself stays open to everyone from the start |
| 4 | Deliver 5 Advanced orders | **Ship designs.** Pick a hull and two traits, name it, then build it for your fleets or sell it. Each trait costs something else on the ship |
| 5 | Sell 10 ships of your own design | The Great Foundry branch |

---

# Doing it all

## More than one focus

| Focuses at once | Fleets at once | Opens when |
|---|---|---|
| 1 | 5 | At founding |
| 2 | 7 | Rank 3 in one path |
| 3 | 9 | Rank 3 in two paths |
| 4 | 11 | Rank 3 in three paths |

Rank 3 in the fourth path adds no focus, since all four are open by then, but it still adds its 2 fleets, for 13.

The fleet slots were not in the draft. Without them a second path had no fleets to work with, because the first one used all five.

- Each open focus gets its own Next moves guidance and 20% off its licences.
- There is no wait between focus changes.
- Next moves stays at five rows. Problems come first, then each focus's best move, and a filter shows one path at a time.

## Paths that work together

Each opens at rank 3 in both paths.

| Paths | What they open |
|---|---|
| Mercenary + Trader | **Convoy escort.** NPC convoys pay to fly along with routes that have a security wing |
| Mercenary + Explorer | **Hidden ways in.** Scanning a stronghold's system finds a back door, which skips its first stage |
| Mercenary + Industrialist | **War supplies.** Factions order warships, and the one you supply takes over a system on its border |
| Explorer + Trader | **First to market.** No NPC traders for 48 hours in a market you chart first |
| Explorer + Industrialist | **Claims.** Turn a found ore pocket into a rich belt for 14 days |
| Trader + Industrialist | **Supply lines.** One order buys the inputs, builds the goods and sells them |
| All four at rank 5 | **Capital.** One region gets 16 points instead of 12, enough for three laws |

---

# What to watch when playing

- **It is a lot, and it arrived at once.** Each rank should be fun on its own. If one isn't, change that rank before adding to it.
- **Pace.** The rank goals were raised from a simulated player who never sleeps. They may now be too high for someone who checks in a few times a day.
- **Runaway income.** Day 3 shows 13M to 64M mk. A full 12-point charter costs 78M mk, but charter rewards have not been measured over days of play.
- **Too much on screen.** Contracts, ranks and charters all want attention. Next moves stays the single list, and a charter opens from the region's name in a system's panel.
- **Trading a style against itself.** Moving points for free could let a player farm one law, then switch. The 24-hour delay is the first guard.

## Decisions made

1. **12 points per region**, so no single region can have everything. It is what makes styles matter, and the corporation as a whole still can.
2. **A charter needs an Outpost in its region.** It uses what was built and gives posts a purpose.
3. **Moving points is free, with a 24-hour delay**, so trying things out is never punished.
4. **NPC corporations stay peaceful.** They compete for contracts and markets, which keeps the calm tone.

## Older plans this replaces

This replaces the mission boards in "Phase 5 — Factions, Stations & Mission Boards" and the specialised structures in "Phase 6 — Player Structures & Outposts" of the design plan. Prestige stays set aside.
